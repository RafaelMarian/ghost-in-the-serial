// Internal mutable CPU state shared by the core modules. Not part of the public API.

import type { StopReason, Variant } from './cpu';
import { SFR } from './sfr';

export interface CpuState {
  code: Uint8Array;
  iram: Uint8Array;          // 256 bytes; 8051 uses 00-7Fh directly+indirectly, 8052 also 80-FFh (indirect)
  sfr: Uint8Array;           // 128 bytes, index = addr - 0x80
  xram: Uint8Array;          // 64 KiB
  pc: number;
  cycles: number;
  variant: Variant;
  portPins: [number, number, number, number];
  irq: { inService: number; blockNext: boolean };
  uart: { rxBuf: number; txCountdown: number };
  halted: StopReason | null;
  warnings: string[];
  warnSet: Set<string>;
  /** Cycles of the instruction being executed (used to start the UART frame timer after it). */
  instrCycles: number;
  /** Previous sampled levels for edge detection. */
  prev: { t0: boolean; t1: boolean; int0: boolean; int1: boolean };
  txListeners: Set<(byte: number) => void>;
  /** Called on every write to a port latch: (port, value, machine cycle at the end of the instruction). */
  portListeners: Set<(port: 0 | 1 | 2 | 3, value: number, cycle: number) => void>;
}

export const MAX_WARNINGS = 64;

export function createState(variant: Variant, codeSize: number): CpuState {
  return {
    code: new Uint8Array(codeSize),
    iram: new Uint8Array(256),
    sfr: new Uint8Array(128),
    xram: new Uint8Array(0x10000),
    pc: 0,
    cycles: 0,
    variant,
    portPins: [0xff, 0xff, 0xff, 0xff],
    irq: { inService: 0, blockNext: false },
    uart: { rxBuf: 0, txCountdown: 0 },
    halted: null,
    warnings: [],
    warnSet: new Set(),
    instrCycles: 0,
    prev: { t0: true, t1: true, int0: true, int1: true },
    txListeners: new Set(),
    portListeners: new Set(),
  };
}

/** Record a warning once (duplicates are dropped; the list is capped). */
export function warn(s: CpuState, msg: string): void {
  if (s.warnSet.has(msg) || s.warnings.length >= MAX_WARNINGS) return;
  s.warnSet.add(msg);
  s.warnings.push(msg);
}

/** Reset registers per Requirement 1. Code, iram and xram are untouched. */
export function resetState(s: CpuState): void {
  s.sfr.fill(0);
  s.sfr[SFR.SP - 0x80] = 0x07;
  s.sfr[SFR.P0 - 0x80] = 0xff;
  s.sfr[SFR.P1 - 0x80] = 0xff;
  s.sfr[SFR.P2 - 0x80] = 0xff;
  s.sfr[SFR.P3 - 0x80] = 0xff;
  s.pc = 0;
  s.cycles = 0;
  s.irq.inService = 0;
  s.irq.blockNext = false;
  s.uart.rxBuf = 0;
  s.uart.txCountdown = 0;
  s.halted = null;
  s.warnings.length = 0;
  s.warnSet.clear();
  s.instrCycles = 0;
  s.prev = { t0: true, t1: true, int0: true, int1: true };
}
