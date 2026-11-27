// HD44780-compatible 16x2 character LCD, 8-bit mode, RW tied low. Pure model: no DOM.
//
// Simplifications (on purpose):
//  - The busy flag and command timing are NOT modelled: the LCD is always ready.
//  - Entry-mode "S" (display shift while writing) and cursor/display shift commands that shift
//    the DISPLAY window (S/C=1) are ignored: the visible window is always DDRAM 00h-0Fh / 40h-4Fh.
//    Cursor shift commands (S/C=0) move the address counter.
//  - 4-bit mode (function set DL=0) and one-line mode (N=0) are not emulated: a warning is
//    recorded and the LCD keeps behaving in 8-bit, 2-line mode.
//  - Before the first write to P3 the E line is assumed low, so a first "CLR E" is not a latch.
//  - The address counter wraps inside the 128-byte DDRAM (00h-7Fh) or 64-byte CGRAM.

/** Port number as reported by `cpu.onPortWrite`. */
type PortNo = 0 | 1 | 2 | 3;

export const LCD_COLS = 16;
export const LCD_ROWS = 2;
/** P3.6 = RS (0 command, 1 data). */
export const LCD_RS_MASK = 0x40;
/** P3.7 = E (data latched on the falling edge). */
export const LCD_E_MASK = 0x80;

export interface LcdCursor {
  /** 0-1 when the cursor is inside the visible window, else -1. */
  row: number;
  col: number;
  visible: boolean;
  blink: boolean;
}

export interface LcdView {
  /** Two lines of 16 characters. Custom characters 0-7 appear as \u0000-\u0007. */
  lines: [string, string];
  /** Raw character codes, 2 x 16. */
  codes: number[][];
  /** 8 custom characters x 8 rows, each row is 5 bits (bit 4 = leftmost pixel). */
  cgram: number[][];
  displayOn: boolean;
  cursor: LcdCursor;
  warnings: string[];
}

export interface Lcd {
  feed(port: PortNo, value: number, cycle: number): void;
  view(): LcdView;
  reset(): void;
}

export function createLcd(): Lcd {
  let ddram = new Uint8Array(128);
  let cgram = new Uint8Array(64);
  let addr = 0;
  let toCgram = false;
  let increment = true;
  let displayOn = false;
  let cursorOn = false;
  let blinkOn = false;
  let p0 = 0xff;
  let p3 = 0x00;
  let warnings: string[] = [];

  const warn = (text: string): void => {
    if (!warnings.includes(text)) warnings.push(text);
  };

  const clear = (): void => {
    ddram.fill(0x20);
    addr = 0;
    toCgram = false;
    increment = true;
  };

  const reset = (): void => {
    ddram = new Uint8Array(128).fill(0x20);
    cgram = new Uint8Array(64);
    addr = 0;
    toCgram = false;
    increment = true;
    displayOn = false;
    cursorOn = false;
    blinkOn = false;
    p0 = 0xff;
    p3 = 0x00;
    warnings = [];
  };
  reset();

  const move = (delta: number): void => {
    const size = toCgram ? 64 : 128;
    addr = (addr + delta + size) % size;
  };

  const command = (c: number): void => {
    if (c === 0x01) clear();
    else if (c === 0x02) {
      addr = 0;
      toCgram = false;
    } else if (c >= 0x04 && c <= 0x07) increment = (c & 2) !== 0;
    else if (c >= 0x08 && c <= 0x0f) {
      displayOn = (c & 4) !== 0;
      cursorOn = (c & 2) !== 0;
      blinkOn = (c & 1) !== 0;
    } else if (c >= 0x10 && c <= 0x1f) {
      // S/C = bit 3 (1 = display shift: ignored), R/L = bit 2.
      if ((c & 8) === 0) move((c & 4) !== 0 ? 1 : -1);
    } else if (c >= 0x20 && c <= 0x3f) {
      if ((c & 0x10) === 0) warn('4-bit mode (DL=0) is not emulated: staying in 8-bit mode');
      if ((c & 0x08) === 0) warn('1-line mode (N=0) is not emulated: staying in 2-line mode');
    } else if (c >= 0x40 && c <= 0x7f) {
      toCgram = true;
      addr = c & 0x3f;
    } else if (c >= 0x80) {
      toCgram = false;
      addr = c & 0x7f;
    }
  };

  const data = (d: number): void => {
    if (toCgram) cgram[addr] = d & 0x1f;
    else ddram[addr] = d;
    move(increment ? 1 : -1);
  };

  const feed = (port: PortNo, value: number, _cycle: number): void => {
    if (port === 0) {
      p0 = value & 0xff;
      return;
    }
    if (port !== 3) return;
    const wasHigh = (p3 & LCD_E_MASK) !== 0;
    p3 = value & 0xff;
    if (wasHigh && (p3 & LCD_E_MASK) === 0) {
      if ((p3 & LCD_RS_MASK) !== 0) data(p0);
      else command(p0);
    }
  };

  const view = (): LcdView => {
    const codes: number[][] = [];
    const lines: string[] = [];
    for (let row = 0; row < LCD_ROWS; row++) {
      const base = row === 0 ? 0x00 : 0x40;
      const r = Array.from(ddram.subarray(base, base + LCD_COLS));
      codes.push(r);
      lines.push(String.fromCharCode(...r));
    }
    const cg: number[][] = [];
    for (let ch = 0; ch < 8; ch++) cg.push(Array.from(cgram.subarray(ch * 8, ch * 8 + 8)));

    let row = -1;
    let col = -1;
    if (!toCgram) {
      if (addr < LCD_COLS) { row = 0; col = addr; }
      else if (addr >= 0x40 && addr < 0x40 + LCD_COLS) { row = 1; col = addr - 0x40; }
    }
    return {
      lines: [lines[0]!, lines[1]!],
      codes,
      cgram: cg,
      displayOn,
      cursor: { row, col, visible: cursorOn, blink: blinkOn },
      warnings: [...warnings],
    };
  };

  return { feed, view, reset };
}
