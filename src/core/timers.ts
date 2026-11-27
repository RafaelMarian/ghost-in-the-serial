// Timers 0 and 1 (modes 0-3), external-interrupt pin sampling, and the per-cycle peripheral tick.

import { SFR, TCON_MASK } from './sfr';
import type { CpuState } from './state';
import { uartTick } from './uart';

const TCON = SFR.TCON - 0x80;
const TMOD = SFR.TMOD - 0x80;
const TL0 = SFR.TL0 - 0x80;
const TL1 = SFR.TL1 - 0x80;
const TH0 = SFR.TH0 - 0x80;
const TH1 = SFR.TH1 - 0x80;

function setTcon(s: CpuState, mask: number): void {
  s.sfr[TCON] = s.sfr[TCON]! | mask;
}

function clearTcon(s: CpuState, mask: number): void {
  s.sfr[TCON] = s.sfr[TCON]! & ~mask & 0xff;
}

/** Count one tick in mode 0, 1 or 2. Returns true on overflow. */
function advance(s: CpuState, tl: number, th: number, mode: number): boolean {
  switch (mode) {
    case 0: {
      let v = ((s.sfr[th]! << 5) | (s.sfr[tl]! & 0x1f)) + 1;
      let ovf = false;
      if (v > 0x1fff) {
        v = 0;
        ovf = true;
      }
      s.sfr[th] = (v >> 5) & 0xff;
      s.sfr[tl] = (s.sfr[tl]! & 0xe0) | (v & 0x1f);
      return ovf;
    }
    case 1: {
      let v = ((s.sfr[th]! << 8) | s.sfr[tl]!) + 1;
      let ovf = false;
      if (v > 0xffff) {
        v = 0;
        ovf = true;
      }
      s.sfr[th] = (v >> 8) & 0xff;
      s.sfr[tl] = v & 0xff;
      return ovf;
    }
    case 2: {
      const v = s.sfr[tl]! + 1;
      if (v > 0xff) {
        s.sfr[tl] = s.sfr[th]!;
        return true;
      }
      s.sfr[tl] = v;
      return false;
    }
    default:
      return false;
  }
}

interface Pins {
  int0: boolean;
  int1: boolean;
}

function timerCycle(s: CpuState, pins: Pins, fall0: boolean, fall1: boolean): void {
  const tmod = s.sfr[TMOD]!;
  const tcon = s.sfr[TCON]!;
  const mode0 = tmod & 3;
  const mode1 = (tmod >> 4) & 3;

  // Timer 0 (or TL0 in mode 3)
  const run0 = (tcon & TCON_MASK.TR0) !== 0 && ((tmod & 0x08) === 0 || pins.int0);
  const inc0 = run0 && ((tmod & 0x04) === 0 || fall0);
  if (inc0) {
    if (mode0 === 3) {
      const v = s.sfr[TL0]! + 1;
      s.sfr[TL0] = v & 0xff;
      if (v > 0xff) setTcon(s, TCON_MASK.TF0);
    } else if (advance(s, TL0, TH0, mode0)) {
      setTcon(s, TCON_MASK.TF0);
    }
  }
  // TH0 in mode 3: 8-bit timer driven by machine cycles, controlled by TR1, sets TF1.
  if (mode0 === 3 && (tcon & TCON_MASK.TR1) !== 0) {
    const v = s.sfr[TH0]! + 1;
    s.sfr[TH0] = v & 0xff;
    if (v > 0xff) setTcon(s, TCON_MASK.TF1);
  }

  // Timer 1: holds in mode 3. While Timer 0 is in mode 3, TR1 belongs to TH0, so
  // Timer 1 runs freely and cannot set TF1 (it still can drive the UART baud rate).
  if (mode1 !== 3) {
    const t0Owns = mode0 === 3;
    const run1 = t0Owns || ((tcon & TCON_MASK.TR1) !== 0 && ((tmod & 0x80) === 0 || pins.int1));
    const inc1 = run1 && ((tmod & 0x40) === 0 || fall1);
    if (inc1 && advance(s, TL1, TH1, mode1) && !t0Owns) setTcon(s, TCON_MASK.TF1);
  }
}

/** Sample INT0/INT1 into IE0/IE1 according to IT0/IT1. */
function sampleExternal(s: CpuState, int0: boolean, int1: boolean): void {
  const tcon = s.sfr[TCON]!;
  if ((tcon & TCON_MASK.IT0) !== 0) {
    if (s.prev.int0 && !int0) setTcon(s, TCON_MASK.IE0);
  } else if (!int0) setTcon(s, TCON_MASK.IE0);
  else clearTcon(s, TCON_MASK.IE0);

  if ((tcon & TCON_MASK.IT1) !== 0) {
    if (s.prev.int1 && !int1) setTcon(s, TCON_MASK.IE1);
  } else if (!int1) setTcon(s, TCON_MASK.IE1);
  else clearTcon(s, TCON_MASK.IE1);
}

/** Advance all peripherals by `cycles` machine cycles. */
export function tickPeripherals(s: CpuState, cycles: number): void {
  const p3 = s.sfr[SFR.P3 - 0x80]! & s.portPins[3];
  const int0 = (p3 & 0x04) !== 0;
  const int1 = (p3 & 0x08) !== 0;
  const t0 = (p3 & 0x10) !== 0;
  const t1 = (p3 & 0x20) !== 0;

  sampleExternal(s, int0, int1);
  const pins: Pins = { int0, int1 };
  for (let c = 0; c < cycles; c++) {
    const first = c === 0;
    timerCycle(s, pins, first && s.prev.t0 && !t0, first && s.prev.t1 && !t1);
    uartTick(s);
  }
  s.prev.t0 = t0;
  s.prev.t1 = t1;
  s.prev.int0 = int0;
  s.prev.int1 = int1;
}
