// Pure emulator core: NO DOM, window, timers or fetch here.

import { disassemble, type DisasmLine } from './disasm';
import { execute } from './exec';
import { parseHex } from './hex';
import { checkInterrupts, interruptsEnabled } from './interrupts';
import { getA, getDptr, getPsw, getSp, readCode } from './memory';
import { OPCODES } from './opcodes';
import { PSW_MASK, SFR, TCON_MASK } from './sfr';
import { createState, resetState } from './state';
import { tickPeripherals } from './timers';
import { uartReceive } from './uart';

export type Variant = '8051' | '8052';

export type StopReason =
  | 'Budget'          // run() used its cycle budget
  | 'Breakpoint'      // next PC is a breakpoint
  | 'IllegalOpcode'   // fetched A5h
  | 'SelfLoop';       // SJMP to itself (e.g. `SJMP $`)

export interface CpuOptions {
  variant?: Variant;
  /** Code memory size in bytes (default 65536). */
  codeSize?: number;
}

export interface PswFlags {
  cy: boolean; ac: boolean; f0: boolean; rs1: boolean; rs0: boolean; ov: boolean; p: boolean;
}

export interface CpuSnapshot {
  pc: number;
  a: number;
  b: number;
  psw: number;
  flags: PswFlags;
  sp: number;
  dptr: number;
  /** Active bank index 0-3 (PSW.RS1:RS0). */
  bank: number;
  /** R0-R7 of all four banks: banks[bank][n]. */
  banks: number[][];
  /** Internal RAM 00h-7Fh (or 00h-FFh on 8052). */
  iram: number[];
  /** SFR space 80h-FFh, index = addr - 0x80. */
  sfr: number[];
  timers: { t0: TimerView; t1: TimerView };
  uart: { scon: number; txBusyCycles: number; rxBuf: number };
  cycles: number;
  /** Disassembly of the instruction at pc. */
  next: { text: string; bytes: number[] } | null;
  halted: StopReason | null;
  warnings: string[];
}

export interface TimerView {
  mode: 0 | 1 | 2 | 3;
  th: number;
  tl: number;
  running: boolean;
  overflowFlag: boolean;
}

export interface StepResult {
  cycles: number;
  stop?: StopReason;
}

export interface RunResult {
  cycles: number;
  stop: StopReason;
}

export interface Cpu {
  /** Clear internal RAM and XRAM, then reset. */
  powerOn(): void;
  /** Reset registers and the cycle counter. Code and RAM are kept. */
  reset(): void;
  /** Throws HexError on a bad file; code memory is untouched on failure. */
  loadHex(text: string): { min: number; max: number };
  loadBinary(bytes: Uint8Array, origin?: number): void;
  step(): StepResult;
  run(maxCycles: number, breakpoints?: ReadonlySet<number>): RunResult;
  snapshot(): CpuSnapshot;
  /** Disassemble the instruction at `addr` from the loaded code memory. */
  disassemble(addr: number): DisasmLine;
  setPortPins(port: 0 | 1 | 2 | 3, value: number): void;
  serialRx(byte: number): void;
  onSerialTx(cb: (byte: number) => void): () => void;
  /** Every write to a port latch P0-P3, with the machine cycle it happened at. Returns unsubscribe. */
  onPortWrite(cb: (port: 0 | 1 | 2 | 3, value: number, cycle: number) => void): () => void;
}

/** Reset values from the design (Requirement 1). */
export const RESET = {
  PC: 0x0000,
  SP: 0x07,
  PORTS: 0xff,
} as const;

export function createCpu(opts: CpuOptions = {}): Cpu {
  const variant = opts.variant ?? '8051';
  const codeSize = opts.codeSize ?? 0x10000;
  const s = createState(variant, codeSize);
  resetState(s);

  const timerView = (which: 0 | 1): TimerView => {
    const tmod = s.sfr[SFR.TMOD - 0x80]!;
    const tcon = s.sfr[SFR.TCON - 0x80]!;
    const mode = (which === 0 ? tmod & 3 : (tmod >> 4) & 3) as 0 | 1 | 2 | 3;
    return {
      mode,
      th: s.sfr[(which === 0 ? SFR.TH0 : SFR.TH1) - 0x80]!,
      tl: s.sfr[(which === 0 ? SFR.TL0 : SFR.TL1) - 0x80]!,
      running: (tcon & (which === 0 ? TCON_MASK.TR0 : TCON_MASK.TR1)) !== 0,
      overflowFlag: (tcon & (which === 0 ? TCON_MASK.TF0 : TCON_MASK.TF1)) !== 0,
    };
  };

  const step = (): StepResult => {
    if (s.halted !== null) return { cycles: 0, stop: s.halted };

    const op = readCode(s, s.pc);
    const info = OPCODES[op];
    if (info === undefined) {
      s.halted = 'IllegalOpcode';
      return { cycles: 0, stop: 'IllegalOpcode' };
    }

    const b1 = readCode(s, s.pc + 1);
    const b2 = readCode(s, s.pc + 2);
    const pcNext = (s.pc + info.bytes) & 0xffff;
    const selfLoop = op === 0x80 && b1 === 0xfe;

    s.pc = pcNext;
    s.instrCycles = info.cycles;
    execute(s, op, b1, b2, pcNext);
    s.cycles += info.cycles;
    tickPeripherals(s, info.cycles);

    const cycles = info.cycles + checkInterrupts(s);
    if (selfLoop && !interruptsEnabled(s)) return { cycles, stop: 'SelfLoop' };
    return { cycles };
  };

  const run = (maxCycles: number, breakpoints?: ReadonlySet<number>): RunResult => {
    let used = 0;
    let first = true;
    for (;;) {
      if (used >= maxCycles) return { cycles: used, stop: 'Budget' };
      if (!first && breakpoints?.has(s.pc)) return { cycles: used, stop: 'Breakpoint' };
      first = false;
      const r = step();
      used += r.cycles;
      if (r.stop !== undefined) return { cycles: used, stop: r.stop };
    }
  };

  const snapshot = (): CpuSnapshot => {
    const psw = getPsw(s);
    const bank = (psw >> 3) & 3;
    const sfr = Array.from(s.sfr);
    sfr[SFR.PSW - 0x80] = psw;
    sfr[SFR.SBUF - 0x80] = s.uart.rxBuf;
    const line = disassemble(s.code, s.pc);
    return {
      pc: s.pc,
      a: getA(s),
      b: s.sfr[SFR.B - 0x80]!,
      psw,
      flags: {
        cy: (psw & PSW_MASK.CY) !== 0,
        ac: (psw & PSW_MASK.AC) !== 0,
        f0: (psw & PSW_MASK.F0) !== 0,
        rs1: (psw & PSW_MASK.RS1) !== 0,
        rs0: (psw & PSW_MASK.RS0) !== 0,
        ov: (psw & PSW_MASK.OV) !== 0,
        p: (psw & PSW_MASK.P) !== 0,
      },
      sp: getSp(s),
      dptr: getDptr(s),
      bank,
      banks: [0, 1, 2, 3].map((b) => Array.from(s.iram.subarray(b * 8, b * 8 + 8))),
      iram: Array.from(s.iram.subarray(0, variant === '8052' ? 256 : 128)),
      sfr,
      timers: { t0: timerView(0), t1: timerView(1) },
      uart: { scon: s.sfr[SFR.SCON - 0x80]!, txBusyCycles: s.uart.txCountdown, rxBuf: s.uart.rxBuf },
      cycles: s.cycles,
      next: { text: line.text, bytes: line.bytes },
      halted: s.halted,
      warnings: [...s.warnings],
    };
  };

  const powerOn = (): void => {
    s.iram.fill(0);
    s.xram.fill(0);
    resetState(s);
  };

  const cpu: Cpu = {
    powerOn,
    reset: () => resetState(s),
    loadHex(text: string) {
      const parsed = parseHex(text, s.code.length);
      for (const chunk of parsed.chunks) s.code.set(chunk.bytes, chunk.address);
      return { min: parsed.min, max: parsed.max };
    },
    loadBinary(bytes: Uint8Array, origin = 0) {
      if (origin < 0 || origin + bytes.length > s.code.length) {
        throw new RangeError('binary does not fit in code memory');
      }
      s.code.set(bytes, origin);
    },
    step,
    run,
    snapshot,
    disassemble: (addr) => disassemble(s.code, addr),
    setPortPins(port, value) {
      s.portPins[port] = value & 0xff;
    },
    serialRx(byte) {
      uartReceive(s, byte);
    },
    onSerialTx(cb) {
      s.txListeners.add(cb);
      return () => {
        s.txListeners.delete(cb);
      };
    },
    onPortWrite(cb) {
      s.portListeners.add(cb);
      return () => {
        s.portListeners.delete(cb);
      };
    },
  };
  return cpu;
}
