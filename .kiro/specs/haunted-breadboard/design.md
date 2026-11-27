# Design Document: Haunted Breadboard

## Overview

The board is a pure model layer (`src/devices/`) driven by one core hook, plus a DOM panel that only reads the models. Nothing in the models polls the CPU: they react to port writes, and the UI asks them for a view when it redraws.

```mermaid
flowchart LR
  CPU["core Cpu (src/core)"] -- "onPortWrite(port, value, cycle)" --> BOARD["attachBoard (src/devices/board.ts)"]
  BOARD --> LCD["createLcd: feed()"]
  BOARD --> BUZ["createBuzzer: feed()"]
  SNAP["CpuSnapshot (P1, P2 latches)"] --> PANEL["BoardPanel.render (src/ui/panels/board.ts)"]
  LCD -- "view()" --> PANEL
  BUZ -- "state(cycles, crystalHz)" --> PANEL
  PANEL -- "sevenSegment(P2)" --> SEG["src/devices/sevenseg.ts"]
  PANEL -- "applyPins(3, value)" --> CPU
  PANEL --> AUDIO["Web Audio: square OscillatorNode + GainNode"]
```

Candles and the digit are stateless: they are drawn directly from the snapshot (`P1`/`P2` latch ANDed with the external pins), so they need no hook. The LCD and the buzzer need the hook, because they depend on the *sequence* of writes (E falling edges, toggle timing) that a snapshot cannot show.

## Core hook (`src/core`)

```ts
// src/core/cpu.ts (Cpu interface)
onPortWrite(cb: (port: 0 | 1 | 2 | 3, value: number, cycle: number) => void): () => void;
```

- `state.ts` holds `portListeners: Set<...>`.
- `memory.ts`, `writeDirect()`: after `setSfrRaw`, if `(addr & 0x0f) === 0 && addr <= SFR.P3 && portListeners.size > 0`, call each listener with `port = (addr - 0x80) >> 4`, the written value, and `cycle = s.cycles + s.instrCycles`. Bit writes (`writeBit`) go through `writeDirect`, so `CPL P1.0` and `SETB P3.7` are reported too.
- `s.cycles` is incremented *after* `execute()` in `step()`, so adding `instrCycles` gives the cycle at which the instruction completes. Test: `MOV P1,#55h` (2 cycles) reports cycle 2; the following `CPL P2.0` reports cycle 3.
- The reset values (FFh) are not reported; models assume the latches start at FFh (buzzer) or set their own initial state (LCD assumes P3.7 low before the first P3 write).

## Device models (`src/devices`)

```ts
// lcd.ts
export const LCD_COLS = 16, LCD_ROWS = 2, LCD_RS_MASK = 0x40, LCD_E_MASK = 0x80;
export interface LcdCursor { row: number; col: number; visible: boolean; blink: boolean }
export interface LcdView {
  lines: [string, string]; codes: number[][]; cgram: number[][];
  displayOn: boolean; cursor: LcdCursor; warnings: string[];
}
export interface Lcd { feed(port: 0|1|2|3, value: number, cycle: number): void; view(): LcdView; reset(): void }
export function createLcd(): Lcd;

// sevenseg.ts
export interface SevenSegment { segments: { a,b,c,d,e,f,g,dp: boolean }; glyph: string }
export function sevenSegment(value: number): SevenSegment;

// buzzer.ts
export const BUZZER_MASK = 0x20, DEFAULT_CRYSTAL_HZ = 11_059_200;
export interface BuzzerState { on: boolean; hz: number }
export interface Buzzer { feed(port, value, cycle): void; state(nowCycle: number, crystalHz?: number): BuzzerState; reset(): void }
export function createBuzzer(): Buzzer;

// board.ts
export interface Board { lcd: Lcd; buzzer: Buzzer; detach(): void }
export function attachBoard(cpu: Cpu): Board;   // subscribes lcd.feed + buzzer.feed to cpu.onPortWrite
```

`src/devices/index.ts` re-exports all of the above.

### LCD state machine

State: `ddram[128]`, `cgram[64]`, `addr`, `toCgram`, `increment`, `displayOn`, `cursorOn`, `blinkOn`, last `p0`, last `p3`, `warnings`.

- `feed(0, v)` stores `p0`. `feed(3, v)` compares the old and new E bit; on a 1 to 0 change it calls `data(p0)` if RS (bit 6) is set, else `command(p0)`. Other ports are ignored.
- `command(c)` decodes by range: `01h` clear (spaces, address 0, increment on); `02h` home; `04h-07h` entry mode (bit 1 = increment); `08h-0Fh` display/cursor/blink bits; `10h-1Fh` with bit 3 clear moves the address counter by one (bit 2 = right); `20h-3Fh` function set, which only produces warnings; `40h-7Fh` CGRAM address; `80h-FFh` DDRAM address.
- `data(d)` writes DDRAM or `d & 0x1F` into CGRAM, then `move(+1 | -1)` with wrap-around.
- `view()` copies the two visible 16-cell windows (DDRAM 00h and 40h), the CGRAM split into 8 characters of 8 rows, and the cursor position if the address counter is inside the window and not in CGRAM mode.

### Buzzer estimate

State: `level` (starts high) and the last 8 toggle cycles. `feed` ignores everything but port 3; it records `cycle` when bit 5 changes. `state(now, hz)` computes `half = (last - first) / (n - 1)` and `freq = crystalHz / 12 / (2 * half)`; it is `on` while `now - last <= min(2 * half, 20000)`.

## UI panel (`src/ui/panels/board.ts`)

```ts
export class BoardPanel implements Panel {
  constructor(ports: PortsPanel, applyPins: (port: 0|1|2|3, value: number) => void,
              getCrystalHz: () => number, isRunning: () => boolean);
  attach(cpu: Cpu): void;           // detach old board, attachBoard(cpu), force LCD redraw
  mount(root: HTMLElement): void;   // builds candles, SVG 7-segment, LCD grid, buttons, buzzer + sound toggle
  render(curr: CpuSnapshot): void;
}
```

- `src/main.ts` constructs it with `ports`, `ctl().applyPins`, the crystal selector value and `ui.isRunning`, registers it in the panel list under `area-board`, and calls `ui.onCpu((cpu) => boardPanel.attach(cpu))` so each loaded program gets a fresh board.
- The seven segments are SVG `rect`s plus a `circle` for the dot, toggled with the class `on`. The LCD is a 2x16 grid of `span.lcd-cell`; custom characters are drawn as 5x8 dot grids from `view.cgram`.
- Buttons call `ports.pins[3] = pressed ? pins & ~mask : pins | mask` and then `applyPins(3, ...)`, so the Ports panel, the chip pins and the board agree.
- Audio: `ensureAudio()` creates `AudioContext`, a `square` oscillator and a gain of 0 only after the user checks "sound". `updateAudio(hz)` uses `setTargetAtTime` for the frequency (10 ms) and gain (20 ms, 0.04 or 0) to avoid clicks. `silence()` fades the gain to 0.

## Data formats

- Port write event: `(port: 0|1|2|3, value: 0..255, cycle: number)`.
- LCD codes: `number[2][16]`, CGRAM rows: `number[8][8]` with 5 usable bits (bit 4 is the leftmost pixel).
- Segment byte: `0b dp g f e d c b a`; the digit table is in `sevenseg.ts` (for example `3Fh` is `0`, `06h` is `1`, `40h` is `-`).

## Error handling

- The models never throw: unknown LCD commands are ignored; unsupported modes add a de-duplicated warning to `view().warnings`. The panel does not print these warnings yet (see tasks).
- No `AudioContext` constructor: the checkbox is unchecked and disabled. Audio code never runs before a user gesture.
- Pins: pointer capture is released on `pointerup` and `pointercancel`; keyboard `keyup` releases the button.

## Examples

| Example | Uses | Verified by |
|---|---|---|
| `lcd_hello` | P0, P3.6, P3.7 (init, CGRAM glyph, two lines) | exact LCD view after 200,000 cycles |
| `seven_seg` | P2 with a digit table | glyph sequence `9876543210-9876` from `onPortWrite` |
| `buzzer_tune` | P3.5 plus P1 candles | at least 3 distinct rounded pitches while stepping 400 slices of 5000 cycles |
| `pumpkin` | P1, P2, P3.2, P3.3 | press, hold, release and reset sequence on the digit |

Each `.asm` starts with the wiring comment; each `.c` states that it is for reading. Entries with stories are in `examples/index.json`. They have no `.hex`; `src/ui/examples.ts` assembles them in the browser.

## Testing strategy

| File | Covers |
|---|---|
| `tests/core/peripherals.test.ts` | the `onPortWrite` hook: values, cycles, non-port writes ignored |
| `tests/devices/devices.test.ts` | LCD (clear, line 2 at 40h, CGRAM, falling-edge latch, RS, display flags, decrement entry mode, 4-bit warning, reset), seven-segment table and bit mapping, buzzer frequency and silence, `attachBoard`/`detach`, and golden runs of the four examples |
| `tests/pbt/pbt.test.ts` | does not cover devices yet (open task 10) |
| Browser | manual smoke test (open task 9); the DOM panel has no automated test because tests run in the Node environment |
