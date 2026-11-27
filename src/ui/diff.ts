// Pure snapshot diffing: drives the "ghost" highlights. No DOM.

import type { CpuSnapshot } from '../core/index';

export interface SnapshotDiff {
  /** Changed register names: PC, A, B, SP, DPTR, PSW, R0-R7 (active bank), CY/AC/F0/RS1/RS0/OV/P. */
  regs: Set<string>;
  /** Changed internal RAM addresses. */
  iram: Set<number>;
  /** Changed SFR addresses (80h-FFh). */
  sfr: Set<number>;
  /** Changed bits as `addr -> mask` (SFR addresses and internal RAM addresses). */
  bits: Map<number, number>;
}

const FLAGS = ['cy', 'ac', 'f0', 'rs1', 'rs0', 'ov', 'p'] as const;

export function diffSnapshots(prev: CpuSnapshot | null, curr: CpuSnapshot): SnapshotDiff {
  const diff: SnapshotDiff = { regs: new Set(), iram: new Set(), sfr: new Set(), bits: new Map() };
  if (prev === null) return diff;

  if (prev.pc !== curr.pc) diff.regs.add('PC');
  if (prev.a !== curr.a) diff.regs.add('A');
  if (prev.b !== curr.b) diff.regs.add('B');
  if (prev.sp !== curr.sp) diff.regs.add('SP');
  if (prev.dptr !== curr.dptr) diff.regs.add('DPTR');
  if (prev.psw !== curr.psw) diff.regs.add('PSW');
  for (const f of FLAGS) {
    if (prev.flags[f] !== curr.flags[f]) diff.regs.add(f.toUpperCase());
  }
  for (let n = 0; n < 8; n++) {
    if (prev.banks[prev.bank]?.[n] !== curr.banks[curr.bank]?.[n] || prev.bank !== curr.bank) {
      diff.regs.add(`R${n}`);
    }
  }

  const addBits = (addr: number, a: number, b: number): void => {
    const mask = (a ^ b) & 0xff;
    if (mask !== 0) diff.bits.set(addr, mask);
  };
  for (let i = 0; i < curr.iram.length; i++) {
    const before = prev.iram[i] ?? 0;
    const after = curr.iram[i] ?? 0;
    if (before !== after) {
      diff.iram.add(i);
      if (i >= 0x20 && i <= 0x2f) addBits(i, before, after);
    }
  }
  for (let i = 0; i < curr.sfr.length; i++) {
    const before = prev.sfr[i] ?? 0;
    const after = curr.sfr[i] ?? 0;
    if (before !== after) {
      diff.sfr.add(0x80 + i);
      addBits(0x80 + i, before, after);
    }
  }
  return diff;
}
