// Pure text helpers for the status line and speed settings. No DOM.

import type { CpuSnapshot, StopReason } from '../core/index';
import { hex2, hex4 } from './dom';

export interface Speed {
  id: string;
  label: string;
  /** Machine cycles to execute per second of wall time at the given crystal frequency. */
  cyclesPerSecond(crystalHz: number): number;
}

export const SPEEDS: readonly Speed[] = [
  { id: 'crawl', label: 'Crawl (4 cycles/s)', cyclesPerSecond: () => 4 },
  { id: 'slow', label: 'Slow (200 cycles/s)', cyclesPerSecond: () => 200 },
  { id: 'real', label: 'Real time', cyclesPerSecond: (hz) => hz / 12 },
  { id: 'fast', label: 'Fast (x10)', cyclesPerSecond: (hz) => (hz / 12) * 10 },
  { id: 'frenzy', label: 'Frenzy (x100)', cyclesPerSecond: (hz) => (hz / 12) * 100 },
];

/** Estimated wall time of `cycles` machine cycles at `crystalHz` (12 clocks per cycle). */
export function formatElapsed(cycles: number, crystalHz: number): string {
  const seconds = (cycles * 12) / crystalHz;
  if (seconds < 0.001) return `${(seconds * 1e6).toFixed(1)} µs`;
  if (seconds < 1) return `${(seconds * 1e3).toFixed(2)} ms`;
  return `${seconds.toFixed(2)} s`;
}

export type StatusKind = 'info' | 'rest' | 'curse';

/** Spooky status text for a stop reason. The real term stays in parentheses. */
export function describeStop(stop: StopReason, snap: CpuSnapshot): { text: string; kind: StatusKind } {
  const at = `${hex4(snap.pc)}h`;
  switch (stop) {
    case 'SelfLoop':
      return { text: `The spirit rests at ${at} (SJMP $)`, kind: 'rest' };
    case 'Breakpoint':
      return { text: `The spirit pauses at ${at} (breakpoint)`, kind: 'info' };
    case 'IllegalOpcode':
      return { text: `Cursed opcode ${hex2(snap.next?.bytes[0] ?? 0xa5)}h at ${at} (illegal opcode)`, kind: 'curse' };
    case 'Budget':
      return { text: `The spirit lingers at ${at}`, kind: 'info' };
  }
}
