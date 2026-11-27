---
inclusion: always
---

# Project structure

```
GhostInTheSerial/
├─ .kiro/
│  ├─ steering/          product.md, tech.md, structure.md (always included); examples.md (only for examples/*)
│  ├─ specs/
│  │  ├─ emulator-core/       requirements.md, design.md, tasks.md   CPU, peripherals, HEX, disassembler
│  │  ├─ retro-ui/            ...                                    CRT shell, controller, inspector panels
│  │  ├─ assembler/           ...                                    two-pass assembler, HEX output
│  │  ├─ haunted-breadboard/  ...                                    onPortWrite hook, LCD, 7-segment, buzzer, board panel
│  │  ├─ lessons/             ...                                    8 lessons, runner, checks, progress
│  │  ├─ chip-xray/           ...                                    CSS-3D DIP-40 chip, block activity
│  │  ├─ beginner-experience/ ...                                    narrator, welcome, stories, source tabs, serial terminal
│  │  ├─ ai-helper/           ...                                    offline ghost, prompt, client, Netlify function
│  │  └─ mcp-server/          ...                                    stdio MCP server and its six tools
│  ├─ hooks/             *.json agent hooks (Kiro v1 hook schema)
│  └─ settings/          (created by the user, not in the repository) mcp.json registers the MCP server
├─ docs/
│  └─ AI_SETUP.md        how to enable the AI ghost (Bedrock or OpenAI-compatible)
├─ examples/             13 programs: *.asm (assembled in the browser), *.c ("for reading only"),
│                        3 verified *.hex images, index.json (title, description, story), README.md
├─ mcp/                  MCP server source: protocol.ts (pure), tools.ts (pure, reads examples/), server.ts (stdio), README.md
├─ mcp-dist/             server.js built by `npm run build:mcp` (committed), .gitkeep
├─ netlify/
│  ├─ functions/explain.mts   the AI proxy (standalone, no imports from src/)
│  └─ tsconfig.json
├─ netlify.toml          build, publish dir, functions dir, /api/explain redirect
├─ public/               static assets copied as-is by Vite
├─ dist/                 Vite build output (git-ignored)
├─ src/
│  ├─ core/              PURE emulator (no DOM)
│  │  ├─ cpu.ts          CPU state, step(), run(), reset(), snapshot(), onSerialTx, onPortWrite
│  │  ├─ state.ts        internal mutable CpuState + warnings (not public API)
│  │  ├─ sfr.ts          SFR/bit address constants and symbolic names (SFR_NAMES, BIT)
│  │  ├─ exec.ts         instruction semantics (reads opcodes.ts for lengths/cycles)
│  │  ├─ memory.ts       code / internal RAM / SFR / XRAM access, bit addressing, port write notification
│  │  ├─ opcodes.ts      255-entry opcode table (mnemonic, template, bytes, cycles, operand kinds)
│  │  ├─ disasm.ts       disassembler (uses opcodes.ts)
│  │  ├─ timers.ts       Timer 0/1, modes 0–3
│  │  ├─ uart.ts         serial port (mode 1, fixed 960-cycle frame)
│  │  ├─ interrupts.ts   IE/IP, vectoring
│  │  ├─ hex.ts          Intel HEX parser
│  │  └─ index.ts        public API re-exports
│  ├─ asm/
│  │  └─ assembler.ts    assemble(source) -> { ok, errors, listing, hex, min, max, symbols }; table built from OPCODES
│  ├─ devices/           PURE board parts (no DOM)
│  │  ├─ board.ts        attachBoard(cpu): wires LCD + buzzer to onPortWrite
│  │  ├─ lcd.ts          HD44780 16x2 subset
│  │  ├─ sevenseg.ts     7-segment decoding
│  │  ├─ buzzer.ts       frequency estimate from P3.5 toggles
│  │  └─ index.ts
│  ├─ lessons/           PURE lesson engine (no DOM)
│  │  ├─ types.ts        Lesson, RunPlan, RunResult, CheckResult
│  │  ├─ lessons.ts      the 8 lessons with checks
│  │  ├─ runner.ts       runLesson, checkLesson, MAX_CYCLES_CAP
│  │  └─ index.ts
│  ├─ ai/                Ghost helper (no DOM; fetch only in client.ts)
│  │  ├─ buildPrompt.ts  pure prompt from snapshots
│  │  ├─ offline.ts      rule-based fallback answer
│  │  ├─ client.ts       askGhost (timeout, fallback), aiAvailable
│  │  └─ index.ts
│  ├─ ui/                DOM and CSS (the only place with DOM code, plus main.ts)
│  │  ├─ controller.ts   UiController: owns the Cpu, run loop, status, RX queue
│  │  ├─ chipmap.ts      PURE: block activity and DIP-40 pin layout
│  │  ├─ diff.ts         PURE: diffSnapshots
│  │  ├─ explain.ts      PURE: plain-English instruction explanations
│  │  ├─ format.ts       speeds, elapsed time, stop-reason text
│  │  ├─ examples.ts     loads examples/ with ?raw imports, assembles them
│  │  ├─ lessonsUi.ts    lesson picker and editor lesson box
│  │  ├─ ghostUi.ts      "Ask the Ghost" bubble
│  │  ├─ dom.ts, panel.ts   helpers and the Panel interface
│  │  ├─ theme.css       palette, CRT effects, panels, chip, board, lessons, ghost
│  │  └─ panels/
│  │     ├─ code.ts      Machine / Assembly / C / side-by-side tabs, breakpoints
│  │     ├─ inspectors.ts   registers, banks, RAM, SFRs, timers, ports
│  │     ├─ console.ts   serial terminal (also exports formatTxByte, parseRxInput)
│  │     ├─ narrator.ts  plain-English NEXT / JUST RAN strip
│  │     ├─ chip.ts      CSS-3D chip
│  │     └─ board.ts     breadboard panel and Web Audio
│  └─ main.ts            Vite entry; wires ui, core, board, lessons, ghost
├─ tests/                Vitest; folders mirror the source folders
│  ├─ core/              opcodes, instructions, peripherals, HEX, golden, smoke (+ helpers.ts)
│  ├─ asm/               assembler.test.ts, examples.test.ts
│  ├─ devices/           devices.test.ts (LCD, 7-segment, buzzer, board examples)
│  ├─ lessons/           lessons.test.ts, runner.test.ts
│  ├─ ai/                buildPrompt, offline, client, function (+ helpers.ts)
│  ├─ mcp/               mcp.test.ts, integration.test.ts
│  ├─ ui/                chipmap, diff, explain
│  └─ pbt/               pbt.test.ts (fast-check properties)
├─ index.html
├─ package.json, tsconfig.json, vite.config.ts
└─ README.md
```

## Conventions
- Test files: `tests/<area>/<module>.test.ts`, one `describe` per feature or opcode group. Properties go in `tests/pbt/`.
- Use hex in code and tests: `0x90`, never `144`, for SFR addresses and opcodes.
- SFR names follow Intel naming in UPPERCASE (`ACC`, `PSW`, `TMOD`, `SCON`, `SBUF`, …).
- Imports inside a folder are relative. Allowed cross-folder imports:
  - `src/asm` -> `src/core/index.ts`;
  - `src/devices` -> `src/core/index.ts`;
  - `src/lessons` -> `src/asm/assembler.ts`, `src/core/index.ts`;
  - `src/ai` -> `src/core/index.ts`, `src/ui/diff.ts`, `src/ui/explain.ts`;
  - `src/ui` -> `src/core/index.ts`, `src/asm`, `src/devices/index.ts`, `src/lessons/index.ts`, `src/ai/index.ts`;
  - `mcp` -> `src/core/index.ts`, `src/asm/assembler.ts`.
  - Nothing in `src/core` imports from another `src/` folder.
- Every spec lives in `.kiro/specs/<name>/` with `requirements.md` (EARS criteria, "Property:" lines for criteria covered by property tests), `design.md` and `tasks.md` (checkboxes with `_Requirements: x.y_`). Tick a task only when the code and its test exist.
- New examples follow `.kiro/steering/examples.md`.
