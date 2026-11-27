// UART, mode 1 with a fixed 960-cycle frame time (design.md "UART").

import { SCON_MASK, SFR } from './sfr';
import { warn, type CpuState } from './state';

export const FRAME_CYCLES = 960;

const SCON_IDX = SFR.SCON - 0x80;

/** Program wrote SBUF. Emits the byte and starts the frame timer. */
export function uartWrite(s: CpuState, value: number): void {
  const byte = value & 0xff;
  const scon = s.sfr[SCON_IDX]!;
  if ((scon & (SCON_MASK.SM0 | SCON_MASK.SM1)) !== SCON_MASK.SM1) {
    warn(s, 'SCON is not in mode 1: only UART mode 1 is modeled');
  }
  if (s.uart.txCountdown > 0) {
    warn(s, 'SBUF written while the previous frame was still being sent');
  }
  // The frame timer starts when the writing instruction has finished.
  s.uart.txCountdown = FRAME_CYCLES + s.instrCycles;
  for (const cb of s.txListeners) cb(byte);
}

/** Advance the transmit timer by one machine cycle. */
export function uartTick(s: CpuState): void {
  if (s.uart.txCountdown > 0) {
    s.uart.txCountdown--;
    if (s.uart.txCountdown === 0) s.sfr[SCON_IDX] = s.sfr[SCON_IDX]! | SCON_MASK.TI;
  }
}

/** Byte arrives on RXD. */
export function uartReceive(s: CpuState, value: number): void {
  const scon = s.sfr[SCON_IDX]!;
  if ((scon & SCON_MASK.REN) !== 0 && (scon & SCON_MASK.RI) === 0) {
    s.uart.rxBuf = value & 0xff;
    s.sfr[SCON_IDX] = scon | SCON_MASK.RI;
  } else {
    warn(s, 'serial byte dropped: REN=0 or RI still set');
  }
}
