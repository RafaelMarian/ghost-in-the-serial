// Assembles and runs a lesson program in a fresh emulator. Never throws.
import { assemble, type AsmError } from '../asm/assembler';
import { createCpu, type StopReason } from '../core/index';
import type { CheckResult, Lesson, PinEvent, PortWrite, RunPlan, RunResult } from './types';

/** Hard cap on emulated cycles, so a runaway program finishes quickly. */
export const MAX_CYCLES_CAP = 1_000_000;
const MAX_PORT_WRITES = 20_000;
/** Slice length while serial input is still waiting to be delivered. */
const INPUT_SLICE = 100;

const SCON_REN = 0x10;
const SCON_RI = 0x01;

export function runLesson(source: string, plan: RunPlan): RunResult {
  const cpu = createCpu();
  const serialOut: number[] = [];
  const portWrites: PortWrite[] = [];
  let errors: AsmError[] = [];
  let ok = false;
  let stop: StopReason = 'Budget';
  let now = 0;

  try {
    const asm = assemble(source);
    errors = asm.errors;
    ok = asm.ok && asm.errors.length === 0;
    if (ok) {
      cpu.loadHex(asm.hex);
      cpu.onSerialTx((b) => {
        if (serialOut.length < 10_000) serialOut.push(b);
      });
      cpu.onPortWrite((port, value, cycle) => {
        if (portWrites.length < MAX_PORT_WRITES) portWrites.push({ port, value, cycle });
      });

      const cap = Math.max(0, Math.min(plan.maxCycles, MAX_CYCLES_CAP));
      const events: PinEvent[] = [...(plan.pinScript ?? [])].sort((a, b) => a.atCycle - b.atCycle);
      const input = plan.serialInput ?? '';
      let ei = 0;
      let ii = 0;

      while (now < cap) {
        while (ei < events.length && events[ei]!.atCycle <= now) {
          const ev = events[ei++]!;
          cpu.setPortPins(ev.port, ev.value);
        }
        if (ii < input.length) {
          const scon = cpu.snapshot().uart.scon;
          if ((scon & SCON_REN) !== 0 && (scon & SCON_RI) === 0) {
            cpu.serialRx(input.charCodeAt(ii++) & 0xff);
          }
        }
        let boundary = cap;
        if (ei < events.length) boundary = Math.min(boundary, events[ei]!.atCycle);
        if (ii < input.length) boundary = Math.min(boundary, now + INPUT_SLICE);
        const r = cpu.run(Math.max(1, boundary - now));
        now += r.cycles;
        // A parked program (SJMP $, illegal opcode) cannot react to anything any more.
        if (r.stop !== 'Budget') {
          stop = r.stop;
          break;
        }
      }
    }
  } catch (e) {
    ok = false;
    errors = [{ line: 0, message: e instanceof Error ? e.message : String(e) }];
  }

  return {
    assembled: { ok, errors },
    stop,
    cycles: now,
    serialOut,
    serialText: String.fromCharCode(...serialOut),
    portWrites,
    finalSnapshot: cpu.snapshot(),
  };
}

export function checkLesson(lesson: Lesson, source: string): CheckResult {
  let result: RunResult;
  try {
    result = runLesson(source, lesson.run);
  } catch (e) {
    return { pass: false, message: 'The spirits stumbled: ' + (e instanceof Error ? e.message : String(e)) };
  }
  if (!result.assembled.ok) {
    const first = result.assembled.errors[0] ?? { line: 0, message: 'unknown problem' };
    const where = first.line > 0 ? `line ${first.line}` : 'your spell';
    return {
      pass: false,
      message: `The spirits cannot read ${where}: ${first.message}. Fix it and press Check again.`,
      details: result.assembled.errors.map((e) => (e.line > 0 ? `line ${e.line}: ${e.message}` : e.message)),
    };
  }
  try {
    return lesson.check(result);
  } catch (e) {
    return { pass: false, message: 'The spirits stumbled while judging: ' + (e instanceof Error ? e.message : String(e)) };
  }
}
