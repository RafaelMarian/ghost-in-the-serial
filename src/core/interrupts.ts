// Interrupt arbitration and vectoring (design.md "Interrupts").

import { popByte, pushByte } from './memory';
import { IE_MASK, SCON_MASK, SFR, TCON_MASK, VECTOR } from './sfr';
import type { CpuState } from './state';
import { tickPeripherals } from './timers';

interface Source {
  vector: number;
  /** IE enable mask and IP priority mask (same bit positions, except ES/PS). */
  enable: number;
  pending: (s: CpuState) => boolean;
  /** Clear the request flag on vectoring. */
  ack: (s: CpuState) => void;
}

const TCON = SFR.TCON - 0x80;
const SCON = SFR.SCON - 0x80;

// Fixed order inside a priority level: IE0, TF0, IE1, TF1, serial.
const SOURCES: readonly Source[] = [
  {
    vector: VECTOR.EX0, enable: IE_MASK.EX0,
    pending: (s) => (s.sfr[TCON]! & TCON_MASK.IE0) !== 0,
    ack: (s) => { if ((s.sfr[TCON]! & TCON_MASK.IT0) !== 0) s.sfr[TCON] = s.sfr[TCON]! & ~TCON_MASK.IE0 & 0xff; },
  },
  {
    vector: VECTOR.TF0, enable: IE_MASK.ET0,
    pending: (s) => (s.sfr[TCON]! & TCON_MASK.TF0) !== 0,
    ack: (s) => { s.sfr[TCON] = s.sfr[TCON]! & ~TCON_MASK.TF0 & 0xff; },
  },
  {
    vector: VECTOR.EX1, enable: IE_MASK.EX1,
    pending: (s) => (s.sfr[TCON]! & TCON_MASK.IE1) !== 0,
    ack: (s) => { if ((s.sfr[TCON]! & TCON_MASK.IT1) !== 0) s.sfr[TCON] = s.sfr[TCON]! & ~TCON_MASK.IE1 & 0xff; },
  },
  {
    vector: VECTOR.TF1, enable: IE_MASK.ET1,
    pending: (s) => (s.sfr[TCON]! & TCON_MASK.TF1) !== 0,
    ack: (s) => { s.sfr[TCON] = s.sfr[TCON]! & ~TCON_MASK.TF1 & 0xff; },
  },
  {
    vector: VECTOR.SERIAL, enable: IE_MASK.ES,
    pending: (s) => (s.sfr[SCON]! & (SCON_MASK.RI | SCON_MASK.TI)) !== 0,
    ack: () => { /* RI/TI are cleared by software only */ },
  },
];

/** True if some interrupt source is enabled (EA and at least one enable bit). */
export function interruptsEnabled(s: CpuState): boolean {
  const ie = s.sfr[SFR.IE - 0x80]!;
  return (ie & IE_MASK.EA) !== 0 && (ie & 0x1f) !== 0;
}

/**
 * Called after each instruction. Vectors to an interrupt if one is eligible.
 * Returns the extra cycles consumed (2 when vectored, else 0).
 */
export function checkInterrupts(s: CpuState): number {
  if (s.irq.blockNext) {
    s.irq.blockNext = false;
    return 0;
  }
  const ie = s.sfr[SFR.IE - 0x80]!;
  if ((ie & IE_MASK.EA) === 0) return 0;
  const ip = s.sfr[SFR.IP - 0x80]!;
  if ((s.irq.inService & 2) !== 0) return 0; // high-priority handler cannot be preempted

  for (const level of [1, 0]) {
    if (level === 0 && (s.irq.inService & 1) !== 0) break; // low request must wait for RETI
    for (const src of SOURCES) {
      if ((ie & src.enable) === 0) continue;
      const isHigh = (ip & src.enable) !== 0;
      if (isHigh !== (level === 1)) continue;
      if (!src.pending(s)) continue;
      pushByte(s, s.pc & 0xff);
      pushByte(s, (s.pc >> 8) & 0xff);
      s.irq.inService |= level === 1 ? 2 : 1;
      s.pc = src.vector;
      src.ack(s);
      s.cycles += 2;
      tickPeripherals(s, 2);
      return 2;
    }
  }
  return 0;
}

/** RETI: pop PC and clear the highest in-service level. */
export function returnFromInterrupt(s: CpuState): void {
  const hi = popByte(s);
  const lo = popByte(s);
  s.pc = ((hi << 8) | lo) & 0xffff;
  if ((s.irq.inService & 2) !== 0) s.irq.inService &= ~2;
  else s.irq.inService &= ~1;
  s.irq.blockNext = true;
}
