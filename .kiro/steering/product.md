---
inclusion: always
---

# Product: Ghost in the Serial

**One line:** a haunted, browser-based Intel 8051 (MCS-51) emulator. You pick or write a tiny program, step through it, watch the registers, RAM, pins and a 3D chip, wire it to a virtual breadboard, and read what it says on the serial port. A ghost explains what is happening.

**Hackathon:** Kiroween 2026, **Resurrection** category ("bring a dead technology back to life"). Submissions are due **Dec 4, 2026, 2:00 PM PT**.

## Why it exists
- The 8051 (Intel, 1980) is the classic microcontroller. Plenty of engineers learned on it, and derivatives of it still ship in very large numbers. You can't see what it does without hardware or old DOS-era tools, though.
- Ghost in the Serial brings it back as a zero-install web page: open it, pick a program, press Step. A complete beginner should understand what is going on within a minute.

## Target users
1. Embedded and electronics students meeting assembly and CPU internals for the first time.
2. Complete beginners and curious non-programmers (the plain-English narrator, lessons and stories are for them).
3. Hobbyists and retro-computing fans who want to poke at a real ISA.
4. Hackathon judges, who must understand the value within 60 seconds of opening the page.

## Core features
Each feature has its own spec in `.kiro/specs/`.

- **Emulator core** (`emulator-core`): all 255 opcodes, Timers 0/1, UART mode 1, interrupts, Intel HEX loader, disassembler, deterministic step/run API, `onPortWrite` hook.
- **Retro CRT UI** (`retro-ui`): Step, Run, Pause, Reset, speed and crystal selectors, breakpoints, registers and flags, banks, internal RAM, SFRs, timers, ports (P3 pins can be clicked), HEX upload and paste, example picker, spooky status line.
- **Assembler** (`assembler`): a two-pass assembler in the browser (labels, expressions, bit syntax, `ORG/EQU/DB/DW/DS`, friendly errors with line numbers, Intel HEX output and download). It is built from the emulator's opcode table and reproduces the three verified HEX examples byte for byte.
- **Beginner experience** (`beginner-experience`): plain-English narrator for every instruction, panel hints, welcome guide, example stories, Assembly / C / side-by-side source tabs with the running line highlighted, and a serial terminal (text or hex view, line endings, hex input, byte counters).
- **Lessons** (`lessons`): eight short challenges that the emulator itself checks (pin scripts, serial input, friendly messages, progress and drafts in `localStorage`).
- **Haunted breadboard** (`haunted-breadboard`): candles on P1, a 7-segment digit on P2, a 16x2 HD44780-style LCD on P0 + P3.6/P3.7, buttons on P3.2/P3.3 and a buzzer on P3.5 (Web Audio, muted by default), plus four examples that use them.
- **Chip x-ray** (`chip-xray`): a CSS-3D picture of the DIP-40 package with live pin levels, glowing blocks for what is busy and what is needed next, an enlarge mode, keyboard access and reduced-motion support.
- **AI ghost with offline fallback** (`ai-helper`): "Ask the Ghost" explains the last step or the whole program, grounded only in the emulator snapshot. A rule-based offline ghost always works; an optional Netlify function adds a model (Amazon Bedrock or an OpenAI-compatible server) with a rate limit and no key in the browser.
- **MCP server** (`mcp-server`): a stdio server with six tools (`assemble_8051`, `run_8051`, `trace_8051`, `disassemble_8051`, `list_examples`, `get_example`) so Kiro can assemble, run and check 8051 code while it writes it. The workspace file `.kiro/settings/mcp.json` is created by the user.

## Non-goals
- Cycle-exact peripheral timing beyond what the specs define, and external interrupts driven by real hardware pins.
- **A C compiler in the browser.** The C files in `examples/` are **for reading only**: the emulator runs the assembly. To run C, the user compiles with SDCC and loads the HEX.
- Assembler features beyond the classic basics: macros, conditional assembly, segments, linker (see the known simplifications in the `assembler` spec).
- 8052 extras (Timer 2, 8052 SFRs). Only the `variant: '8052'` option for the 256-byte indirect RAM exists in the core; the app uses the 8051.
- Accurate analog or acoustic buzzer modelling, LCD busy flag and 4-bit mode (documented simplifications).
- Accounts or a backend. The only server-side piece is the optional AI function.

## Success criteria
- The bundled examples run correctly. The three original ones (blink P1, counter on P2, 'BOO!' over UART) are verified byte for byte and in golden tests; the others have golden tests too.
- The core passes a test for every implemented opcode, and the property-based tests in `tests/pbt/` pass (assembler round trip over all 255 opcodes, ALU flags against a bit-level reference, DA A, MUL/DIV, parity, determinism, stack, HEX round trip).
- All eight lessons are solvable (each solution passes, each starter fails with a helpful message).
- The page loads as static files (GitHub Pages / Netlify / Vercel) and works fully with no AI key.
- A first-time visitor can pick an example, press Step and read what the chip is doing without any prior knowledge.
- The demo video shows: step, narrator and register change, serial output, the 3D chip and breadboard, a lesson, the AI ghost, and Kiro using the MCP server to assemble and run a program.
