# 👻 Ghost in the Serial

**A haunted, zero-install Intel 8051 lab in your browser.** The 8051 (Intel, 1980) is the chip that taught a generation of engineers and still ships inside remote controls, washing machines and toys. Ghost in the Serial brings it back to life: watch it think one instruction at a time, wire it to candles, a digit, an LCD, buttons and a buzzer, learn to program it with guided lessons, and ask the resident Ghost what just happened.

**Kiroween 2026 · Category: Resurrection** · built with Kiro (specs, steering, hooks, MCP, property-based tests).

## What you can do

| | |
|---|---|
| **Watch the chip think** | Step or run 13 example programs. A narrator explains every instruction in plain English; changed values flash red; a 3D x-ray of the chip lights the blocks and pins the code is using. |
| **Play with real-looking hardware** | The haunted breadboard: 8 candles on P1, a 7-segment digit on P2, a 16×2 LCD (custom ghost character included), push buttons A/B and a buzzer you can actually hear. |
| **Learn by doing** | 8 lessons for complete beginners ("Light the lantern" → "Timer heartbeat"). Edit a few lines, press **Check**, and the emulator runs your code and tells you what went wrong. |
| **Write your own code** | An in-browser 8051 assembler with line-numbered errors; programs are saved locally and can be downloaded as Intel HEX. Every example also has a C version to read next to the assembly. |
| **Talk to it** | A serial terminal (text or hex view, line endings, raw hex input) for the echo, shout and "Who goes there?" examples. |
| **Ask the Ghost** | A plain-English explanation of the last step or the whole program, grounded only in the emulator state. Uses Amazon Bedrock when configured, and a built-in offline ghost otherwise. |
| **Let Kiro drive it** | An MCP server (`ghost-8051`) lets an AI agent assemble, run, trace and disassemble 8051 firmware while it writes code. |

## Quick start (Windows)

1. Install **Node.js LTS** from https://nodejs.org (keep "Add to PATH" checked), then open a new PowerShell.
2. In the project folder:
   ```powershell
   npm.cmd install
   npm.cmd test          # 210+ tests: core, assembler, devices, lessons, AI, MCP, property-based
   npm.cmd run dev       # http://localhost:5173
   ```
   PowerShell may block `npm.ps1`; the `.cmd` variants always work. Alternatively run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm test` | Vitest, run once (used by the hooks and CI) |
| `npm run build` | Type-check, then build the static site into `dist/` |
| `npm run build:mcp` | Build the MCP server into `mcp-dist/server.js` |
| `npm run preview` | Serve `dist/` locally |

## Deploy

**Netlify (recommended, enables the AI Ghost):** connect the repo; `netlify.toml` already sets `npm run build`, publish `dist`, and the `/api/explain` function. Add the Bedrock variables from [docs/AI_SETUP.md](docs/AI_SETUP.md). Without them the site still works with the offline Ghost.

**Any static host (GitHub Pages, Vercel, S3):** upload `dist/`. Everything except the AI proxy works; the Ghost falls back to offline mode. `vite.config.ts` uses `base: './'`, so it works from a sub-path.

## The MCP server

`mcp-dist/server.js` is committed, so a clone works without building. Register it in `.kiro/settings/mcp.json`:

```json
{ "mcpServers": { "ghost-8051": { "command": "node", "args": ["mcp-dist/server.js"], "disabled": false,
  "autoApprove": ["list_examples", "get_example", "disassemble_8051", "assemble_8051"] } } }
```

Tools: `assemble_8051`, `run_8051`, `trace_8051`, `disassemble_8051`, `list_examples`, `get_example`. See [mcp/README.md](mcp/README.md).

## How it is built

```
src/core/      pure 8051 emulator: 255 opcodes, timers 0/1 (modes 0-3), UART mode 1, interrupts, Intel HEX
src/asm/       two-pass assembler sharing the emulator's opcode table
src/devices/   breadboard models: HD44780 LCD, 7-segment decoder, buzzer frequency meter
src/lessons/   lesson content + a deterministic runner/checker
src/ai/        prompt builder, offline ghost, client with timeout and fallback
src/ui/        DOM panels, CRT theme, chip x-ray, narrator, lessons UI, Ghost bubble
mcp/           hand-rolled stdio MCP server (no dependencies)
netlify/       serverless AI proxy (Bedrock Converse or OpenAI-compatible)
examples/      13 programs: .asm + .c (+ 3 HEX images verified in SDCC ucsim)
tests/         core, asm, ui, devices, lessons, ai, mcp, pbt (fast-check)
.kiro/         9 specs, 4 steering files, 9 hooks
```

No runtime dependencies. Dev dependencies: TypeScript, Vite, Vitest, fast-check.

**Correctness:** the three original HEX images were cross-checked in SDCC's `ucsim` (`uart_boo` prints exactly `BOO!\r\n`; `blink_p1` toggles every 130,823 machine cycles), and the golden tests assert the same numbers. The assembler reproduces those HEX files byte for byte, and a property test reassembles the disassembly of all 255 opcodes.

How Kiro was used is described in [docs/KIRO_USAGE.md](docs/KIRO_USAGE.md).

## License

MIT, see [LICENSE](LICENSE).
