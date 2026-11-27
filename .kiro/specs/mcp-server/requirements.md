# Requirements Document: MCP Server

## Introduction

The MCP server lets Kiro (or any MCP client) assemble, run, trace and disassemble 8051 programs on the same emulator the web page uses, so the agent can check the code it writes instead of guessing. It is a small, hand-rolled Model Context Protocol server over stdio: newline-delimited JSON-RPC 2.0, no SDK and no runtime dependency.

Files:
- `mcp/protocol.ts`: pure message handling (`handleMessage`, `handleLine`), no I/O.
- `mcp/tools.ts`: the six tools (`TOOLS`, `callTool`), pure apart from reading the `examples/` folder.
- `mcp/server.ts`: the stdio entry point (reads stdin, writes stdout, logs to stderr).
- `mcp/README.md`: setup and usage.
- `mcp-dist/server.js`: the built, committed bundle (made by `npm run build:mcp`).
- `.kiro/settings/mcp.json`: the workspace registration. **This file is not part of the repository content written by this spec and must be created by the user** (see Requirement 7).

The server reuses `src/core/` and `src/asm/assembler.ts`, so the agent sees exactly the behaviour a user sees in the browser.

Glossary:
- **MCP:** Model Context Protocol, a JSON-RPC based protocol that lets an AI client call tools on a server.
- **Tool result:** `{ content: [{ type: 'text', text }], isError? }`.

## Requirements

### Requirement 1: Transport and protocol

**User Story:** As an MCP client, I want a standard stdio JSON-RPC server, so that Kiro can talk to it with no special code.

#### Acceptance Criteria
1. THE SYSTEM SHALL read newline-delimited JSON from stdin and write one JSON response per line to stdout. stdout SHALL carry protocol messages only. Log lines SHALL go to stderr (`[ghost-8051] MCP server ready (stdio)`).
2. WHEN a line is split across several input chunks, THE SYSTEM SHALL buffer until the newline. WHEN stdin ends, THE SYSTEM SHALL handle any final line without a newline.
3. WHEN `initialize` is received, THE SYSTEM SHALL answer with the client's `protocolVersion` (or `2025-06-18` if none), `capabilities: { tools: {} }`, `serverInfo: { name: "ghost-in-the-serial", version: "0.1.0" }` and a text `instructions` field that describes the tools.
4. WHEN `ping` is received, THE SYSTEM SHALL answer `{}`.
5. WHEN a message has no `id` (a notification such as `notifications/initialized`), THE SYSTEM SHALL send no response.
6. WHEN the line is not valid JSON, THE SYSTEM SHALL answer error `-32700`. WHEN the message is not an object, error `-32600`. WHEN the method is unknown, error `-32601` with the method name.
7. WHEN the input is a JSON array (a batch), THE SYSTEM SHALL answer with an array of the non-empty responses, or nothing if all were notifications.
8. WHEN a blank line is received, THE SYSTEM SHALL ignore it.

### Requirement 2: Tool discovery

**User Story:** As an MCP client, I want to list the tools with their input schemas.

#### Acceptance Criteria
1. WHEN `tools/list` is received, THE SYSTEM SHALL return exactly these six tools in this order, each with `name`, `description` and an `inputSchema` of `type: "object"`: `assemble_8051`, `run_8051`, `trace_8051`, `disassemble_8051`, `list_examples`, `get_example`.
2. THE descriptions SHALL say what the tool returns, in plain English.

### Requirement 3: `assemble_8051`

**User Story:** As an agent, I want to assemble source and see errors with line numbers, so that I can fix my code before I show it to the user.

#### Acceptance Criteria
1. WHEN `source` is given and assembles, THE SYSTEM SHALL return `Assembly OK: <bytes> bytes, address range <min>h-<max>h`, the Intel HEX, and a JSON block `{ ok: true, bytes, min, max, hex }`.
2. WHEN assembly fails, THE SYSTEM SHALL return `isError: true` with every error as `line N: message` and a JSON block `{ ok: false, errors: [{ line, message }] }`.
3. WHEN `source` is missing or blank, THE SYSTEM SHALL return an error result saying `'source' is required and must be a non-empty string`.

### Requirement 4: `run_8051`

**User Story:** As an agent, I want to run a program with optional input and see what it did, so that I can verify its behaviour.

#### Acceptance Criteria
1. THE SYSTEM SHALL accept exactly one of `source` (assembled) or `hex` (Intel HEX). WHEN both or neither are given, THE SYSTEM SHALL return an error result.
2. THE SYSTEM SHALL accept `maxCycles` (integer, default 200,000, capped at 5,000,000), `serialInput` (string), `pins` (an object with keys `p0`-`p3` and integer values 0-255 for external pin levels) and `breakpoints` (array of integers 0-65535). Invalid values SHALL give an error result that names the argument.
3. WHEN `serialInput` is given, THE SYSTEM SHALL feed it one byte at a time, only when SCON.REN is 1 and SCON.RI is 0, in slices of 200 cycles.
4. THE SYSTEM SHALL stop at the cycle budget, at a breakpoint address, at a self-loop (`SJMP $`) or at an illegal opcode, and report which.
5. THE text result SHALL contain: stop reason, cycles, PC and next instruction; serial output as escaped text and as hex bytes (and how many input bytes were consumed); PC, A, B, SP, DPTR, PSW with the set flags, bank; R0-R7; P0-P3; both timers (mode, TH/TL, running, overflow flag); the last 20 port writes with their cycles (and the total); and the emulator warnings.
6. THE JSON block SHALL carry the same data in fields: `stop`, `cycles`, `serialOutput { text, hex }`, `serialInputConsumed`, `pc`, `a`, `b`, `sp`, `dptr`, `psw`, `flags`, `bank`, `registers`, `ports { p0..p3 }`, `timers`, `portWrites { total, last }`, `warnings`.
7. WHEN `hex` is not valid Intel HEX, THE SYSTEM SHALL return an error result "could not load HEX: ..." with the loader message.
8. WHEN assembly of `source` fails, THE SYSTEM SHALL return an error result listing `line N: message` for each error.

### Requirement 5: `trace_8051`, `disassemble_8051`

**User Story:** As an agent, I want to see what each instruction changed and what the code looks like, so that I can explain a bug.

#### Acceptance Criteria
1. WHEN `trace_8051` is called, THE SYSTEM SHALL single-step `steps` instructions (integer, default 30, capped at 500) and print one line per instruction: address, disassembly and what changed (registers by name, RAM cells, SFRs by name, `PSW` with its flags, UART transmitted bytes as `TX 'c'`).
2. THE trace SHALL omit the timer counter registers TL0, TH0, TL1, TH1, which change every cycle, and SHALL say so.
3. WHEN the CPU stops during a trace (self-loop, illegal opcode), THE SYSTEM SHALL end the trace and report the reason in the header and in the JSON block.
4. WHEN `disassemble_8051` is called, THE SYSTEM SHALL list `count` instructions (integer, default 20, capped at 500) from `start` (integer 0-65535, default 0) as `address  bytes  text`, plus a JSON block with the same rows.
5. Both tools SHALL take the same `source` or `hex` program argument as `run_8051`, with the same error rules.

### Requirement 6: Examples

**User Story:** As an agent, I want to read the project's example programs, so that I can write code in the same style.

#### Acceptance Criteria
1. WHEN `list_examples` is called, THE SYSTEM SHALL list every entry of `examples/index.json` as `id: title - description`, plus a JSON block of `{ id, title, description }`.
2. WHEN `get_example` is called with a known `id`, THE SYSTEM SHALL return the `.asm` source, the `.c` source (if any), the title, description and story, and a JSON block with `asm` and `c`.
3. WHEN the `id` is unknown, THE SYSTEM SHALL return an error result that lists the available ids. THE SYSTEM SHALL only read files named in `examples/index.json`, so that an `id` cannot be used to read arbitrary paths.
4. THE SYSTEM SHALL locate `examples/` relative to its own file (one level above `mcp/` or `mcp-dist/`). WHEN `index.json` is missing, THE SYSTEM SHALL write a warning to stderr at start-up and return an error result from the two tools.

### Requirement 7: Build and workspace registration

**User Story:** As a developer, I want the server to run from a fresh clone and to be registered in Kiro with a short config.

#### Acceptance Criteria
1. `npm run build:mcp` SHALL bundle `mcp/server.ts` with Vite in SSR mode into `mcp-dist/server.js` (`vite build --ssr mcp/server.ts --outDir mcp-dist --emptyOutDir`), including the core and assembler, so the server needs only `node`.
2. THE built `mcp-dist/server.js` SHALL be committed, so that a fresh clone works without a build.
3. THE hook `.kiro/hooks/rebuild-mcp-server.json` SHALL rebuild the bundle when a file in `mcp/`, `src/core/` or `src/asm/` is saved.
4. THE workspace registration `.kiro/settings/mcp.json` SHALL be created **by the user**. It is not generated by the build and is not committed by the spec work. THE documentation (`mcp/README.md`) SHALL give this content:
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
5. THE documentation SHALL say that if Kiro does not start the server from the workspace folder, `args` must hold the absolute path to `mcp-dist/server.js`.
6. THE tools that execute programs (`run_8051`, `trace_8051`) SHALL NOT be in `autoApprove` by default; they are bounded (cycle caps) but the user stays in control.

### Requirement 8: Safety and robustness

**User Story:** As a user, I want a tool server that cannot hang, leak or damage anything.

#### Acceptance Criteria
1. THE server SHALL NOT open network connections, write files or run other processes.
2. THE tools SHALL be bounded: `maxCycles` at most 5,000,000, `steps` and `count` at most 500, at most 20 port writes kept for the report.
3. WHEN a tool fails because of bad input, THE SYSTEM SHALL return a normal result with `isError: true` and a message that begins `Error:`. WHEN an unexpected exception happens, THE message SHALL begin `Internal error:`. THE server process SHALL NOT crash.
4. WHEN `arguments` is present but is not an object, THE SYSTEM SHALL return an error result "arguments must be an object".
5. WHEN a tool name is unknown or `name` is missing, THE SYSTEM SHALL return a JSON-RPC error `-32602`.

### Requirement 9: Tests

**User Story:** As the maintainer, I want the protocol and every tool tested, and the built bundle exercised over real stdio.

#### Acceptance Criteria
1. `tests/mcp/mcp.test.ts` SHALL cover: initialize (echoed and default version, capabilities, server info), ping, `tools/list` names and schemas, unknown method, notifications, bad JSON, unknown tool, each tool's success path (`assemble_8051` hex and size and error lines, input validation, `list_examples`/`get_example`, `run_8051` on `uart_boo` giving `BOO!\r\n` and `SelfLoop`, `echo` with `serialInput`, hex and pins, breakpoints and port-write totals, `trace_8051` changes, `disassemble_8051` rows).
2. `tests/mcp/integration.test.ts` SHALL start `mcp-dist/server.js` as a child process, send initialize, a notification, `tools/list` and `tools/call` in two odd-sized chunks, and check three responses (the notification gets none), six tools and that `list_examples` mentions `uart_boo`. WHEN the bundle is not built, the test SHALL be skipped with a console warning.
3. Property (open, see tasks): `handleLine` never throws for any string, and never writes a response for a notification.
