# Requirements Document: Beginner Experience

## Introduction

A judge or a classmate who has never seen an 8051 should understand what is happening within a minute. This spec covers the features that make the emulator readable for non-experts. They sit on top of the core and the retro UI and add no new emulation:

- a **narrator** that says in plain English what the chip is about to do and what it just did (`src/ui/explain.ts`, `src/ui/panels/narrator.ts`);
- a one-line **hint** under every panel title (`panelBody` in `src/ui/dom.ts`);
- a **welcome guide** shown on the first visit (`#welcome` in `index.html`, handled in `src/main.ts`);
- **example stories**: a plain-language sentence or two per example (`examples/index.json`, `src/ui/examples.ts`);
- **source tabs** in the code panel: Machine, Assembly, C and Assembly + C side by side, with the running line highlighted (`src/ui/panels/code.ts`);
- a **serial terminal** in the console panel: text or hex view, counters, line endings and hex input (`src/ui/panels/console.ts`).

The explanation logic (`explainInstruction`, `describeOperand`) and the serial helpers (`formatTxByte`, `parseRxInput`) are pure functions with no DOM, so they can be unit tested in Node. The "Ask the Ghost" helper (`ai-helper` spec) reuses `explainInstruction` and the console's `recentText()`.

Glossary:
- **Narrator strip:** the two lines under the example blurb: `NEXT <instruction> <sentence>` and `JUST RAN <instruction> <sentence>`.
- **Stepping:** an update where the cycle counter advanced by 1 to 8 cycles, i.e. one instruction. Longer jumps are runs.
- **Listing map:** the `{ line, addr }` list from the assembler that links an assembly source line to its address.

## Requirements

### Requirement 1: Plain-English instruction explanations

**User Story:** As a beginner, I want each instruction described in everyday words, so that I do not need a datasheet.

#### Acceptance Criteria
1. THE SYSTEM SHALL provide `explainInstruction(text)` that takes the disassembly text of one instruction (for example `MOV TMOD,#20h`) and returns one sentence (for example "Copy the number 20h into the TMOD control register.").
2. THE SYSTEM SHALL cover every mnemonic of the 8051: NOP, MOV, MOVC, MOVX, XCH, XCHD, PUSH, POP, ADD, ADDC, SUBB, INC, DEC, MUL, DIV, DA, ANL, ORL, XRL, CLR, SETB, CPL, SWAP, RL, RLC, RR, RRC, SJMP, AJMP, LJMP, JMP, ACALL, LCALL, RET, RETI, JZ, JNZ, JC, JNC, JB, JNB, JBC, DJNZ and CJNE.
3. THE SYSTEM SHALL provide `describeOperand(op)` that turns an operand into words: `#20h` is "the number 20h"; `A` is "A (the CPU's main workspace)"; `C` is "the carry flag"; `R3` is "register R3"; `@R0` is "the memory cell that R0 points to"; `/TI` is "the opposite of the TI bit"; `P1.0` is "pin P1.0"; `P1` is "port P1 (8 pins)"; an SFR name is "the <name> control register"; a bit name is "the <name> bit"; a one or two digit hex address is "memory cell 30h"; a longer address is "address 0017h".
4. THE explanations of jump instructions SHALL say what happens if the jump is not taken ("otherwise carry on"), and DJNZ SHALL be described as a countdown loop; JNB SHALL mention that this is how the chip waits.
5. WHEN the text is unknown or has no operands that are needed, THE SYSTEM SHALL still return a non-empty sentence (`<MNEMONIC> instruction.` at worst) and SHALL NOT throw.
6. THE SYSTEM SHALL use the same function for the narrator and the Ask-the-Ghost prompt and offline answer, so the two always agree.

### Requirement 2: Narrator strip

**User Story:** As a beginner pressing Step, I want to read what will happen next and what just happened, so that I connect the code with the effect.

#### Acceptance Criteria
1. WHEN a snapshot is rendered and it has a next instruction, THE SYSTEM SHALL show `NEXT`, the instruction text in monospace, and its explanation.
2. WHEN the update was a single step (the cycle counter advanced by 1 to 8) and the previous snapshot had a next instruction, THE SYSTEM SHALL also show `JUST RAN`, that instruction and its explanation. WHEN the program is running continuously or was just loaded or reset, THE SYSTEM SHALL leave the `JUST RAN` line empty.
3. THE strip SHALL be a polite live region (`aria-live="polite"`), so a screen reader announces the new line after a step.

### Requirement 3: Panel hints

**User Story:** As a beginner, I want a short sentence under every panel title that says what the panel is for.

#### Acceptance Criteria
1. WHEN a panel is built with `panelBody(root, title, hint)` and a hint is given, THE SYSTEM SHALL show the hint as a paragraph of class `panel-hint` under the title.
2. THE panels Code, Chip, Haunted breadboard and Serial console SHALL have hints written in plain language (for example "The program the chip is running. Click a dot to pause there.").
3. THE hints SHALL describe the panel in everyday words and SHALL NOT assume that the reader knows 8051 terms.

### Requirement 4: Welcome guide

**User Story:** As a first-time visitor, I want a short "what is this?" box, so that I know what to click first.

#### Acceptance Criteria
1. WHEN the page loads and `localStorage` has no `gits.welcome.seen` value of `1`, THE SYSTEM SHALL show the welcome guide.
2. THE guide SHALL explain, in plain words: what the 8051 is, a three-step start (pick a program, press Run or Step, watch the narrator, the red flashes and the pin lights), and mention Lessons, "Ask the Ghost" and the breadboard.
3. WHEN the user presses "Got it", THE SYSTEM SHALL hide the guide and store `gits.welcome.seen = 1`.
4. WHEN the user presses "? Guide" in the top bar, THE SYSTEM SHALL show or hide the guide again, whatever its stored state.
5. WHEN `localStorage` is not available, THE SYSTEM SHALL show the guide on every visit and SHALL NOT throw.

### Requirement 5: Example stories

**User Story:** As a non-technical viewer, I want each example explained in a sentence or two, so that I know what I am about to watch.

#### Acceptance Criteria
1. EACH entry of `examples/index.json` SHALL have `id`, `title`, `description` (one line, spooky), `story` (one or two plain-language sentences), `asm` and `c`. Entries MAY have `hex` for the three hand-verified images.
2. WHEN the user picks an example, THE SYSTEM SHALL show its `story` in the blurb line, load its program, and show its sources in the code panel.
3. WHEN an entry has no `story`, THE SYSTEM SHALL fall back to its `description`.
4. WHEN an entry has no `hex`, THE SYSTEM SHALL assemble its `.asm` in the browser and use the assembler's listing for highlighting. WHEN it has a `hex`, THE SYSTEM SHALL load that file (the verified image) and still use the assembler's listing for highlighting.
5. THE bundle SHALL contain these 13 examples, in this order: `blink_p1`, `counter_p2`, `uart_boo`, `echo`, `shout`, `hello_name`, `chase_p2`, `switch_lamp`, `timer_irq`, `lcd_hello`, `seven_seg`, `buzzer_tune`, `pumpkin`.
6. EVERY example SHALL have an `.asm` with plain-English comments and a matching `.c` file that is "for reading" (the emulator runs the assembly). (`tests/asm/examples.test.ts`, "lists existing files...")

### Requirement 6: Source tabs with a current-line highlight

**User Story:** As a learner, I want to see the assembly and the C version of the program and watch the current line move, so that I can follow the code the way I wrote it, not only as machine code.

#### Acceptance Criteria
1. THE code panel SHALL offer four tabs: **Machine** (disassembly around PC with a breakpoint gutter), **Assembly** (the source), **C** (the C version) and **Assembly + C** (both, side by side).
2. WHEN the program has no assembly source (loaded from a bare HEX file), THE SYSTEM SHALL disable the Assembly tab and show "No source: this program was loaded from a bare HEX file." WHEN it has no C version, THE SYSTEM SHALL disable the C tab and show "No C version for this program." The side-by-side tab SHALL be disabled only when both are missing.
3. THE C and side-by-side tabs SHALL show the note "The C version is for reading: the emulator runs the assembly. Compile C with SDCC to get a HEX file you can load." The emulator SHALL NOT compile C.
4. THE source views SHALL show line numbers and one element per line.
5. WHEN PC is at an address that the listing map links to a source line, THE SYSTEM SHALL mark that line as current in the Assembly and side-by-side views, and scroll it into view (nearest) when the view is visible. WHEN PC has no line, no line SHALL be marked.
6. THE C view SHALL NOT highlight a line (there is no C-to-address map).
7. THE tab buttons SHALL be real buttons with a title and an `aria-label`.
8. THE Machine tab SHALL keep working as before: breakpoints toggle by clicking the gutter, F9 toggles at the selected line or at PC, and the window starts a few lines before PC with instruction boundaries aligned from the program start.

### Requirement 7: Serial terminal

**User Story:** As a learner, I want the serial console to behave like a small terminal, so that I can talk to the programs that read the serial port.

#### Acceptance Criteria
1. THE console SHALL show transmitted bytes as text with a typewriter effect. Printable ASCII (20h-7Eh) SHALL be shown as characters; CR SHALL be a new line; LF SHALL be a new line unless it directly follows a CR (so CR LF is one new line); every other byte SHALL be shown as `<xx>` in hex. (`formatTxByte`)
2. THE console SHALL offer a view selector with **Text** and **Hex bytes**. The hex view SHALL show 8 bytes per row, with an ASCII column that uses `.` for non-printable bytes, and SHALL keep the last 4,000 bytes. The text view SHALL keep the last 20,000 characters.
3. THE console SHALL show a counter `TX n · RX m bytes` that counts bytes sent by the program and bytes sent by the user, and a **Clear** button that clears both views and both counters.
4. THE console SHALL have an input line, a **line ending** selector (`+ Enter (CR)` by default, `+ CR LF`, `+ LF`, `no ending`) and a **hex** checkbox.
5. WHEN the user presses Send in text mode, THE SYSTEM SHALL turn each character into a byte (low 8 bits) and append the chosen line ending (`parseRxInput`).
6. WHEN the user presses Send in hex mode, THE SYSTEM SHALL parse space- or comma-separated tokens of one or two hex digits, with an optional `0x` prefix, and append the chosen line ending. WHEN a token is not a hex byte, THE SYSTEM SHALL send nothing and show a curse message naming the token ("\"ZZ\" is not a hex byte (use 00-FF)").
7. WHEN bytes are sent, THE SYSTEM SHALL echo them in the console as `» <label>` (the text typed, or the bytes in hex), add them to the RX counter, clear the input, and queue them for the UART. THE controller SHALL deliver one queued byte per refresh, only when SCON.REN = 1 and SCON.RI = 0.
8. WHEN the user sends nothing (an empty line with no ending), THE SYSTEM SHALL do nothing.
9. THE SYSTEM SHALL show error messages (HEX load errors, bad hex input) in a "curse" style (`☠ message`) in the text view.
10. THE console SHALL expose `recentText(max = 400)` that returns the last transmitted bytes as text (non-printable bytes as `<xx>`), for the Ghost helper.
11. THE output SHALL be a polite live log (`role="log"`, `aria-live="polite"`), and every control SHALL have an `aria-label`.
12. WHEN "clear on reset" is checked, THE SYSTEM SHALL clear the console on CPU reset. OTHERWISE the console SHALL keep its content across a reset and clear it only when a new program is loaded.

### Requirement 8: Purity and tests

**User Story:** As the maintainer, I want the logic of these features testable without a browser.

#### Acceptance Criteria
1. `src/ui/explain.ts` SHALL import only from `src/core/index.ts` and SHALL NOT use the DOM. `formatTxByte` and `parseRxInput` SHALL be exported pure functions.
2. `tests/ui/explain.test.ts` SHALL cover representative explanations and the "never empty" rule.
3. Property (open, see tasks): for the disassembly of each of the 255 opcodes (with random operand bytes), `explainInstruction` returns a sentence that is non-empty, ends with a full stop, contains neither `undefined` nor an empty operand slot (`  `).
4. Property (open): `parseRxInput` in hex mode round-trips any byte array formatted as hex tokens, and in text mode returns `charCode & 0xFF` for each character followed by the line ending bytes.
