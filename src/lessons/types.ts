// Lessons engine types. Pure TypeScript, no DOM.
import type { CpuSnapshot, StopReason } from '../core/index';
import type { AsmError } from '../asm/assembler';

export interface PinEvent {
  /** Machine cycle at (or just after) which the pin value is applied. */
  atCycle: number;
  port: 0 | 1 | 2 | 3;
  /** Pin levels, e.g. 0xFB = P3.2 pulled low. */
  value: number;
}

export interface RunPlan {
  /** Cycle budget (hard-capped by the runner). */
  maxCycles: number;
  /** Bytes (chars) fed to the UART receiver, one at a time, whenever the program is ready (REN=1, RI=0). */
  serialInput?: string;
  pinScript?: PinEvent[];
}

export interface PortWrite {
  port: 0 | 1 | 2 | 3;
  value: number;
  cycle: number;
}

export interface RunResult {
  assembled: { ok: boolean; errors: AsmError[] };
  stop: StopReason;
  cycles: number;
  serialOut: number[];
  serialText: string;
  portWrites: PortWrite[];
  finalSnapshot: CpuSnapshot;
}

export interface CheckResult {
  pass: boolean;
  message: string;
  details?: string[];
}

export interface Lesson {
  id: string;
  title: string;
  /** 1-3 spooky but clear sentences. */
  story: string;
  /** One sentence: what must happen. */
  goal: string;
  /** The 8051 idea this lesson teaches, in plain words. */
  concept: string;
  /** 2-4 hints, progressively more direct. */
  hints: string[];
  starter: string;
  solution: string;
  run: RunPlan;
  check(result: RunResult): CheckResult;
}
