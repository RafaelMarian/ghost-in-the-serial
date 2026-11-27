---
inclusion: fileMatch
fileMatchPattern: 'examples/*'
---

# Conventions for example programs (`examples/`)

Examples are the first thing a visitor runs, so they are written for complete beginners. Every example has these parts. The hook `.kiro/hooks/new-example-conventions.json` repeats this checklist when a new `.asm` is created.

1. **`<id>.asm`** is the program the emulator runs. It is assembled in the browser by `src/asm/assembler.ts` (only `blink_p1`, `counter_p2` and `uart_boo` also ship a hand-verified `.hex`; do not add more unless it has been cross-checked with a real toolchain).
   - Start with a header comment: the file name and one sentence on what it does, then the **board wiring** it uses, in the same words as the other examples (P1 candles lit when 1; P2 7-segment, bit0=a ... bit7=dp, 1 = lit; P0 LCD data; P3.6 RS; P3.7 E; P3.2 button A and P3.3 button B, pressed = 0; P3.5 buzzer).
   - Comment **every line** in plain English, saying what the line does for the program, not just the opcode ("wait until the byte is sent", not "JNB TI").
   - Use the classic Intel/Keil syntax the assembler supports (`ORG`, `EQU`, `BIT`, `DB`, `DW`, `DS`, `END`; names such as `P1`, `TMOD`, `TR1`, `TI` are predefined). No macros or conditionals.
   - Keep it short enough to read on one or two screens, and end with `SJMP $` or a main loop, so that the visible behaviour is obvious.
2. **`<id>.c`** is the same program in C (SDCC style, `#include <8051.h>`). Its header says **"for reading: the emulator runs the assembly"** and repeats the wiring. The emulator never compiles it; the Assembly + C tab shows it next to the assembly.
3. **An entry in `examples/index.json`** with `id`, `title` (short, spooky), `description` (one line), `story` (one or two plain-language sentences for a non-technical viewer, saying what they will see and which panel to watch), `asm` and `c`; add `hex` only for verified images.
4. **A test that runs it** through the emulator and asserts the visible behaviour:
   - serial examples: type input with `cpu.serialRx` and compare the transmitted text (`tests/asm/examples.test.ts`);
   - port examples: check P1 or P2 values at known addresses or cycles, or use `cpu.setPortPins` for buttons (`tests/asm/examples.test.ts`);
   - board examples: use `attachBoard` and check the LCD view, `sevenSegment` glyphs or buzzer pitches (`tests/devices/devices.test.ts`);
   - the test for the example index checks that the `.asm` and `.c` files exist and the program assembles without errors.
5. **Run the checks:** `npm.cmd test -- tests/asm tests/devices tests/mcp` (the MCP tests list the examples too). The hook `.kiro/hooks/examples-on-save.json` does this on save.

Do not rename an example id without updating `index.json`, the tests and the MCP tests that mention it (`uart_boo`, `echo`, `switch_lamp`).
