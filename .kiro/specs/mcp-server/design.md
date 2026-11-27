# Design Document: MCP Server

## Overview

Three small files, layered so the logic is testable without a process:

```mermaid
flowchart LR
  KIRO["Kiro (MCP client)"] -- "stdin: one JSON-RPC message per line" --> SRV["mcp/server.ts (stdio)"]
  SRV -- "handleLine(line)" --> PROTO["mcp/protocol.ts (pure)"]
  PROTO -- "callTool(name, args)" --> TOOLS["mcp/tools.ts"]
  TOOLS --> ASM["src/asm/assembler.ts"]
  TOOLS --> CORE["src/core/index.ts (createCpu, SFR_NAMES, hex8)"]
  TOOLS --> EX["examples/index.json + *.asm, *.c"]
  SRV -- "stdout: one response per line" --> KIRO
  SRV -. "stderr: logs" .-> LOG["(not protocol)"]
```

The whole server is bundled into one file by Vite (`mcp-dist/server.js`), so it runs with `node mcp-dist/server.js` and nothing else.

## Module sketch

```ts
// mcp/protocol.ts
export const SERVER_INFO: { name: 'ghost-in-the-serial'; version: '0.1.0' };
export const DEFAULT_PROTOCOL_VERSION = '2025-06-18';
export const INSTRUCTIONS: string;
export interface JsonRpcResponse { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string; data?: unknown } }
export function handleMessage(msg: unknown): JsonRpcResponse | null;   // null = notification
export function handleLine(line: string): string | null;               // parses, handles batches, serialises

// mcp/tools.ts
export interface ToolResult { text: string; isError?: boolean }
export interface ToolDef { name: string; description: string; inputSchema: Record<string, unknown>; run(args: Record<string, unknown>): ToolResult }
export const TOOLS: ToolDef[];                                          // six tools, fixed order
export function callTool(name: string, args: unknown): ToolResult | null; // null = unknown tool
export function examplesDir(): string;                                  // <this file>/../examples

// mcp/server.ts: no exports. Reads stdin, calls handleLine, writes stdout.
```

## Protocol handling

`handleMessage(msg)`:

| Input | Output |
|---|---|
| not an object, or an array | error -32600 `Invalid Request` (arrays are split into a batch by `handleLine` first) |
| `method` is not a string | error -32600 if it has an id and is not a response; otherwise nothing |
| no `id` | `null` (notification) |
| `initialize` | `{ protocolVersion, capabilities: { tools: {} }, serverInfo, instructions }` |
| `ping` | `{}` |
| `tools/list` | `{ tools: [{ name, description, inputSchema }] }` |
| `tools/call` | `{ content: [{ type: 'text', text }], isError? }`, error -32602 for a missing or unknown name |
| other | error -32601 `Method not found: <method>` |

`handleLine(line)`: trims; empty gives `null`; `JSON.parse` failure gives -32700; an array becomes an array of responses (or `null` when empty); otherwise one response line.

`server.ts` accumulates stdin chunks in a buffer, splits at `\n`, and writes `handleLine(...) + '\n'` to stdout when it is not `null`. On `end` it handles the remaining buffer. At start-up it warns on stderr if `examples/index.json` cannot be found.

## Tools

All tools return text that is useful to a person and ends with a fenced ```json block with the same data, so a model can read either part. Input helpers (`optString`, `reqString`, `optInt` with an optional "cap instead of fail") throw `ToolError`, which `callTool` turns into `{ text: 'Error: ...', isError: true }`. Anything else becomes `Internal error: ...`.

| Tool | Arguments | Notes |
|---|---|---|
| `assemble_8051` | `source` | uses `assemble()`; error result when `!ok` |
| `run_8051` | `source` or `hex`; `maxCycles` (1..5,000,000, capped), `serialInput`, `pins`, `breakpoints` | `loadProgram()` assembles or loads; applies pins; subscribes `onSerialTx` and `onPortWrite`; loop in slices of 200 cycles while input remains, otherwise one slice up to the budget; checks the breakpoint before each slice |
| `trace_8051` | `source` or `hex`; `steps` (1..500, capped) | `cpu.step()` per row; `diffSnapshots` (local helper) lists changed bank registers, RAM, SFRs; timer counters 8Ah-8Dh and SBUF (99h) handled specially |
| `disassemble_8051` | `source` or `hex`; `start` 0..65535; `count` 1..500 (capped) | `cpu.disassemble(addr)` repeatedly |
| `list_examples` | none | reads `examples/index.json` |
| `get_example` | `id` | finds the entry in the index; reads its `asm` and `c` files |

`loadProgram(args)` enforces "exactly one of source or hex", creates a fresh `Cpu` per call (the server keeps no state between calls), and converts assembler and HEX errors into `ToolError` messages with line numbers.

## Build and deployment

- Script: `npm run build:mcp` = `vite build --ssr mcp/server.ts --outDir mcp-dist --emptyOutDir`. Vite bundles TypeScript sources from `mcp/`, `src/core/` and `src/asm/` into `mcp-dist/server.js` (an ES module, because `package.json` has `"type": "module"`).
- `mcp-dist/server.js` is committed (about 70 KB). `mcp-dist/.gitkeep` keeps the folder when the bundle is absent.
- `examplesDir()` uses `import.meta.url`, so it finds `examples/` from both `mcp/` and `mcp-dist/` (one level up).
- Hook `.kiro/hooks/rebuild-mcp-server.json` runs `npm run build:mcp` after saving a file in `mcp/`, `src/core/` or `src/asm/`, so the bundle that Kiro runs never lags behind the emulator.

## Workspace configuration (done by the user)

`.kiro/settings/mcp.json` is a per-workspace file that Kiro reads to start MCP servers. It does not exist in the repository, and the spec work does not create it. A user (or a person setting up the demo) creates it:

```json
{
  "mcpServers": {
    "ghost-8051": {
      "command": "node",
      "args": ["mcp-dist/server.js"],
      "disabled": false,
      "autoApprove": ["list_examples", "get_example", "disassemble_8051", "assemble_8051"]
    }
  }
}
```

`run_8051` and `trace_8051` are left out of `autoApprove` on purpose, so Kiro asks before it executes a program. If the server cannot be found because Kiro does not start it in the workspace folder, put the absolute path of `mcp-dist/server.js` in `args`. After saving the file, check Kiro's MCP server panel for "ghost-8051" and its six tools.

## Error handling

| Situation | Behaviour |
|---|---|
| bad JSON line | `{"error":{"code":-32700,"message":"Parse error"}}` |
| unknown method | `-32601` |
| unknown tool or missing `name` | `-32602` |
| bad arguments (type, range, both/neither of source and hex) | normal result, `isError: true`, `Error: ...` |
| assembly error in `source` | `isError: true`, `line N: message` per error |
| invalid HEX | `isError: true`, `could not load HEX: ...` |
| missing `examples/` | stderr warning at start, `isError` result from the two example tools |
| unexpected exception | `isError: true`, `Internal error: ...`; the process stays up |

## Testing strategy

| File | Covers |
|---|---|
| `tests/mcp/mcp.test.ts` | protocol (initialize with echoed and default version, ping, tools/list names and schemas, unknown method, notifications, bad JSON, unknown tool) and every tool (assemble ok and errors, input validation, examples, run on `uart_boo` and `echo`, hex input and pins, breakpoints and port-write totals, trace, disassemble) |
| `tests/mcp/integration.test.ts` | spawns `mcp-dist/server.js` with `process.execPath`, sends four messages in two chunks, expects three responses, six tools and `uart_boo` in `list_examples`; skipped with a warning when the bundle is missing |
| `.kiro/hooks/examples-on-save.json` | runs `tests/mcp` together with the example and device tests when an example changes |
| Property test | open task 5 |

## Known limits

- Only the `tools` capability is implemented (no resources, prompts, sampling, progress or cancellation).
- No state between calls: each call builds a new CPU. There is no "step the program I loaded earlier" tool.
- The protocol version is echoed, not negotiated against a list of supported versions.
