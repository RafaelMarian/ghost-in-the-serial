---
inclusion: always
---

# Tech stack and constraints

## Stack
- **Language:** TypeScript with `strict: true` everywhere (also `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`).
- **Build/dev server:** Vite (vanilla-ts; no UI framework). Plain DOM plus CSS is enough for the panels. Add a framework only if a spec task says so. `vite.config.ts` uses `base: './'`, so `dist/` works from any sub-path.
- **Tests:** Vitest in the Node environment (no DOM) with `include: ['tests/**/*.test.ts']`, and **fast-check** for property-based tests.
- **Runtime target:** evergreen browsers. Static hosting (GitHub Pages / Netlify / Vercel).
- **Optional backend:** a single Netlify function, `netlify/functions/explain.mts`, that proxies AI requests so no API key reaches the browser. The app must work fully without it.
- **MCP server:** hand-rolled stdio JSON-RPC in `mcp/`, bundled by Vite (`npm run build:mcp`) into `mcp-dist/server.js`, which is committed.
- **Node:** current LTS. Use `npm`, not yarn/pnpm, to keep Windows setup simple.

## Dependencies
- **Runtime dependencies: none.** The shipped page, the MCP server and the function use only the platform.
- **Dev dependencies:** `typescript`, `vite`, `vitest`, `@types/node` and **`fast-check`** (added for property-based tests; see Testing rules).
- Add no other dependency (no jsdom, no UI library, no MCP SDK, no audio or 3D library) without a note in this file and a spec task that needs it.
- Scripts: `npm run dev`, `build` (typecheck then Vite build), `test` (`vitest run`), `test:watch`, `typecheck`, `build:mcp`, `preview`.

## Windows / PowerShell
- The development machine is Windows with PowerShell. Run `npm.cmd` and `npx.cmd` (not `npm` and `npx`) when a script policy blocks `.ps1` shims, for example `npm.cmd test` and `npx.cmd vitest run tests/pbt`.
- Do not use `&&` chains from older PowerShell versions; run commands separately or with `;`.
- Use `\` or `/` in paths consistently inside commands; use `/` in code, imports and globs.
- Do not use Unix-only tools (`grep`, `sed`, `rm -rf`) in scripts or hooks. Use Node or PowerShell.
- Hook matchers in `.kiro/hooks/*.json` match both separators (`[\\/]`).

## Architecture rules
1. **`src/core/` is a pure TypeScript module.** It has no DOM, `window`, timers or `fetch`, and no imports from `src/ui/`, `src/asm/`, `src/devices/`, `src/lessons/` or `src/ai/`. It must run under Vitest in Node and later in a Web Worker if needed.
2. The UI talks to the core only through the public API in `src/core/index.ts` (`createCpu`, `step`, `run(maxCycles)`, `reset`, `loadHex`, `snapshot`, and peripheral callbacks such as `onSerialTx` and `onPortWrite`).
3. The core is **deterministic**: same program, same inputs and same number of steps always produce the same state. No `Math.random`. The clock is counted in machine cycles, never in wall time.
4. The UI drives time with `requestAnimationFrame`, running N machine cycles per frame according to a speed setting, with a per-frame cycle cap.
5. All bytes are numbers masked with `& 0xFF`, and all 16-bit values with `& 0xFFFF`. Mask at every write.
6. State that the UI or AI reads is exposed as a **plain-object snapshot** (`CpuSnapshot`), never as live internals.
7. **Purity rules for the logic layers.** These folders use no DOM, no `window`/`document`, no `localStorage`, no timers and no `Math.random`:
   - `src/core/` (imports nothing outside itself);
   - `src/asm/` (imports only `src/core/index.ts`);
   - `src/devices/` (imports only `src/core/index.ts` types and itself);
   - `src/lessons/` (imports only `src/asm/` and `src/core/index.ts`);
   - `src/ai/` (imports `src/core/index.ts` and the pure helpers `src/ui/diff.ts` and `src/ui/explain.ts`; its only side effect is `fetch` in `client.ts`, and `fetch` is injectable as `fetchImpl` for tests).
8. DOM code lives in `src/ui/` and `src/main.ts` only. DOM modules receive storage, `fetch` and similar capabilities from `main.ts`, so the logic can be replaced in tests.
9. `netlify/functions/explain.mts` is standalone: no imports from `src/`. It exports `createHandler(deps)` with injectable `env`, `fetchImpl` and `now` for tests, and never logs or echoes keys or prompts.
10. `mcp/protocol.ts` and `mcp/tools.ts` do no stdio; only `mcp/server.ts` reads stdin and writes stdout. stdout carries protocol messages only; logs go to stderr.
11. **The assembler derives its instruction table from `OPCODES` in `src/core/opcodes.ts`.** Never add a second hand-written opcode table.

## Testing rules
- Write tests first for every opcode group. Each test sets up state, executes one instruction and asserts registers, memory, flags, PC and cycles.
- **Pure logic gets a property test where an invariant exists.** If a function has a round trip, a reference model, a bound or a "never throws" rule, add a fast-check property in `tests/pbt/` (or next to its unit tests) in addition to the example tests. Examples today: assembler/disassembler round trip over all 255 opcodes, HEX round trip, ALU flags against a bit-level reference, DA A, MUL/DIV, PSW parity, determinism, PUSH/POP. Say in the spec's requirements which criteria a property covers ("Property: ...").
- Keep golden tests for the examples. The three `examples/*.hex` files were cross-checked in the SDCC ucsim simulator and with SDCC's assembler; see `examples/README.md`. Every other example has a test that runs it in the emulator and asserts the visible result (serial text, port values or board devices).
- Test folders mirror the source folders: `tests/core`, `tests/asm`, `tests/devices`, `tests/lessons`, `tests/ai`, `tests/mcp`, `tests/ui`, and `tests/pbt` for properties.
- The MCP integration test spawns the built bundle and is skipped when `mcp-dist/server.js` is missing.
- Tests never use the network or a real API key.
- `npm.cmd test` must pass before a task is marked done.

## Hooks (in `.kiro/hooks/`)
Save and task hooks keep the checks close to the code: core tests on core edits; property tests on edits in `src/core` or `src/asm`; example, device and MCP tests on example edits; lesson tests on lesson edits; an MCP rebuild on edits in `mcp`, `src/core` or `src/asm`; a new-example checklist; a test-first reminder before spec tasks and a full test run after them.

## Code style
- Use named exports with no default exports (exception: the Netlify function's default handler, which Netlify requires). Keep files small and focused.
- Use `const enum` or plain `as const` objects for SFR addresses.
- Keep the opcode table data-driven: one table entry per opcode (mnemonic, bytes, cycles, handler).
- Comments explain why, in plain English. Example programs and lesson text are written for beginners.
