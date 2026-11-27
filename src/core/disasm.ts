// Disassembler driven by the same opcode table as the executor.

import { OPCODES, type OperandKind } from './opcodes';
import { SFR_NAMES, bitName } from './sfr';

export interface DisasmLine {
  addr: number;
  text: string;
  bytes: number[];
  length: number;
  /** Resolved branch target, if the instruction has one. */
  target?: number;
}

export function hex8(v: number): string {
  const s = (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
  return (/^[A-F]/.test(s) ? '0' : '') + s + 'h';
}

export function hex16(v: number): string {
  const s = (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return (/^[A-F]/.test(s) ? '0' : '') + s + 'h';
}

function directName(v: number): string {
  return v >= 0x80 ? (SFR_NAMES[v] ?? hex8(v)) : hex8(v);
}

export function disassemble(code: ArrayLike<number>, addr: number): DisasmLine {
  const at = addr & 0xffff;
  const byte = (i: number): number => (code[(at + i) & 0xffff] ?? 0) & 0xff;
  const op = byte(0);
  const info = OPCODES[op];
  if (!info) {
    return { addr: at, text: `DB ${hex8(op)}`, bytes: [op], length: 1 };
  }

  const bytes: number[] = [];
  for (let i = 0; i < info.bytes; i++) bytes.push(byte(i));
  const next = (at + info.bytes) & 0xffff;
  const resolved: { target?: number } = {};

  const fmt = (kind: OperandKind, index: number): string => {
    const b = byte(1 + index);
    switch (kind) {
      case 'direct':
        return directName(b);
      case 'imm':
        return hex8(b);
      case 'imm16':
        return hex16((byte(1) << 8) | byte(2));
      case 'bit':
        return bitName(b);
      case 'rel': {
        resolved.target = (next + ((b << 24) >> 24)) & 0xffff;
        return hex16(resolved.target);
      }
      case 'addr16': {
        resolved.target = (byte(1) << 8) | byte(2);
        return hex16(resolved.target);
      }
      case 'addr11': {
        resolved.target = (next & 0xf800) | (((op >> 5) & 7) << 8) | byte(1);
        return hex16(resolved.target);
      }
    }
  };

  const operands = info.kinds.map((k, i) => fmt(k, i));
  const text = info.template.replace(/\$(\d)/g, (_m, d: string) => operands[Number(d)] ?? '?');
  const line: DisasmLine = { addr: at, text, bytes, length: info.bytes };
  if (resolved.target !== undefined) line.target = resolved.target;
  return line;
}
