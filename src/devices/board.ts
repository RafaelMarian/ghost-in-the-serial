// The HAUNTED BREADBOARD: virtual parts wired to the 8051 ports. Pure model: no DOM.
//
// Fixed board wiring
//   P1.0-P1.7  8 candle LEDs, lit when the pin is 1.
//   P2         7-segment display (common cathode): bit0=a bit1=b bit2=c bit3=d bit4=e bit5=f
//              bit6=g bit7=dp; a segment is lit when its bit is 1.
//   P0         data bus D0-D7 of a 16x2 HD44780-style LCD (8-bit mode, RW tied low).
//   P3.6       LCD RS (0 = command, 1 = data).
//   P3.7       LCD E: the LCD latches P0 on the FALLING edge of E (1 -> 0).
//   P3.2       button A, P3.3 = button B (pressed = pin reads 0; the UI uses cpu.setPortPins).
//   P3.5       piezo buzzer (toggle the pin to make a square wave).

import type { Cpu } from '../core/index';
import { createBuzzer, type Buzzer } from './buzzer';
import { createLcd, type Lcd } from './lcd';

export interface Board {
  lcd: Lcd;
  buzzer: Buzzer;
  /** Stop listening to the CPU. */
  detach(): void;
}

export function attachBoard(cpu: Cpu): Board {
  const lcd = createLcd();
  const buzzer = createBuzzer();
  const off = cpu.onPortWrite((port, value, cycle) => {
    lcd.feed(port, value, cycle);
    buzzer.feed(port, value, cycle);
  });
  return { lcd, buzzer, detach: off };
}
