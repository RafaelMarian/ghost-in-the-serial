# Requirements Document: Retro Haunted Terminal UI

## Introduction
This spec covers the browser front end (`src/ui/`, `index.html`, `src/main.ts`). It wraps the emulator core in a spooky 1980s CRT-terminal look with:
- phosphor glow, scanlines and a subtle flicker;
- "ghost" afterimages when values change.

The panels show CPU state, and controls drive the core. The UI only uses the public core API (`src/core/index.ts`).

## Requirements

### Requirement 1: Layout and theme
**User Story:** As a judge, I want the app to look like a haunted CRT terminal the moment it loads, so that the Resurrection theme is obvious.

#### Acceptance Criteria
1. WHEN the page loads, THE SYSTEM SHALL show a dark CRT frame with phosphor-green text (amber alternative), scanline overlay and a slight vignette.
2. WHEN the user enables "reduce motion" (OS `prefers-reduced-motion` or the in-app toggle), THE SYSTEM SHALL disable flicker and ghosting animations.
3. WHEN the viewport is at least 1280 px wide, THE SYSTEM SHALL show all panels at once without scrolling the page. Below that width, panels SHALL stack.
4. WHEN text is rendered, THE SYSTEM SHALL keep a contrast ratio of at least 4.5:1 against the background.

### Requirement 2: Program picker and loading
**User Story:** As a user, I want to pick a bundled example or load my own HEX file, so that I can start in one click.

#### Acceptance Criteria
1. WHEN the page loads, THE SYSTEM SHALL list the bundled examples from `examples/index.json` (originally Blink P1, Counter on P2 and BOO! over UART; now 13, see the `beginner-experience` and `haunted-breadboard` specs) with a one-line spooky description each.
2. WHEN the user selects an example, THE SYSTEM SHALL load its HEX, reset the CPU, show its `.asm` source alongside the disassembly, and focus PC=0000h.
3. WHEN the user uploads or pastes a `.hex` file, THE SYSTEM SHALL load it, and on error show the loader message (line and reason) in the console panel, styled as a "curse".

### Requirement 3: Run controls
**User Story:** As a learner, I want Step, Run, Pause, Reset and a speed control, so that I can go as slowly or as fast as I like.

#### Acceptance Criteria
1. WHEN the user presses Step (button or F10), THE SYSTEM SHALL execute one instruction and refresh all panels.
2. WHEN the user presses Run (F5), THE SYSTEM SHALL execute cycles on every animation frame at the selected speed (instructions/sec presets plus "real time" at the selected crystal frequency), until Pause, a breakpoint, an illegal opcode or a self-loop.
3. WHEN the user presses Reset (Shift+F5 or the button; Ctrl+R is left to the browser), THE SYSTEM SHALL call `reset()` and clear the ghost highlights, keeping the serial console contents unless "clear on reset" is checked.
4. WHEN execution stops, THE SYSTEM SHALL show the stop reason in a status line (e.g. "The spirit rests at 001Fh (SJMP $)").

### Requirement 4: Inspector panels
**User Story:** As a learner, I want to see registers, memory, timers and ports change, so that I understand what each instruction does.

#### Acceptance Criteria
1. WHEN state changes after a step, THE SYSTEM SHALL highlight every changed register, RAM byte, SFR or bit with a fading "ghost" effect.
2. THE SYSTEM SHALL provide these panels:
   - **Registers:** A, B, PSW with CY/AC/F0/RS1/RS0/OV/P flags, SP, DPTR, PC, cycles, and R0–R7 of the active bank.
   - **Banks:** all 4 banks.
   - **Internal RAM:** 00h–7Fh in a 16×8 hex grid with ASCII; the bit-area 20h–2Fh and the stack region are marked.
   - **SFRs:** named SFRs with hex and binary values.
   - **Code:** a disassembly window around the PC with a breakpoint gutter.
   - **Timers:** mode, TH/TL, TR and TF for Timer 0/1.
   - **Ports:** P0–P3 as 8 LEDs each. Clicking a P3 pin LED toggles its external pin level.
   - **Serial console:** UART TX output, plus an input line for RX.
3. WHEN the user clicks a code line's gutter, THE SYSTEM SHALL toggle a breakpoint at that address.
4. WHEN the UART transmits a byte, THE SYSTEM SHALL append it to the console with a typewriter effect: printable ASCII as characters, CR/LF handled, other bytes as `<xx>`.

### Requirement 5: Performance
**User Story:** As a user, I want the UI to stay smooth while running, so that it feels alive.

#### Acceptance Criteria
1. WHEN running at "fast" speed, THE SYSTEM SHALL keep the UI at roughly 60 fps by redrawing panels at most once per animation frame.
2. WHEN running, THE SYSTEM SHALL cap the work per frame by a cycle budget, so that the tab never freezes.
