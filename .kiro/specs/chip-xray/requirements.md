# Requirements Document: Chip X-Ray

## Introduction

The chip x-ray is a picture of the 8051 that you can turn with the mouse. It shows the 40-pin DIP package in CSS 3D (no WebGL, no library), with the real pin levels on the legs and the main blocks of the chip glowing as the program uses them. It teaches the idea that a program is not abstract: every instruction wakes up part of the silicon, and every port write moves a pin.

It has two layers:
- `src/ui/chipmap.ts`: pure functions with no DOM that map code activity to blocks and describe the DIP-40 pin layout (`BLOCKS`, `blocksForInstruction`, `activeBlocks`, `describeBlocks`, `buildPins`).
- `src/ui/panels/chip.ts`: the `ChipPanel` that builds the 3D chip from those functions, handles rotation, enlarge mode and clicks on P3 pins, and renders each snapshot. Styles are in the "chip" section of `src/ui/theme.css`.

Glossary:
- **Block:** one of nine areas on the die picture: `ctrl` (CONTROL), `rom` (PROGRAM), `ram` (RAM), `alu` (ALU), `regs` (REGS), `timers` (TIMERS), `uart` (SERIAL), `int` (IRQ), `ports` (PORTS).
- **Busy (active):** a block that was used between the previous and the current snapshot. Drawn green.
- **Needed next:** a block that the instruction at PC will use. Drawn with an amber outline.

## Requirements

### Requirement 1: Pin layout of the DIP-40

**User Story:** As a learner, I want the pins on the picture to be where they are on the real chip, so that I can recognise the datasheet.

#### Acceptance Criteria
1. THE SYSTEM SHALL describe 40 pins numbered 1-40, built by `buildPins()`, each with `n`, `name`, `title`, `kind` (`io`, `power`, `ground`, `clock`, `ctrl`) and, for I/O pins, `port` and `bit`.
2. THE mapping SHALL be: pins 1-8 = P1.0-P1.7; 9 = RST; 10-17 = P3.0-P3.7; 18 = XTAL2; 19 = XTAL1; 20 = GND; 21-28 = P2.0-P2.7; 29 = PSEN; 30 = ALE; 31 = EA; 32-39 = P0.7 down to P0.0 (pin 32 is P0.7, pin 39 is P0.0); 40 = VCC.
3. THE SYSTEM SHALL have exactly 32 I/O pins.
4. THE names of the P3 pins SHALL include their alternate function: `P3.0 RXD`, `P3.1 TXD`, `P3.2 INT0`, `P3.3 INT1`, `P3.4 T0`, `P3.5 T1`, `P3.6 WR`, `P3.7 RD`.
5. THE SYSTEM SHALL draw pins 1-20 down the left side (pin 1 at the top) and pins 21-40 up the right side (pin 21 at the bottom, pin 40 at the top), as on a real DIP.
6. EACH pin SHALL have a tooltip with its number and a plain-language description.
7. Covered by `tests/ui/chipmap.test.ts`, "buildPins".

### Requirement 2: Live pin levels

**User Story:** As a learner, I want to see which pins the program drives high, so that I connect "MOV P1,#01h" with a pin.

#### Acceptance Criteria
1. WHEN a snapshot is rendered, THE SYSTEM SHALL mark an I/O pin high if the corresponding bit of `(port latch AND the external pin level from PortsPanel.pins)` is 1.
2. THE power pins (EA, VCC) SHALL always be drawn high.
3. WHEN a port bit changed between two snapshots, THE SYSTEM SHALL flash that pin with the same "ghost" afterimage used by the other panels.
4. WHEN the UART is transmitting (`uart.txBusyCycles > 0`), THE SYSTEM SHALL mark pin P3.1 (TXD) as transmitting. WHEN `SCON.RI` is set, THE SYSTEM SHALL mark P3.0 (RXD) as holding a received byte.
5. WHEN the CPU ran during the last render (cycles increased), THE SYSTEM SHALL mark the XTAL1 and XTAL2 pins as clocking.

### Requirement 3: Driving P3 pins from the picture

**User Story:** As a learner, I want to click a pin to pretend an outside signal, so that I can test input programs without extra parts.

#### Acceptance Criteria
1. WHEN the user clicks a P3 pin (P3.0-P3.7), THE SYSTEM SHALL toggle that bit of the external pin level (`PortsPanel.pins[3]`) and call the controller so that `cpu.setPortPins(3, ...)` is applied and every panel is redrawn.
2. THE P3 pins SHALL be keyboard-operable: `tabindex=0`, `role="button"`, an `aria-label` like `P3.2 P3.2 INT0: toggle the external pin level`, and Enter or Space toggles the pin.
3. WHEN the user drags the chip, a click on a P3 pin SHALL NOT start a rotation.
4. Other pins SHALL NOT be clickable.

### Requirement 4: Block activity ("busy")

**User Story:** As a learner, I want to see which part of the chip just worked, so that I learn what each part is for.

#### Acceptance Criteria
1. WHEN there is no previous snapshot (after load or reset), THE SYSTEM SHALL mark no block as busy.
2. WHEN the machine-cycle count increased, THE SYSTEM SHALL mark CONTROL and PROGRAM as busy (every instruction is fetched and decoded).
3. WHEN a register changed (A, B, DPTR, PSW, R0-R7 of the active bank), THE SYSTEM SHALL mark REGS busy. WHEN CY, AC or OV changed, THE SYSTEM SHALL mark ALU busy.
4. WHEN internal RAM changed, THE SYSTEM SHALL mark RAM busy.
5. WHEN a port SFR (P0-P3) changed, THE SYSTEM SHALL mark PORTS busy.
6. WHEN an SFR in 88h-8Dh changed (TCON, TMOD, TL0, TL1, TH0, TH1), THE SYSTEM SHALL mark TIMERS busy.
7. WHEN SCON or SBUF changed, or a byte is still being transmitted, THE SYSTEM SHALL mark SERIAL busy.
8. WHEN IE or IP changed, or PC just moved to an interrupt vector (03h, 0Bh, 13h, 1Bh, 23h), THE SYSTEM SHALL mark IRQ busy.
9. WHEN the update covers one instruction (cycles advanced by 1 to 8), THE SYSTEM SHALL also mark the blocks that the executed instruction uses (Requirement 5), so that single-stepping a `NOP` or a jump still shows meaningful activity.
10. Covered by `tests/ui/chipmap.test.ts`, "activeBlocks".

### Requirement 5: Block usage by instruction text ("needed next")

**User Story:** As a learner, I want to see in advance which parts the next instruction will use.

#### Acceptance Criteria
1. THE SYSTEM SHALL compute `blocksForInstruction(text)` from the disassembly text of the instruction at PC. The result SHALL always contain CONTROL and PROGRAM.
2. THE SYSTEM SHALL add ALU for ADD, ADDC, SUBB, INC, DEC, MUL, DIV, DA, ANL, ORL, XRL, CPL, SWAP, RL, RLC, RR, RRC, CJNE and DJNZ.
3. THE SYSTEM SHALL add REGS when the operands name A, B, ACC, DPTR, AB, C or R0-R7, or for `CLR A` and `DA`.
4. THE SYSTEM SHALL add RAM for `@R0`/`@R1`, for a direct address 00h-7Fh, and for PUSH, POP, ACALL, LCALL, RET and RETI (the stack lives in RAM). An immediate (`#30h`) or a jump target (`SJMP 0030h`) SHALL NOT count as a RAM address.
5. THE SYSTEM SHALL add PORTS for MOVX or any operand `P0`-`P3` or `P0.0`-`P3.7`; UART for SBUF, SCON, TI, RI, REN, SM0-SM2, TB8, RB8; TIMERS for TMOD, TCON, TH0, TL0, TH1, TL1, TR0, TR1, TF0, TF1, IT0, IT1; IRQ for IE, IP, EA, ES, ET0, ET1, EX0, EX1, PS, PT0, PT1, PX0, PX1, IE0, IE1 and for RETI.
6. Covered by `tests/ui/chipmap.test.ts`, "blocksForInstruction".

### Requirement 6: Drawing the 3D chip

**User Story:** As a judge, I want the chip to look striking and to move, so that I remember the project.

#### Acceptance Criteria
1. THE SYSTEM SHALL build the chip from DOM elements and CSS 3D transforms only: stacked layers, a body with a notch, a die with nine labelled blocks, a scanning highlight, and 40 pins. No canvas, WebGL or extra dependency.
2. WHEN the user drags on the picture, THE SYSTEM SHALL rotate it: horizontal movement turns it around the vertical axis, vertical movement tilts it between 0 and 80 degrees.
3. WHEN the user presses the arrow keys with the picture focused, THE SYSTEM SHALL rotate it in steps of 6 degrees (tilt clamped to 0-80).
4. THE SYSTEM SHALL offer buttons "Flat view / 3D view", "X-ray" (toggle a see-through look) and "Reset view"; a double click also resets the view.
5. THE SYSTEM SHALL scale the chip to fit its panel (up to 3 times its natural size) using the resting orientation, so that the chip does not zoom while the user rotates it, and SHALL refit when the panel is resized.
6. Each block SHALL have a tooltip with a plain-English description (for example "Registers: A (accumulator), B, R0-R7, DPTR and the status flags.").
7. A caption under the picture SHALL read `Busy now: <blocks>. Needed next: <blocks>.` Blocks CONTROL and PROGRAM are left out of the lists; when nothing but fetching happens the text says "fetching and decoding" or "just fetching", and "resting" when nothing ran.

### Requirement 7: Enlarge mode

**User Story:** As a presenter, I want to make the chip fill the window, so that an audience can see it.

#### Acceptance Criteria
1. WHEN the user presses "Enlarge", THE SYSTEM SHALL make the chip panel float over the page, covering almost all of the window (3% margins) with the rest of the page dimmed, and change the button to "Close".
2. WHEN the user presses "Close" or the Escape key, THE SYSTEM SHALL return to the normal layout.
3. WHILE enlarged, THE SYSTEM SHALL keep updating the chip as the program runs, refit the chip to the new size, and move keyboard focus to the picture.
4. THE button SHALL expose its state with `aria-pressed` and an `aria-label` that says "Close the large chip view (Esc)" or "Show the chip in a large view".

### Requirement 8: Accessibility and motion

**User Story:** As a user who is sensitive to motion or uses a keyboard, I want the picture to be usable and calm.

#### Acceptance Criteria
1. THE picture SHALL be focusable (`tabindex=0`) with `role="group"` and an `aria-label` that explains how to rotate and click it.
2. THE caption SHALL NOT be a live region (`aria-live="off"`), so that screen readers are not flooded while a program runs. The narrator strip remains the live description.
3. Every button SHALL be a real `<button>` with an `aria-label`. Focus outlines SHALL be visible (amber, 2 px).
4. WHEN the operating system asks for reduced motion (`prefers-reduced-motion: reduce`) or the in-app "reduce motion" box is checked, THE SYSTEM SHALL turn off the slow sway of the chip and the scanning highlight (the scan is hidden), and SHALL NOT start the CSS animations at all.
5. THE state of the chip SHALL never be shown by colour alone: pin levels also show in the Ports panel, and the caption names the busy and needed blocks in words.

### Requirement 9: Purity and honesty

**User Story:** As the maintainer, I want the block mapping to be unit-testable, and I want the picture not to claim more than it knows.

#### Acceptance Criteria
1. `src/ui/chipmap.ts` SHALL import only types from `src/core/index.ts` and `src/ui/diff.ts`, and SHALL NOT use the DOM.
2. THE block mapping SHALL be documented as a teaching approximation: it is derived from the disassembly text and from changed registers, not from a model of the real silicon, and the picture is not to scale.
3. Property (open, see tasks): for every one of the 255 opcodes, `blocksForInstruction` of its disassembly includes CONTROL and PROGRAM, never throws, and includes PORTS exactly when the text names a port or is MOVX.
