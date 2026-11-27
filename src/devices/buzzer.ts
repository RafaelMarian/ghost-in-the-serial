// Piezo buzzer on P3.5: the program toggles the pin to make a square wave. Pure model.

type PortNo = 0 | 1 | 2 | 3;

export const BUZZER_MASK = 0x20;
export const DEFAULT_CRYSTAL_HZ = 11_059_200;
/** Silence if the last toggle is older than this many cycles. */
const MAX_AGE_CYCLES = 20_000;
/** Number of recent toggles used for the average. */
const KEEP = 8;

export interface BuzzerState {
  on: boolean;
  hz: number;
}

export interface Buzzer {
  feed(port: PortNo, value: number, cycle: number): void;
  state(nowCycle: number, crystalHz?: number): BuzzerState;
  reset(): void;
}

export function createBuzzer(): Buzzer {
  let level = true; // port latches reset to 1
  let toggles: number[] = [];

  return {
    feed(port, value, cycle) {
      if (port !== 3) return;
      const now = (value & BUZZER_MASK) !== 0;
      if (now === level) return;
      level = now;
      toggles.push(cycle);
      if (toggles.length > KEEP) toggles.shift();
    },
    state(nowCycle, crystalHz = DEFAULT_CRYSTAL_HZ) {
      if (toggles.length < 2) return { on: false, hz: 0 };
      const first = toggles[0]!;
      const last = toggles[toggles.length - 1]!;
      const half = (last - first) / (toggles.length - 1);
      if (half <= 0) return { on: false, hz: 0 };
      const hz = crystalHz / 12 / (2 * half);
      const age = nowCycle - last;
      const on = age <= Math.min(2 * half, MAX_AGE_CYCLES);
      return { on, hz: on ? hz : 0 };
    },
    reset() {
      level = true;
      toggles = [];
    },
  };
}
