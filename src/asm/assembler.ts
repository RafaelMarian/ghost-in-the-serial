// A small two-pass 8051 assembler (classic Intel/Keil syntax). Pure TypeScript: no DOM.
// It reuses the core opcode table, so the encoder and the emulator can never disagree.
//
// Supported: labels, ORG, END, EQU/BIT/DATA/IDATA/XDATA/CODE equates, DB, DW, DS,
// expressions (+ - * / % & | ^ ~ << >> parentheses, HIGH(), LOW(), $, 'c', 20h, 0x20, 1010b),
// bit syntax like P1.0 / ACC.7 / 20h.3, and JMP/CALL as aliases for LJMP/LCALL.

import { BIT, OPCODES, SFR_NAMES, type OpInfo, type OperandKind } from '../core/index';

export interface AsmError {
  line: number;
  message: string;
}

export interface ListingEntry {
  line: number;
  addr: number;
  bytes: number[];
}

export interface AsmResult {
  ok: boolean;
  errors: AsmError[];
  listing: ListingEntry[];
  /** Intel HEX text (16 data bytes per record), empty when there are errors. */
  hex: string;
  /** Lowest and highest address written (0/0 when nothing was assembled). */
  min: number;
  max: number;
  symbols: Map<string, number>;
}

class AsmFail extends Error {}

// ---------------------------------------------------------------------------
// Opcode lookup by "skeleton": the mnemonic plus the shape of each operand.
// ---------------------------------------------------------------------------

interface Encoding {
  info: OpInfo;
  /**
   * For each operand position in the source text: the placeholder number it fills, or -1 for a
   * literal operand such as A or R7. 'MOV A,#$0' -> [-1, 0]; 'MOV $1,$0' -> [1, 0].
   */
  slots: number[];
}

function templateSkeleton(template: string): string {
  return template.replace(/#\$\d/g, '#').replace(/\/\$\d/g, '/X').replace(/\$\d/g, 'X');
}

const BY_SKELETON = new Map<string, Encoding>();
for (const info of OPCODES) {
  if (!info) continue;
  const skeleton = templateSkeleton(info.template);
  if (BY_SKELETON.has(skeleton)) continue; // AJMP/ACALL appear 8 times: keep the first opcode
  const space = info.template.indexOf(' ');
  const operandText = space < 0 ? [] : info.template.slice(space + 1).split(',');
  const slots = operandText.map((op) => {
    const m = /\$(\d)/.exec(op);
    return m ? Number(m[1]) : -1;
  });
  BY_SKELETON.set(skeleton, { info, slots });
}

const LITERALS = new Set([
  'A', 'C', 'AB', 'DPTR', 'R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7',
  '@R0', '@R1', '@A+DPTR', '@A+PC', '@DPTR',
]);

/** Exposed for tests: every skeleton must map to exactly one opcode. */
export function skeletonCount(): number {
  return BY_SKELETON.size;
}

function normalizeLiteral(operand: string): string | null {
  const t = operand.replace(/\s+/g, '').toUpperCase();
  return LITERALS.has(t) ? t : null;
}

function operandSkeleton(operand: string): string {
  const literal = normalizeLiteral(operand);
  if (literal) return literal;
  const t = operand.trim();
  if (t.startsWith('#')) return '#';
  if (t.startsWith('/')) return '/X';
  return 'X';
}

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function stripComment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quote) {
      if (ch === quote) quote = '';
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === ';') return line.slice(0, i);
  }
  return line;
}

function splitOperands(text: string): string[] {
  const out: string[] = [];
  let quote = '';
  let depth = 0;
  let current = '';
  for (const ch of text) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
    } else if (ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ')') {
      depth--;
      current += ch;
    } else if (ch === ',' && depth === 0) {
      out.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim() !== '' || out.length > 0) out.push(current.trim());
  return out;
}

// ---------------------------------------------------------------------------
// Expressions
// ---------------------------------------------------------------------------

interface EvalContext {
  symbols: Map<string, number>;
  pc: number;
}

type Tok = { t: 'num' | 'id' | 'op' | 'str'; v: string };

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === "'" || ch === '"') {
      const end = src.indexOf(ch, i + 1);
      if (end < 0) throw new AsmFail('unterminated character literal');
      toks.push({ t: 'str', v: src.slice(i + 1, end) });
      i = end + 1;
    } else if (/[0-9]/.test(ch)) {
      const m = /^[0-9][0-9A-Za-z]*/.exec(src.slice(i))!;
      toks.push({ t: 'num', v: m[0] });
      i += m[0].length;
    } else if (/[A-Za-z_?]/.test(ch)) {
      const m = /^[A-Za-z_?][A-Za-z0-9_?]*/.exec(src.slice(i))!;
      toks.push({ t: 'id', v: m[0] });
      i += m[0].length;
    } else if (src.startsWith('<<', i) || src.startsWith('>>', i)) {
      toks.push({ t: 'op', v: src.slice(i, i + 2) });
      i += 2;
    } else if ('+-*/%&|^~().$'.includes(ch)) {
      toks.push({ t: 'op', v: ch });
      i++;
    } else {
      throw new AsmFail(`unexpected character '${ch}'`);
    }
  }
  return toks;
}

function parseNumber(text: string): number {
  if (/^0[xX][0-9a-fA-F]+$/.test(text)) return parseInt(text.slice(2), 16);
  if (/^[0-9][0-9a-fA-F]*[hH]$/.test(text)) return parseInt(text.slice(0, -1), 16);
  if (/^[01]+[bB]$/.test(text)) return parseInt(text.slice(0, -1), 2);
  if (/^[0-7]+[oOqQ]$/.test(text)) return parseInt(text.slice(0, -1), 8);
  if (/^[0-9]+[dD]?$/.test(text)) return parseInt(text.replace(/[dD]$/, ''), 10);
  throw new AsmFail(`bad number '${text}'`);
}

function bitAddress(base: number, n: number): number {
  if (n < 0 || n > 7) throw new AsmFail(`bit number ${n} must be 0-7`);
  if (base < 0x80) {
    if (base >= 0x20 && base <= 0x2f) return (base - 0x20) * 8 + n;
    throw new AsmFail(`address ${base.toString(16).toUpperCase()}h is not bit-addressable (use 20h-2Fh)`);
  }
  if (base % 8 !== 0) throw new AsmFail(`address ${base.toString(16).toUpperCase()}h is not bit-addressable`);
  return base + n;
}

function evaluate(src: string, ctx: EvalContext): number {
  const toks = tokenize(src);
  let pos = 0;
  const peek = (): Tok | undefined => toks[pos];
  const isOp = (v: string): boolean => peek()?.t === 'op' && peek()!.v === v;

  const primary = (): number => {
    const tok = toks[pos++];
    if (!tok) throw new AsmFail('expression expected');
    let value: number;
    if (tok.t === 'num') value = parseNumber(tok.v);
    else if (tok.t === 'str') {
      if (tok.v.length !== 1) throw new AsmFail(`character literal '${tok.v}' must be one character`);
      value = tok.v.charCodeAt(0);
    } else if (tok.t === 'id') {
      const name = tok.v.toUpperCase();
      if ((name === 'HIGH' || name === 'LOW') && isOp('(')) {
        pos++;
        const inner = expr(0);
        if (!isOp(')')) throw new AsmFail("missing ')'");
        pos++;
        value = name === 'HIGH' ? (inner >> 8) & 0xff : inner & 0xff;
      } else {
        const found = ctx.symbols.get(name);
        if (found === undefined) throw new AsmFail(`undefined symbol '${tok.v}'`);
        value = found;
      }
    } else if (tok.v === '$') value = ctx.pc;
    else if (tok.v === '(') {
      value = expr(0);
      if (!isOp(')')) throw new AsmFail("missing ')'");
      pos++;
    } else if (tok.v === '-') value = -primary();
    else if (tok.v === '+') value = primary();
    else if (tok.v === '~') value = ~primary();
    else throw new AsmFail(`unexpected '${tok.v}'`);

    // bit selector: X.n
    while (isOp('.') && toks[pos + 1]?.t === 'num') {
      pos++;
      value = bitAddress(value, parseNumber(toks[pos++]!.v));
    }
    return value;
  };

  const PREC: Record<string, number> = {
    '|': 1, '^': 2, '&': 3, '<<': 4, '>>': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6,
  };

  const expr = (minPrec: number): number => {
    let left = primary();
    for (;;) {
      const tok = peek();
      if (!tok || tok.t !== 'op') break;
      const prec = PREC[tok.v];
      if (prec === undefined || prec < minPrec) break;
      pos++;
      const right = expr(prec + 1);
      switch (tok.v) {
        case '+': left = left + right; break;
        case '-': left = left - right; break;
        case '*': left = left * right; break;
        case '/':
          if (right === 0) throw new AsmFail('division by zero');
          left = Math.trunc(left / right);
          break;
        case '%':
          if (right === 0) throw new AsmFail('division by zero');
          left = left % right;
          break;
        case '&': left = left & right; break;
        case '|': left = left | right; break;
        case '^': left = left ^ right; break;
        case '<<': left = left << right; break;
        case '>>': left = left >> right; break;
      }
    }
    return left;
  };

  const result = expr(0);
  if (pos < toks.length) throw new AsmFail(`unexpected '${toks[pos]!.v}'`);
  return result;
}

// ---------------------------------------------------------------------------
// Parsing lines
// ---------------------------------------------------------------------------

type Item =
  | { line: number; kind: 'org' | 'ds'; arg: string }
  | { line: number; kind: 'end' }
  | { line: number; kind: 'equ'; name: string; arg: string }
  | { line: number; kind: 'db' | 'dw'; args: string[] }
  | { line: number; kind: 'insn'; mnemonic: string; operands: string[] };

const EQU_WORDS = /^(EQU|BIT|DATA|IDATA|XDATA|CODE)$/i;

interface Parsed {
  labels: { line: number; name: string }[];
  item?: Item;
}

function parseLine(raw: string, line: number): Parsed {
  let rest = stripComment(raw).trim();
  const labels: Parsed['labels'] = [];
  for (;;) {
    const m = /^([A-Za-z_?][A-Za-z0-9_?]*)\s*:\s*(.*)$/.exec(rest);
    if (!m) break;
    labels.push({ line, name: m[1]! });
    rest = m[2]!.trim();
  }
  if (rest === '') return { labels };

  const def = /^([A-Za-z_?][A-Za-z0-9_?]*)\s+(EQU|BIT|DATA|IDATA|XDATA|CODE)\b\s*(.*)$/i.exec(rest);
  if (def && EQU_WORDS.test(def[2]!)) {
    return { labels, item: { line, kind: 'equ', name: def[1]!, arg: def[3]!.trim() } };
  }

  const m = /^([A-Za-z]+)\b\s*(.*)$/.exec(rest);
  if (!m) throw new AsmFail(`cannot understand '${rest}'`);
  const word = m[1]!.toUpperCase();
  const tail = m[2]!.trim();
  switch (word) {
    case 'ORG': return { labels, item: { line, kind: 'org', arg: tail } };
    case 'END': return { labels, item: { line, kind: 'end' } };
    case 'DS': return { labels, item: { line, kind: 'ds', arg: tail } };
    case 'DB': return { labels, item: { line, kind: 'db', args: splitOperands(tail) } };
    case 'DW': return { labels, item: { line, kind: 'dw', args: splitOperands(tail) } };
    default: return { labels, item: { line, kind: 'insn', mnemonic: word, operands: tail === '' ? [] : splitOperands(tail) } };
  }
}

/** String argument for DB (e.g. 'BOO!'): longer than one character, no inner quote. */
function stringArg(arg: string): string | null {
  const m = /^'([^']*)'$/.exec(arg) ?? /^"([^"]*)"$/.exec(arg);
  return m && m[1]!.length !== 1 ? m[1]! : null;
}

function findEncoding(mnemonic: string, operands: string[]): Encoding {
  const skeleton = (m: string): string =>
    operands.length === 0 ? m : `${m} ${operands.map(operandSkeleton).join(',')}`;
  let found = BY_SKELETON.get(skeleton(mnemonic));
  if (!found && mnemonic === 'JMP') found = BY_SKELETON.get(skeleton('LJMP'));
  if (!found && mnemonic === 'CALL') found = BY_SKELETON.get(skeleton('LCALL'));
  if (!found) {
    throw new AsmFail(`'${mnemonic}${operands.length ? ' ' + operands.join(',') : ''}' is not a valid 8051 instruction form`);
  }
  return found;
}

function hexByte(v: number): string {
  return v.toString(16).toUpperCase().padStart(2, '0');
}

function encode(enc: Encoding, operands: string[], addr: number, ctx: EvalContext): number[] {
  const { info, slots } = enc;
  const values: string[] = [];
  slots.forEach((n, i) => {
    if (n >= 0) values[n] = operands[i]!.trim().replace(/^[#/]/, '');
  });
  const next = addr + info.bytes;
  const out: number[] = [info.op];
  const range = (v: number, lo: number, hi: number, what: string): number => {
    if (v < lo || v > hi) throw new AsmFail(`${what} ${v} is out of range (${lo}..${hi})`);
    return v;
  };

  info.kinds.forEach((kind: OperandKind, n: number) => {
    const v = evaluate(values[n]!, ctx);
    switch (kind) {
      case 'direct':
        out.push(range(v, 0, 255, 'address'));
        break;
      case 'imm':
        out.push(range(v, -128, 255, 'value') & 0xff);
        break;
      case 'bit':
        out.push(range(v, 0, 255, 'bit address'));
        break;
      case 'imm16':
      case 'addr16':
        range(v, 0, 0xffff, kind === 'imm16' ? 'value' : 'address');
        out.push((v >> 8) & 0xff, v & 0xff);
        break;
      case 'rel': {
        const offset = range(v, 0, 0xffff, 'address') - next;
        if (offset < -128 || offset > 127) {
          throw new AsmFail(`jump target is ${offset} bytes away; short jumps reach -128..127 (use LJMP)`);
        }
        out.push(offset & 0xff);
        break;
      }
      case 'addr11':
        range(v, 0, 0xffff, 'address');
        if ((v & 0xf800) !== (next & 0xf800)) {
          throw new AsmFail('target is in a different 2 KB page (use LJMP / LCALL)');
        }
        out[0] = info.op | (((v >> 8) & 7) << 5);
        out.push(v & 0xff);
        break;
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// The assembler
// ---------------------------------------------------------------------------

export function assemble(source: string): AsmResult {
  const errors: AsmError[] = [];
  const fail = (line: number, e: unknown): void => {
    if (errors.some((x) => x.line === line)) return; // one message per line is enough
    errors.push({ line, message: e instanceof AsmFail ? e.message : String(e) });
  };

  const predefined = new Map<string, number>();
  for (const [addr, name] of Object.entries(SFR_NAMES)) predefined.set(name, Number(addr));
  for (const [name, addr] of Object.entries(BIT)) predefined.set(name, addr);
  const symbols = new Map(predefined);
  const userDefined = new Set<string>();

  const define = (line: number, name: string, value: number): void => {
    const key = name.toUpperCase();
    if (userDefined.has(key)) throw new AsmFail(`symbol '${name}' is already defined`);
    userDefined.add(key);
    symbols.set(key, value);
    void line;
  };

  // Parse
  const items: Item[] = [];
  const labelAt: { name: string; line: number; index: number }[] = [];
  source.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    try {
      const parsed = parseLine(raw, line);
      for (const l of parsed.labels) labelAt.push({ name: l.name, line, index: items.length });
      if (parsed.item) items.push(parsed.item);
    } catch (e) {
      fail(line, e);
    }
  });

  // Pass 1: addresses and equates
  const addrOf: number[] = new Array<number>(items.length + 1).fill(0);
  let loc = 0;
  let endIndex = items.length;
  const labelsByIndex = new Map<number, { name: string; line: number }[]>();
  for (const l of labelAt) {
    const list = labelsByIndex.get(l.index) ?? [];
    list.push(l);
    labelsByIndex.set(l.index, list);
  }
  const defineLabelsAt = (index: number): void => {
    for (const l of labelsByIndex.get(index) ?? []) {
      try {
        define(l.line, l.name, loc);
      } catch (e) {
        fail(l.line, e);
      }
    }
  };

  const sizes: number[] = new Array<number>(items.length).fill(0);
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx]!;
    defineLabelsAt(idx);
    addrOf[idx] = loc;
    try {
      switch (item.kind) {
        case 'org':
          loc = evaluate(item.arg, { symbols, pc: loc });
          if (loc < 0 || loc > 0xffff) throw new AsmFail('ORG address out of range');
          addrOf[idx] = loc;
          break;
        case 'end':
          endIndex = idx;
          break;
        case 'equ':
          define(item.line, item.name, evaluate(item.arg, { symbols, pc: loc }));
          break;
        case 'ds': {
          const n = evaluate(item.arg, { symbols, pc: loc });
          if (n < 0) throw new AsmFail('DS size must not be negative');
          sizes[idx] = n;
          loc += n;
          break;
        }
        case 'db': {
          let n = 0;
          for (const arg of item.args) n += stringArg(arg)?.length ?? 1;
          sizes[idx] = n;
          loc += n;
          break;
        }
        case 'dw':
          sizes[idx] = item.args.length * 2;
          loc += sizes[idx]!;
          break;
        case 'insn': {
          const enc = findEncoding(item.mnemonic, item.operands);
          sizes[idx] = enc.info.bytes;
          loc += enc.info.bytes;
          break;
        }
      }
    } catch (e) {
      fail(item.line, e);
    }
    if (item.kind === 'end') break;
  }
  if (endIndex === items.length) defineLabelsAt(items.length);

  // Pass 2: encode
  const image = new Uint8Array(0x10000);
  const used = new Uint8Array(0x10000);
  const listing: ListingEntry[] = [];
  const emit = (line: number, addr: number, bytes: number[]): void => {
    if (addr + bytes.length > 0x10000) throw new AsmFail('code runs past FFFFh');
    bytes.forEach((b, i) => {
      if (used[addr + i]) throw new AsmFail(`address ${hexByte((addr + i) >> 8)}${hexByte((addr + i) & 0xff)}h is written twice (overlapping ORG?)`);
      image[addr + i] = b & 0xff;
      used[addr + i] = 1;
    });
    listing.push({ line, addr, bytes: bytes.map((b) => b & 0xff) });
  };

  for (let idx = 0; idx < Math.min(items.length, endIndex); idx++) {
    const item = items[idx]!;
    const addr = addrOf[idx]!;
    const ctx: EvalContext = { symbols, pc: addr };
    try {
      switch (item.kind) {
        case 'db': {
          const bytes: number[] = [];
          for (const arg of item.args) {
            const text = stringArg(arg);
            if (text !== null) for (const ch of text) bytes.push(ch.charCodeAt(0) & 0xff);
            else bytes.push(evaluate(arg, ctx) & 0xff);
          }
          emit(item.line, addr, bytes);
          break;
        }
        case 'dw': {
          const bytes: number[] = [];
          for (const arg of item.args) {
            const v = evaluate(arg, ctx);
            bytes.push((v >> 8) & 0xff, v & 0xff);
          }
          emit(item.line, addr, bytes);
          break;
        }
        case 'ds':
          if (sizes[idx]! > 0) emit(item.line, addr, new Array<number>(sizes[idx]!).fill(0));
          break;
        case 'insn': {
          const enc = findEncoding(item.mnemonic, item.operands);
          emit(item.line, addr, encode(enc, item.operands, addr, ctx));
          break;
        }
        default:
          break;
      }
    } catch (e) {
      fail(item.line, e);
    }
  }

  errors.sort((a, b) => a.line - b.line);

  // Find the written range and build the HEX text.
  let min = -1;
  let max = -1;
  for (let a = 0; a < 0x10000; a++) {
    if (used[a]) {
      if (min < 0) min = a;
      max = a;
    }
  }
  let hex = '';
  if (errors.length === 0) {
    const lines: string[] = [];
    let a = 0;
    while (a < 0x10000) {
      if (!used[a]) {
        a++;
        continue;
      }
      let end = a;
      while (end < 0x10000 && used[end]) end++;
      for (let start = a; start < end; start += 16) {
        const data = Array.from(image.subarray(start, Math.min(start + 16, end)));
        const bytes = [data.length, start >> 8, start & 0xff, 0, ...data];
        const sum = bytes.reduce((s, b) => s + b, 0) & 0xff;
        lines.push(':' + [...bytes, (0x100 - sum) & 0xff].map(hexByte).join(''));
      }
      a = end;
    }
    lines.push(':00000001FF');
    hex = lines.join('\r\n') + '\r\n';
  }

  return {
    ok: errors.length === 0,
    errors,
    listing,
    hex,
    min: min < 0 ? 0 : min,
    max: max < 0 ? 0 : max,
    symbols,
  };
}
