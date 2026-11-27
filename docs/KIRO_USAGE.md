# How Kiro was used to build Ghost in the Serial

Draft for the Devpost "how did you use Kiro" write-up. Edit it into your own words before submitting; the judges value original writing.

## Strategy in one paragraph

The project started spec-first: steering files fixed the rules (pure, deterministic emulator core; tests first; no runtime dependencies), and the `emulator-core` spec drove the first implementation task by task, with the 255-entry opcode table and the reset values written down before any code. Once the core was trustworthy, the work switched to faster, conversational ("vibe") development for the UI and new features, with Kiro running five independent work streams in parallel through sub-agents. Every one of those features was then written up as its own spec, so the `.kiro/specs` folder describes the product as it really is, including the honest list of open tasks. Hooks kept everything green while files changed, property-based tests caught a real bug, and an MCP server turned the emulator into a tool Kiro itself can use.

## Specs (9)

| Spec | Role |
|---|---|
| `emulator-core` | The original spec: requirements in EARS form, a design with the full opcode table (bytes and cycles cross-checked against SDCC), and 18 tasks. Implemented test-first. |
| `retro-ui` | CRT theme, controller, panels, keyboard, accessibility. |
| `ai-helper` | Started as a stub ("never invent state"); rewritten once implemented (offline ghost, Bedrock proxy, rate limit). |
| `assembler`, `haunted-breadboard`, `lessons`, `chip-xray`, `mcp-server`, `beginner-experience` | Written after the features were built, from the actual code, with "Property:" lines marking criteria covered by property-based tests and open tasks left unticked. |

**Spec-driven vs vibe coding.** The spec paid off most where precision matters: the opcode table, flag rules (ADD/SUBB carry, auxiliary carry and overflow), reset state and timing (the UART's 960-cycle frame, the 130,823-cycle blink period). With those written down, the core passed its golden tests against a reference simulator on the first full run, and the only two failures were in the tests themselves. Vibe coding was faster for visual work (the 3D chip, the breadboard), where the requirements were discovered by looking at the result. Writing the specs afterwards still found two real gaps: reset did not power-cycle the LCD and buzzer, and LCD warnings were not shown. Both are fixed.

## Steering (4 files)

- `product.md`: audience (students, hobbyists, judges with 60 seconds), features, non-goals, success criteria.
- `tech.md`: the rules that shaped every response. The most useful ones were "src/core is pure (no DOM, no timers, no randomness)", "mask every byte and word", "tests first", "no new dependency without a note", and a Windows note (use `npm.cmd` in PowerShell).
- `structure.md`: the real tree and naming conventions (hex literals, Intel SFR names, one describe per opcode group).
- `examples.md` (`inclusion: fileMatch` on `examples/*`): conventions for example programs, loaded only when an example is touched.

The determinism rule made both the golden tests and the lessons checker possible: the same program always produces the same snapshot, so a lesson can be judged by running it.

## Hooks (9)

| Hook | Trigger | What it does |
|---|---|---|
| Run core tests on save | PostFileSave `src|tests/core` | `npm test` |
| Test-first reminder | PreTaskExec | Reminds the agent to write failing tests first and check bytes/cycles against the design |
| Run all tests after spec tasks | PostTaskExec | `npm test` |
| Property tests after core or assembler edits | PostFileSave `src/(core|asm)` | fast-check suite |
| Re-test example programs | PostFileSave `examples/*.asm|json` | assembler, device and MCP tests |
| Re-check lessons | PostFileSave `src|tests/lessons` | every lesson: solution passes, starter fails |
| Rebuild the MCP server | PostFileSave `mcp|src/core|src/asm` | keeps `mcp-dist/server.js` in sync with the emulator |
| New example checklist | PostFileCreate `examples/*.asm` | agent prompt: wiring header, C version, story, golden test |
| Protect the golden HEX files | PreToolUse on write tools | a script returns `permissionDecision: "ask"` before anything writes to the three HEX images verified in ucsim |

## MCP: Kiro can run the chip it is programming

`mcp/` is a dependency-free stdio JSON-RPC server (`ghost-8051`) with six tools: `assemble_8051`, `run_8051` (with serial input, pin levels and breakpoints), `trace_8051`, `disassemble_8051`, `list_examples`, `get_example`. With it registered, Kiro can write an 8051 routine, assemble it, run it with simulated serial input or a pressed button, and read the result, instead of guessing whether assembly code works. The server is covered by unit tests and an integration test that spawns the built binary.

## Property-based testing (fast-check)

`tests/pbt/pbt.test.ts` checks invariants over thousands of random cases:
- **assembler ⇄ disassembler round trip over all 255 opcodes** at random addresses with random operands;
- ADD/ADDC/SUBB against an independent bit-by-bit carry reference (CY, AC, OV);
- DA A as packed-BCD addition; MUL/DIV identities including divide by zero;
- parity always equals the parity of A; determinism; PUSH/POP; Intel HEX round trip with checksums.

**It found a bug the unit tests missed:** for bit addresses in unnamed SFR bytes (e.g. C0h-C7h) the disassembler printed `C0h.0`, which an assembler reads as a symbol name, not a number. The counterexample was `JBC C0h.0,0203h`; the fix prints `0C0h.0`.

## Parallel sub-agents

After the core and UI were stable, five features were built at the same time by sub-agents, each owning its own folders so they could not collide: property tests, the MCP server, the lessons engine, the breadboard device models, and the AI proxy. Each came back with its own tests passing; integration and the UI were done afterwards, and the full suite (213 tests) passed on the first combined run.

## What was not used

Kiro powers were not used.

## Numbers

13 example programs (each with a C version), 8 lessons, 9 specs, 4 steering files, 9 hooks, 213 automated tests (21 files), 0 runtime dependencies.
