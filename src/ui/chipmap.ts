// Maps code activity to the blocks of the chip picture. Pure functions, no DOM.

import type { CpuSnapshot } from '../core/index';
import type { SnapshotDiff } from './diff';

export type BlockId = 'ctrl' | 'rom' | 'ram' | 'alu' | 'regs' | 'timers' | 'uart' | 'int' | 'ports';

export const BLOCKS: readonly { id: BlockId; label: string; title: string }[] = [
  { id: 'ctrl', label: 'CONTROL', title: 'Control unit: decodes each instruction and tells the other blocks what to do.' },
  { id: 'rom', label: 'PROGRAM', title: 'Program memory: where the instructions are stored. Read on every step.' },
  { id: 'ram', label: 'RAM', title: 'Working memory (128 bytes) and the stack.' },
  { id: 'alu', label: 'ALU', title: 'Arithmetic logic unit: adds, subtracts, compares and shifts numbers.' },
  { id: 'regs', label: 'REGS', title: 'Registers: A (accumulator), B, R0-R7, DPTR and the status flags.' },
  { id: 'timers', label: 'TIMERS', title: 'Two built-in stopwatches that count machine cycles.' },
  { id: 'uart', label: 'SERIAL', title: 'The serial port (UART): sends and receives bytes one bit at a time.' },
  { id: 'int', label: 'IRQ', title: 'Interrupt controller: lets a timer or the serial port interrupt the program.' },
  { id: 'ports', label: 'PORTS', title: 'I/O ports P0-P3: the 32 pins that talk to the outside world.' },
];

const ALU_MNEMONICS = new Set([
  'ADD', 'ADDC', 'SUBB', 'INC', 'DEC', 'MUL', 'DIV', 'DA', 'ANL', 'ORL', 'XRL', 'CPL', 'SWAP',
  'RL', 'RLC', 'RR', 'RRC', 'CJNE', 'DJNZ',
]);
const STACK_MNEMONICS = new Set(['PUSH', 'POP', 'ACALL', 'LCALL', 'RET', 'RETI']);

const VECTORS = new Set([0x03, 0x0b, 0x13, 0x1b, 0x23]);
const PORT_ADDRS = [0x80, 0x90, 0xa0, 0xb0];

/** Blocks an instruction (as disassembled text) will use. Every instruction fetches and decodes. */
export function blocksForInstruction(text: string): Set<BlockId> {
  const out = new Set<BlockId>(['ctrl', 'rom']);
  const space = text.indexOf(' ');
  const mnemonic = space < 0 ? text : text.slice(0, space);
  const rest = space < 0 ? '' : text.slice(space + 1);

  if (ALU_MNEMONICS.has(mnemonic)) out.add('alu');
  if (mnemonic === 'CLR' && /(^|,)A$/.test(rest)) out.add('regs');
  if (/(^|[,@+])(A|B|ACC|DPTR|AB|C|R[0-7])(?=,|$)/.test(rest) || mnemonic === 'DA') out.add('regs');
  if (/@R[01]/.test(rest)) out.add('ram');
  if (/(^|,)[0-7][0-9A-F]h(?=,|$)/.test(rest)) out.add('ram'); // direct address 00h-7Fh
  if (STACK_MNEMONICS.has(mnemonic)) out.add('ram');
  if (mnemonic === 'RETI') out.add('int');
  if (mnemonic === 'MOVX' || /\bP[0-3](\.\d)?\b/.test(rest)) out.add('ports');
  if (/\b(SBUF|SCON|TI|RI|REN|SM[0-2]|TB8|RB8)\b/.test(rest)) out.add('uart');
  if (/\b(TMOD|TCON|TH[01]|TL[01]|TR[01]|TF[01]|IT[01])\b/.test(rest)) out.add('timers');
  if (/\b(IE|IP|EA|ES|ET[01]|EX[01]|PS|PT[01]|PX[01]|IE[01])\b/.test(rest)) out.add('int');
  return out;
}

/** Blocks that were busy between two snapshots. In single-step mode the executed instruction is used too. */
export function activeBlocks(curr: CpuSnapshot, prev: CpuSnapshot | null, diff: SnapshotDiff): Set<BlockId> {
  const out = new Set<BlockId>();
  if (prev === null) return out;

  if (curr.cycles > prev.cycles) {
    out.add('ctrl');
    out.add('rom');
  }
  for (const name of ['A', 'B', 'DPTR', 'PSW', 'R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']) {
    if (diff.regs.has(name)) out.add('regs');
  }
  for (const flag of ['CY', 'AC', 'OV']) if (diff.regs.has(flag)) out.add('alu');
  if (diff.iram.size > 0) out.add('ram');
  if (PORT_ADDRS.some((a) => diff.sfr.has(a))) out.add('ports');
  for (let a = 0x88; a <= 0x8d; a++) if (diff.sfr.has(a)) out.add('timers');
  if (diff.sfr.has(0x98) || diff.sfr.has(0x99) || curr.uart.txBusyCycles > 0) out.add('uart');
  if (diff.sfr.has(0xa8) || diff.sfr.has(0xb8)) out.add('int');
  if (VECTORS.has(curr.pc) && prev.pc !== curr.pc) out.add('int');

  const stepped = curr.cycles > prev.cycles && curr.cycles - prev.cycles <= 8;
  if (stepped && prev.next) for (const b of blocksForInstruction(prev.next.text)) out.add(b);
  return out;
}

/** Readable list for the caption under the chip. */
export function describeBlocks(blocks: Iterable<BlockId>): string {
  const names = new Map(BLOCKS.map((b) => [b.id, b.label]));
  return [...blocks].map((id) => names.get(id) ?? id).join(', ');
}

// ---------------------------------------------------------------------------
// Pin layout of the 40-pin DIP package
// ---------------------------------------------------------------------------

export interface PinInfo {
  /** Physical pin number 1-40. */
  n: number;
  name: string;
  title: string;
  /** Port number and bit for I/O pins. */
  port?: 0 | 1 | 2 | 3;
  bit?: number;
  kind: 'io' | 'power' | 'ground' | 'clock' | 'ctrl';
}

const P3_ALT = ['RXD', 'TXD', 'INT0', 'INT1', 'T0', 'T1', 'WR', 'RD'];

export function buildPins(): PinInfo[] {
  const pins: PinInfo[] = [];
  const io = (n: number, port: 0 | 1 | 2 | 3, bit: number): PinInfo => ({
    n,
    name: port === 3 ? `P3.${bit} ${P3_ALT[bit]}` : `P${port}.${bit}`,
    title: port === 3 ? `P3.${bit} (${P3_ALT[bit]}): click to drive this pin` : `P${port}.${bit}`,
    port,
    bit,
    kind: 'io',
  });
  for (let n = 1; n <= 8; n++) pins.push(io(n, 1, n - 1));
  pins.push({ n: 9, name: 'RST', title: 'Reset input', kind: 'ctrl' });
  for (let n = 10; n <= 17; n++) pins.push(io(n, 3, n - 10));
  pins.push({ n: 18, name: 'XTAL2', title: 'Crystal oscillator output', kind: 'clock' });
  pins.push({ n: 19, name: 'XTAL1', title: 'Crystal oscillator input', kind: 'clock' });
  pins.push({ n: 20, name: 'GND', title: 'Ground (0 V)', kind: 'ground' });
  for (let n = 21; n <= 28; n++) pins.push(io(n, 2, n - 21));
  pins.push({ n: 29, name: 'PSEN', title: 'Program store enable', kind: 'ctrl' });
  pins.push({ n: 30, name: 'ALE', title: 'Address latch enable', kind: 'ctrl' });
  pins.push({ n: 31, name: 'EA', title: 'External access (tied high: run the internal program)', kind: 'power' });
  for (let n = 32; n <= 39; n++) pins.push(io(n, 0, 39 - n));
  pins.push({ n: 40, name: 'VCC', title: 'Power supply (+5 V)', kind: 'power' });
  return pins;
}
