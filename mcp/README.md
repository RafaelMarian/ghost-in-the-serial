# Ghost in the Serial: MCP server

An MCP server (stdio, JSON-RPC 2.0, no dependencies) that lets Kiro assemble, run and inspect 8051 firmware while it writes code.

## Setup

The built server is committed at `mcp-dist/server.js`, so a fresh clone works with `node` alone. To rebuild after changing `mcp/` or `src/`:

```
npm run build:mcp
```

Register it in `.kiro/settings/mcp.json` (workspace) with:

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

Kiro's docs do not state the launch directory. If the server cannot find `mcp-dist/server.js`, use an absolute path in `args`. The server finds `examples/` relative to its own file, and writes a warning to stderr if it is missing.

## Tools

| Tool | Inputs | Output |
| --- | --- | --- |
| `assemble_8051` | `source` | ok/errors with line numbers, byte size, address range, Intel HEX |
| `run_8051` | `source` or `hex`; `maxCycles` (default 200000, cap 5000000); `serialInput`; `pins` (`{p0..p3}`); `breakpoints` | stop reason, cycles, serial out (text + hex), PC/A/B/SP/DPTR/PSW flags, R0-R7, P0-P3, timers, warnings, last port writes |
| `trace_8051` | `source` or `hex`; `steps` (default 30, cap 500) | one line per instruction: address, disassembly, changes |
| `disassemble_8051` | `source` or `hex`; `start` (default 0); `count` (default 20) | address, bytes, text |
| `list_examples` | none | bundled examples |
| `get_example` | `id` | the example's `.asm` and `.c` |

Every result is readable text followed by a fenced `json` block. Failures return `isError: true`.

`serialInput` is fed one byte at a time whenever the program has REN=1 and RI=0. `pins` sets external pin levels, for example `{ "p3": 251 }` holds P3.2 low. Trace output omits the timer counter registers (TL0, TH0, TL1, TH1), which change every cycle.

## Example prompts

- "Assemble this routine and tell me if there are errors."
- "Run examples/echo with serialInput `hi\r` and show what comes back."
- "Trace the first 20 instructions of my program and explain why A ends up as 0."
- "Run it with P3.2 held low and check that P1.0 goes high."
- "Run until address 0x0020 and show the registers."
