// Pure tool implementations for the Ghost in the Serial MCP server.
// No stdio here: every tool takes a plain args object and returns a ToolResult.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from '../src/asm/assembler';
import { SFR_NAMES, createCpu, hex8, type Cpu, type CpuSnapshot } from '../src/core/index';

export interface ToolResult {
  text: string;
  isError?: boolean;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => ToolResult;
}

class ToolError extends Error {}

const DEFAULT_MAX_CYCLES = 200_000;
const MAX_CYCLES_CAP = 5_000_000;
const DEFAULT_TRACE_STEPS = 30;
const MAX_TRACE_STEPS = 500;
const MAX_PORT_WRITES = 20;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const h2 = (v: number): string => (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
const h4 = (v: number): string => (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');

function optString(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw new ToolError(`'${key}' must be a string`);
  return v;
}

function reqString(args: Record<string, unknown>, key: string): string {
  const v = optString(args, key);
  if (v === undefined || v.trim() === '') throw new ToolError(`'${key}' is required and must be a non-empty string`);
  return v;
}

function optInt(args: Record<string, unknown>, key: string, def: number, min: number, max: number, cap = false): number {
  const v = args[key];
  if (v === undefined || v === null) return def;
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new ToolError(`'${key}' must be an integer`);
  if (v < min) throw new ToolError(`'${key}' must be >= ${min}`);
  if (v > max) {
    if (cap) return max;
    throw new ToolError(`'${key}' must be <= ${max}`);
  }
  return v;
}

function json(value: unknown): string {
  return '```json\n' + JSON.stringify(value) + '\n```';
}

function printable(bytes: number[]): string {
  let out = '';
  for (const b of bytes) {
    if (b === 0x0d) out += '\\r';
    else if (b === 0x0a) out += '\\n';
    else if (b === 0x09) out += '\\t';
    else if (b === 0x5c) out += '\\\\';
    else if (b >= 0x20 && b < 0x7f) out += String.fromCharCode(b);
    else out += `\\x${h2(b)}`;
  }
  return out;
}

function flagString(f: CpuSnapshot['flags']): string {
  const names: [keyof CpuSnapshot['flags'], string][] = [
    ['cy', 'CY'], ['ac', 'AC'], ['f0', 'F0'], ['rs1', 'RS1'], ['rs0', 'RS0'], ['ov', 'OV'], ['p', 'P'],
  ];
  const set = names.filter(([k]) => f[k]).map(([, n]) => n);
  return set.length ? set.join(' ') : '-';
}

/** Load program from `source` (assembled) or `hex`. */
function loadProgram(args: Record<string, unknown>): { cpu: Cpu; range: { min: number; max: number } } {
  const source = optString(args, 'source');
  const hex = optString(args, 'hex');
  if ((source === undefined) === (hex === undefined)) {
    throw new ToolError("provide exactly one of 'source' (8051 assembly) or 'hex' (Intel HEX)");
  }
  const cpu = createCpu();
  let hexText = hex;
  if (source !== undefined) {
    const r = assemble(source);
    if (!r.ok) {
      throw new ToolError('assembly failed:\n' + r.errors.map((e) => `  line ${e.line}: ${e.message}`).join('\n'));
    }
    hexText = r.hex;
  }
  try {
    const range = cpu.loadHex(hexText!);
    return { cpu, range };
  } catch (e) {
    throw new ToolError(`could not load HEX: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// ---------------------------------------------------------------------------
// Examples folder
// ---------------------------------------------------------------------------

/** examples/ sits one level above both mcp/ (source) and mcp-dist/ (built). */
export function examplesDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', 'examples');
}

interface ExampleEntry {
  id: string;
  title?: string;
  description?: string;
  story?: string;
  hex?: string;
  asm: string;
  c?: string;
}

function loadIndex(): ExampleEntry[] {
  const dir = examplesDir();
  if (!existsSync(join(dir, 'index.json'))) {
    throw new ToolError(`examples folder not found at ${dir} (expected next to the mcp/ or mcp-dist/ folder)`);
  }
  return JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as ExampleEntry[];
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const programProps = {
  source: { type: 'string', description: '8051 assembly source. Give this OR hex.' },
  hex: { type: 'string', description: 'Intel HEX text. Give this OR source.' },
};

function assembleTool(args: Record<string, unknown>): ToolResult {
  const source = reqString(args, 'source');
  const r = assemble(source);
  if (!r.ok) {
    const text =
      `Assembly FAILED with ${r.errors.length} error(s):\n` +
      r.errors.map((e) => `  line ${e.line}: ${e.message}`).join('\n') +
      '\n' + json({ ok: false, errors: r.errors });
    return { text, isError: true };
  }
  const size = r.listing.reduce((n, l) => n + l.bytes.length, 0);
  const text =
    `Assembly OK: ${size} bytes, address range ${h4(r.min)}h-${h4(r.max)}h.\n\nIntel HEX:\n${r.hex.trim()}\n\n` +
    json({ ok: true, bytes: size, min: r.min, max: r.max, hex: r.hex });
  return { text };
}

interface PortWrite { port: number; value: number; cycle: number }

function runTool(args: Record<string, unknown>): ToolResult {
  const maxCycles = optInt(args, 'maxCycles', DEFAULT_MAX_CYCLES, 1, MAX_CYCLES_CAP, true);
  const serialInput = optString(args, 'serialInput') ?? '';
  const bpRaw = args['breakpoints'];
  const breakpoints = new Set<number>();
  if (bpRaw !== undefined && bpRaw !== null) {
    if (!Array.isArray(bpRaw)) throw new ToolError("'breakpoints' must be an array of addresses");
    for (const b of bpRaw) {
      if (typeof b !== 'number' || !Number.isInteger(b) || b < 0 || b > 0xffff) {
        throw new ToolError("'breakpoints' entries must be integers 0-65535");
      }
      breakpoints.add(b);
    }
  }
  const pinsRaw = args['pins'];
  const pins: [0 | 1 | 2 | 3, number][] = [];
  if (pinsRaw !== undefined && pinsRaw !== null) {
    if (typeof pinsRaw !== 'object' || Array.isArray(pinsRaw)) throw new ToolError("'pins' must be an object like { \"p3\": 251 }");
    for (const [k, v] of Object.entries(pinsRaw as Record<string, unknown>)) {
      const m = /^p([0-3])$/i.exec(k);
      if (!m) throw new ToolError(`unknown pin port '${k}' (use p0, p1, p2, p3)`);
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255) throw new ToolError(`pins.${k} must be an integer 0-255`);
      pins.push([Number(m[1]) as 0 | 1 | 2 | 3, v]);
    }
  }

  const { cpu } = loadProgram(args);
  for (const [p, v] of pins) cpu.setPortPins(p, v);

  const tx: number[] = [];
  cpu.onSerialTx((b) => tx.push(b));
  const writes: PortWrite[] = [];
  let totalWrites = 0;
  cpu.onPortWrite((port, value, cycle) => {
    totalWrites++;
    writes.push({ port, value, cycle });
    if (writes.length > MAX_PORT_WRITES) writes.shift();
  });

  const input = Array.from(serialInput, (ch) => ch.charCodeAt(0) & 0xff);
  let fed = 0;
  let used = 0;
  let stop: string = 'Budget';
  const bps = breakpoints.size ? breakpoints : undefined;
  const SLICE = 200;
  let first = true;
  while (used < maxCycles) {
    if (!first && bps?.has(cpu.snapshot().pc)) { stop = 'Breakpoint'; break; }
    first = false;
    if (fed < input.length) {
      const scon = cpu.snapshot().uart.scon;
      if ((scon & 0x10) !== 0 && (scon & 0x01) === 0) cpu.serialRx(input[fed++]!);
    }
    const budget = Math.min(fed < input.length ? SLICE : maxCycles, maxCycles - used);
    const r = cpu.run(budget, bps);
    used += r.cycles;
    if (r.stop !== 'Budget') { stop = r.stop; break; }
  }

  const s = cpu.snapshot();
  const portNames = ['P0', 'P1', 'P2', 'P3'];
  const ports = [0x00, 0x10, 0x20, 0x30].map((o) => s.sfr[o]!);
  const regs = s.banks[s.bank]!;
  const warnings = s.warnings;
  const lines = [
    `Stopped: ${stop} after ${s.cycles} machine cycles; PC ${h4(s.pc)}h, next: ${s.next?.text ?? '?'}`,
    `Serial out: "${printable(tx)}"  hex: [${tx.map(h2).join(' ')}]` + (input.length ? `  (fed ${fed}/${input.length} input bytes)` : ''),
    `PC=${h4(s.pc)}h A=${h2(s.a)} B=${h2(s.b)} SP=${h2(s.sp)} DPTR=${h4(s.dptr)} PSW=${h2(s.psw)} [${flagString(s.flags)}] bank=${s.bank}`,
    `R0-R7: ${regs.map(h2).join(' ')}`,
    `Ports: ${ports.map((v, i) => `${portNames[i]}=${h2(v)}`).join(' ')}`,
    `Timers: T0 mode${s.timers.t0.mode} ${h2(s.timers.t0.th)}${h2(s.timers.t0.tl)} ${s.timers.t0.running ? 'running' : 'stopped'}${s.timers.t0.overflowFlag ? ' TF0' : ''}; ` +
      `T1 mode${s.timers.t1.mode} ${h2(s.timers.t1.th)}${h2(s.timers.t1.tl)} ${s.timers.t1.running ? 'running' : 'stopped'}${s.timers.t1.overflowFlag ? ' TF1' : ''}`,
    writes.length
      ? `Last port writes (${writes.length} of ${totalWrites}): ` + writes.map((w) => `P${w.port}=${h2(w.value)}@${w.cycle}`).join(' ')
      : 'Port writes: none',
    warnings.length ? `Warnings:\n${warnings.map((w) => '  - ' + w).join('\n')}` : 'Warnings: none',
  ];
  const data = {
    stop,
    cycles: s.cycles,
    serialOutput: { text: String.fromCharCode(...tx), hex: tx.map(h2).join(' ') },
    serialInputConsumed: fed,
    pc: s.pc, a: s.a, b: s.b, sp: s.sp, dptr: s.dptr, psw: s.psw, flags: s.flags, bank: s.bank,
    registers: regs,
    ports: { p0: ports[0], p1: ports[1], p2: ports[2], p3: ports[3] },
    timers: s.timers,
    portWrites: { total: totalWrites, last: writes },
    warnings,
  };
  return { text: lines.join('\n') + '\n\n' + json(data) };
}

function traceTool(args: Record<string, unknown>): ToolResult {
  const steps = optInt(args, 'steps', DEFAULT_TRACE_STEPS, 1, MAX_TRACE_STEPS, true);
  const { cpu } = loadProgram(args);
  const tx: number[] = [];
  cpu.onSerialTx((b) => tx.push(b));
  const portW: string[] = [];
  cpu.onPortWrite((port, value) => portW.push(`P${port}<-${h2(value)}`));

  const out: string[] = [];
  const rows: { addr: number; text: string; changes: string[] }[] = [];
  let prev = cpu.snapshot();
  let stopped: string | null = null;
  for (let i = 0; i < steps; i++) {
    const addr = prev.pc;
    const dis = cpu.disassemble(addr);
    tx.length = 0;
    portW.length = 0;
    const r = cpu.step();
    if (r.stop && r.cycles === 0) { stopped = r.stop; break; }
    const cur = cpu.snapshot();
    const changes = diffSnapshots(prev, cur);
    for (const b of tx) changes.push(`TX '${printable([b])}'`);
    out.push(`${h4(addr)}  ${dis.text.padEnd(22)}${changes.length ? '; ' + changes.join(', ') : ''}`);
    rows.push({ addr, text: dis.text, changes });
    prev = cur;
    if (r.stop) { stopped = r.stop; break; }
  }
  const header = `Traced ${rows.length} instruction(s)` + (stopped ? `, stopped: ${stopped}` : '') + `; final cycles ${prev.cycles}, PC ${h4(prev.pc)}h`;
  out.unshift(header + '\n(timer counter registers TL0/TH0/TL1/TH1 are omitted from changes)');
  return { text: out.join('\n') + '\n\n' + json({ stop: stopped, steps: rows }) };
}

const TIMER_COUNTERS = new Set([0x8a, 0x8b, 0x8c, 0x8d]);

function diffSnapshots(a: CpuSnapshot, b: CpuSnapshot): string[] {
  const c: string[] = [];
  const bankBase = b.bank * 8;
  const sfrName = (addr: number): string => SFR_NAMES[addr] ?? hex8(addr);
  for (let i = 0; i < b.iram.length; i++) {
    if (a.iram[i] === b.iram[i]) continue;
    const label = i >= bankBase && i < bankBase + 8 ? `R${i - bankBase}` : `[${hex8(i)}]`;
    c.push(`${label}=${h2(b.iram[i]!)}`);
  }
  for (let i = 0; i < b.sfr.length; i++) {
    const addr = 0x80 + i;
    if (a.sfr[i] === b.sfr[i] || TIMER_COUNTERS.has(addr)) continue;
    if (addr === 0x99) continue; // SBUF reads show the receive buffer
    if (addr === 0xd0) { // PSW: show flags
      c.push(`PSW=${h2(b.psw)} [${flagString(b.flags)}]`);
      continue;
    }
    c.push(`${addr === 0xe0 ? 'A' : sfrName(addr)}=${h2(b.sfr[i]!)}`);
  }
  if (a.sfr[0x19] !== b.sfr[0x19]) c.push(`SBUF=${h2(b.sfr[0x19]!)}`);
  return c;
}

function disassembleTool(args: Record<string, unknown>): ToolResult {
  const start = optInt(args, 'start', 0, 0, 0xffff);
  const count = optInt(args, 'count', 20, 1, 500, true);
  const { cpu } = loadProgram(args);
  const lines: string[] = [];
  const rows: { addr: number; bytes: string; text: string }[] = [];
  let addr = start;
  for (let i = 0; i < count && addr <= 0xffff; i++) {
    const d = cpu.disassemble(addr);
    const bytes = d.bytes.map(h2).join(' ');
    lines.push(`${h4(addr)}  ${bytes.padEnd(9)} ${d.text}`);
    rows.push({ addr, bytes, text: d.text });
    addr += d.length;
  }
  return { text: lines.join('\n') + '\n\n' + json({ lines: rows }) };
}

function listExamplesTool(): ToolResult {
  const index = loadIndex();
  const text = index.map((e) => `${e.id}: ${e.title ?? ''} - ${e.description ?? ''}`).join('\n');
  return { text: text + '\n\n' + json(index.map((e) => ({ id: e.id, title: e.title, description: e.description }))) };
}

function getExampleTool(args: Record<string, unknown>): ToolResult {
  const id = reqString(args, 'id');
  const index = loadIndex();
  const e = index.find((x) => x.id === id);
  if (!e) throw new ToolError(`unknown example '${id}'. Available: ${index.map((x) => x.id).join(', ')}`);
  const dir = examplesDir();
  const read = (f: string | undefined): string | undefined => {
    if (!f) return undefined;
    const p = join(dir, f);
    return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
  };
  const asm = read(e.asm);
  const c = read(e.c);
  const text =
    `Example ${e.id}: ${e.title ?? ''}\n${e.description ?? ''}\n${e.story ?? ''}\n\n` +
    `--- ${e.asm} ---\n${asm ?? '(missing)'}\n\n` +
    (c !== undefined ? `--- ${e.c} ---\n${c}\n\n` : '') +
    json({ id: e.id, title: e.title, description: e.description, story: e.story, asm, c });
  return { text };
}

export const TOOLS: ToolDef[] = [
  {
    name: 'assemble_8051',
    description: 'Assemble 8051 assembly source. Returns ok/errors with line numbers, byte size, address range and the Intel HEX.',
    inputSchema: {
      type: 'object',
      properties: { source: { type: 'string', description: '8051 assembly source text' } },
      required: ['source'],
    },
    run: assembleTool,
  },
  {
    name: 'run_8051',
    description:
      'Assemble (source) or load (hex) a program and run it on the emulated 8051. Reports stop reason, cycles, serial output, ' +
      'registers, ports, timers, warnings and the last port writes.',
    inputSchema: {
      type: 'object',
      properties: {
        ...programProps,
        maxCycles: { type: 'integer', description: `Machine-cycle budget (default ${DEFAULT_MAX_CYCLES}, max ${MAX_CYCLES_CAP})`, minimum: 1 },
        serialInput: { type: 'string', description: 'Text fed to the UART one byte at a time whenever the program has REN=1 and RI=0' },
        pins: { type: 'object', description: 'External pin levels per port, e.g. { "p3": 251 } holds P3.2 low', properties: { p0: { type: 'integer' }, p1: { type: 'integer' }, p2: { type: 'integer' }, p3: { type: 'integer' } } },
        breakpoints: { type: 'array', items: { type: 'integer' }, description: 'Code addresses at which to stop' },
      },
    },
    run: runTool,
  },
  {
    name: 'trace_8051',
    description: 'Single-step a program and list one line per executed instruction: address, disassembly and what changed (registers, flags, RAM, SFRs).',
    inputSchema: {
      type: 'object',
      properties: { ...programProps, steps: { type: 'integer', description: `Instructions to trace (default ${DEFAULT_TRACE_STEPS}, max ${MAX_TRACE_STEPS})`, minimum: 1 } },
    },
    run: traceTool,
  },
  {
    name: 'disassemble_8051',
    description: 'Disassemble a program (from assembly source or Intel HEX).',
    inputSchema: {
      type: 'object',
      properties: {
        ...programProps,
        start: { type: 'integer', description: 'Start address (default 0)', minimum: 0, maximum: 65535 },
        count: { type: 'integer', description: 'Number of instructions (default 20)', minimum: 1 },
      },
    },
    run: disassembleTool,
  },
  {
    name: 'list_examples',
    description: 'List the example programs bundled with the project.',
    inputSchema: { type: 'object', properties: {} },
    run: () => listExamplesTool(),
  },
  {
    name: 'get_example',
    description: 'Get the assembly (and C) source of a bundled example by id.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Example id from list_examples' } },
      required: ['id'],
    },
    run: getExampleTool,
  },
];

/** Run a tool by name. Throws only for an unknown name; tool failures become isError results. */
export function callTool(name: string, args: unknown): ToolResult | null {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return null;
  try {
    if (args !== undefined && args !== null && (typeof args !== 'object' || Array.isArray(args))) {
      throw new ToolError('arguments must be an object');
    }
    return tool.run((args ?? {}) as Record<string, unknown>);
  } catch (e) {
    if (e instanceof ToolError) return { text: `Error: ${e.message}`, isError: true };
    return { text: `Internal error: ${e instanceof Error ? e.message : String(e)}`, isError: true };
  }
}
