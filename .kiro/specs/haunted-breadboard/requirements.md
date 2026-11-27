# Requirements Document: Haunted Breadboard

## Introduction

The haunted breadboard is a set of virtual parts wired to the 8051 pins, so that a program can light candles, show a digit, write on an LCD, read two buttons and play a tune. It has three layers:
- a small hook in the emulator core, `cpu.onPortWrite`, that reports every write to a port latch (`src/core/cpu.ts`, `memory.ts`, `state.ts`);
- pure device models in `src/devices/` (`lcd.ts`, `sevenseg.ts`, `buzzer.ts`, `board.ts`) with no DOM;
- the DOM panel `src/ui/panels/board.ts`, which draws the parts and plays the buzzer through Web Audio.

Four examples use the board: `lcd_hello`, `seven_seg`, `buzzer_tune` and `pumpkin`.

Fixed wiring (also written in the header of `src/devices/board.ts` and of every example):

| Pins | Part |
|---|---|
| P1.0-P1.7 | 8 candle LEDs, lit when the pin is 1 |
| P2.0-P2.7 | 7-segment display, common cathode: bit0=a, bit1=b, bit2=c, bit3=d, bit4=e, bit5=f, bit6=g, bit7=dp; a segment is lit when its bit is 1 |
| P0 | data bus D0-D7 of a 16x2 HD44780-style LCD (8-bit mode, RW tied low) |
| P3.6 | LCD RS (0 = command, 1 = data) |
| P3.7 | LCD E (data is latched on the falling edge, 1 to 0) |
| P3.2 | button A (pressed = pin reads 0) |
| P3.3 | button B (pressed = pin reads 0) |
| P3.5 | piezo buzzer (toggle the pin to make a square wave) |

Glossary:
- **Latch:** the value the program last wrote to a port register (P0-P3). The level on the pin is the latch ANDed with the external level.
- **Half period:** the number of machine cycles between two toggles of the buzzer pin.

## Requirements

### Requirement 1: Port write hook in the core

**User Story:** As a device model, I want to be told about every port write with its cycle number, so that I can follow the pins without polling.

#### Acceptance Criteria
1. WHEN an instruction writes to P0, P1, P2 or P3 by any path that ends in `writeDirect` (MOV, ANL, ORL, XRL, INC, DEC, DJNZ, POP, bit instructions such as CPL P1.0, and so on), THE SYSTEM SHALL call every `onPortWrite` listener with `(port, value, cycle)`. `cycle` is the machine-cycle count at the end of that instruction.
2. WHEN an instruction writes to anything that is not a port latch (RAM, other SFRs, SBUF), THE SYSTEM SHALL NOT call the listeners.
3. WHEN `onPortWrite` is called, THE SYSTEM SHALL return a function that removes the listener.
4. WHEN no listener is registered, THE SYSTEM SHALL do no extra work on port writes (the check is `portListeners.size > 0`).
5. THE hook SHALL NOT change the emulated state and SHALL NOT be reported for the reset values of the ports (`reset()` and `powerOn()` do not notify).
6. Covered by `tests/core/peripherals.test.ts`, "onPortWrite reports every port latch write with its cycle".

### Requirement 2: Attaching and detaching the board

**User Story:** As the UI, I want to wire the devices to a CPU in one call and unwire them again, so that loading a new program does not leave stale listeners.

#### Acceptance Criteria
1. WHEN `attachBoard(cpu)` is called, THE SYSTEM SHALL create one LCD and one buzzer model, subscribe them to `cpu.onPortWrite`, and return `{ lcd, buzzer, detach }`.
2. WHEN `detach()` is called, THE SYSTEM SHALL stop updating the models. (`tests/devices/devices.test.ts`, "detach stops updates")
3. WHEN a new program is loaded into a new CPU, THE SYSTEM SHALL detach the old board and attach a new one (`BoardPanel.attach`, called from `ui.onCpu` in `src/main.ts`).

### Requirement 3: Candles on P1 and the seven-segment digit on P2

**User Story:** As a learner, I want to see port bits as real lights, so that "writing a 1 to a pin" becomes visible.

#### Acceptance Criteria
1. WHEN the snapshot is rendered, THE SYSTEM SHALL light candle `n` if bit `n` of `(P1 latch AND P1 external pins)` is 1, and show each candle with its pin name as a tooltip.
2. WHEN the snapshot is rendered, THE SYSTEM SHALL light each segment of the 7-segment display from the corresponding bit of `(P2 latch AND P2 external pins)`.
3. THE SYSTEM SHALL name the digit shown: `sevenSegment(value)` returns `glyph` `0`-`9`, `A`-`F`, `-` (only segment g), ` ` (blank) or `?`, ignoring the decimal point bit when it chooses the glyph.
4. WHEN the pattern is not a known glyph, THE SYSTEM SHALL show "no digit" in the label and still light the segments.
5. THE label SHALL show the raw P2 value in hex, for example `P2 = 3Fh · "0"`.

### Requirement 4: HD44780 LCD (16x2, 8-bit)

**User Story:** As a learner, I want to talk to an LCD the way real firmware does, so that I learn the command and data protocol.

#### Acceptance Criteria
1. WHEN the program writes P3 and bit 7 (E) goes from 1 to 0, THE SYSTEM SHALL latch the last value written to P0 as a command if P3.6 (RS) is 0, or as a data byte if P3.6 is 1. Rising edges and writes that keep E unchanged SHALL NOT latch anything.
2. Before the first write to P3, THE SYSTEM SHALL assume E is low, so that a first `CLR E` is not a latch.
3. THE SYSTEM SHALL implement these commands: clear display (01h), return home (02h), entry mode (04h-07h, increment or decrement), display on/off with cursor and blink (08h-0Fh), cursor move left or right (10h-17h, S/C = 0), function set (20h-3Fh, only checked for warnings), set CGRAM address (40h-7Fh) and set DDRAM address (80h-FFh).
4. WHEN data is written, THE SYSTEM SHALL store the byte in DDRAM at the address counter, or the low 5 bits in CGRAM when the last address command was a CGRAM address, and then move the address counter by +1 or -1 according to the entry mode.
5. THE SYSTEM SHALL show DDRAM 00h-0Fh as line 1 and 40h-4Fh as line 2. WHEN the display is cleared, it SHALL be filled with spaces (20h).
6. THE SYSTEM SHALL keep 8 custom characters of 8 rows (CGRAM 00h-3Fh) and show character codes 0-7 using them.
7. THE view SHALL include the raw character codes, the CGRAM, `displayOn`, the cursor position (row and column, or -1 if outside the window) with `visible` and `blink`, and a list of warnings.
8. THE address counter SHALL wrap inside the 128-byte DDRAM or the 64-byte CGRAM.
9. WHEN `reset()` is called on the LCD model, THE SYSTEM SHALL return it to the power-on state (display off, spaces, empty CGRAM, no warnings).

### Requirement 5: LCD simplifications are visible, not silent

**User Story:** As a learner, I want to be told when my program uses an LCD feature the emulator does not model, so that I do not blame my code.

#### Acceptance Criteria
1. WHEN a function-set command selects 4-bit mode (DL=0), THE SYSTEM SHALL record the warning "4-bit mode (DL=0) is not emulated: staying in 8-bit mode" once and continue in 8-bit mode.
2. WHEN a function-set command selects one-line mode (N=0), THE SYSTEM SHALL record the warning "1-line mode (N=0) is not emulated: staying in 2-line mode" once.
3. THE SYSTEM SHALL NOT model the busy flag or command execution time (the LCD is always ready), entry-mode display shift, or display-shift commands (S/C = 1). These are documented in the header of `src/devices/lcd.ts`.
4. THE panel SHALL expose the LCD state to assistive technology: the screen has `role="img"` and an `aria-label` of the form `LCD shows: <line 1> / <line 2>`, or `LCD is off`.

### Requirement 6: Buttons A and B

**User Story:** As a learner, I want to press real buttons and see the program react, so that I understand digital inputs.

#### Acceptance Criteria
1. WHEN the user presses and holds button A (pointer or Space/Enter), THE SYSTEM SHALL drive pin P3.2 low through `cpu.setPortPins(3, ...)`, and WHEN the user releases it, drive the pin high again. Button B does the same for P3.3.
2. THE buttons SHALL share the external pin state of the Ports panel (`PortsPanel.pins[3]`), so that the P3 LEDs and the chip pins show the press, and a click on a P3 LED or chip pin and a button press do not overwrite each other.
3. THE buttons SHALL be real `<button>` elements with `aria-label`, `aria-pressed` and a keyboard handler, and SHALL handle `pointercancel` so that a button cannot stay stuck down.

### Requirement 7: Buzzer frequency estimate

**User Story:** As a learner, I want the buzzer to tell me what note my loop produces, so that I can tune delays.

#### Acceptance Criteria
1. WHEN P3 is written and bit 5 changes, THE SYSTEM SHALL record the cycle of the toggle and keep the last 8 toggles. Writes to other ports or to other bits of P3 SHALL be ignored.
2. WHEN fewer than two toggles are known, THE SYSTEM SHALL report `{ on: false, hz: 0 }`.
3. THE SYSTEM SHALL estimate the half period as `(last - first) / (count - 1)` over the kept toggles, and the frequency as `crystalHz / 12 / (2 * half)`. The default crystal is 11,059,200 Hz.
4. WHEN the last toggle is older than `min(2 * half, 20000)` cycles, THE SYSTEM SHALL report the buzzer as silent (`on: false, hz: 0`).
5. WHEN `reset()` is called, THE SYSTEM SHALL forget all toggles and assume the pin is high.
6. A toggle spacing of 461 cycles at 11.0592 MHz SHALL be reported as 1000 Hz within 10 Hz. (`tests/devices/devices.test.ts`, "Buzzer")

### Requirement 8: Sound through Web Audio, muted by default

**User Story:** As a user, I do not want a page to make noise unless I ask for it.

#### Acceptance Criteria
1. WHEN the page loads, THE SYSTEM SHALL NOT create an `AudioContext` and the "sound" checkbox SHALL be unchecked.
2. WHEN the user checks "sound", THE SYSTEM SHALL create (or resume) an `AudioContext` with one square-wave oscillator and a gain node that starts at 0. WHEN the user unchecks it, THE SYSTEM SHALL fade the gain to 0.
3. WHEN the buzzer is on, the program is running (`isRunning()`), and the estimated frequency is between 40 Hz and 8000 Hz, THE SYSTEM SHALL set the oscillator frequency to it and the gain to 0.04. OTHERWISE the gain SHALL go to 0.
4. WHEN the browser has no Web Audio, THE SYSTEM SHALL uncheck and disable the checkbox and keep working silently.
5. THE panel SHALL show the estimate as text, for example `buzzer P3.5: 1000 Hz` or `buzzer P3.5: silent`, so the feature works without audio.

### Requirement 9: Panel behaviour

**User Story:** As a user, I want the board to follow the program every time the screen refreshes, without slowing it down.

#### Acceptance Criteria
1. WHEN the controller renders a snapshot, THE SYSTEM SHALL update candles, digit, LCD, buzzer text and audio from it.
2. THE LCD SHALL be redrawn only when `JSON.stringify([codes, cgram, displayOn, cursor])` has changed since the last draw.
3. THE panel SHALL read `crystalHz` through a callback so that the estimate follows the "Crystal" selector.
4. THE panel SHALL be a section with a descriptive `aria-label` and a short hint text under its title.

### Requirement 10: Example programs on the board

**User Story:** As a judge, I want ready-made programs that use every part, so that I can see the board work in one click.

#### Acceptance Criteria
1. THE SYSTEM SHALL ship these examples, each with `.asm`, a matching `.c` "for reading", and an entry with a story in `examples/index.json`:
   - `lcd_hello`: "HAPPY KIROWEEN" on line 1 and `    <ghost> BOO! <ghost>    ` on line 2, with the ghost as custom character 0;
   - `seven_seg`: counts down 9 to 0 on the digit, then shows a dash, then repeats;
   - `buzzer_tune`: plays at least three distinct pitches on the buzzer while candles light up;
   - `pumpkin`: candles flicker; button A adds 1 to the digit (0-9 then back to 0, one count per press even when held); button B sets it to 0.
2. EACH example SHALL start with a header comment that states the board wiring it uses.
3. Golden tests SHALL run each of them in the emulator and assert the visible result: the LCD view for `lcd_hello`; the glyph sequence `9876543210-9876` for `seven_seg`; at least three buzzer pitches and non-zero P1 for `buzzer_tune`; digit values `0`, `1`, `3`, `4` (hold counts once), `0` (B) and more than five different P1 values for `pumpkin`. (`tests/devices/devices.test.ts`, "board + examples (golden runs)")

### Requirement 11: Purity

**User Story:** As the maintainer, I want the device models testable in Node, so that they never need a browser.

#### Acceptance Criteria
1. THE modules in `src/devices/` SHALL import only from `src/core/index.ts` (types) and from each other, and SHALL NOT use the DOM, timers, `fetch` or `Math.random`.
2. THE models SHALL be deterministic: the same sequence of `feed(port, value, cycle)` calls gives the same `view()` and `state()`.
3. Property (open, see tasks): for any sequence of `feed` calls, `Lcd.view()` never throws, always has 2 lines of 16 characters, and keeps every CGRAM row below 32. Property (open): for any half period between 50 and 10,000 cycles, the buzzer estimate is within 1% of `crystalHz / 12 / (2 * half)`.
