// Pure JSON-RPC 2.0 / MCP message handling. No I/O.

import { TOOLS, callTool } from './tools';

export const SERVER_INFO = { name: 'ghost-in-the-serial', version: '0.1.0' } as const;
export const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

export const INSTRUCTIONS =
  'Tools for Intel 8051 firmware development on the Ghost in the Serial emulator: assemble_8051 assembles source to Intel HEX, ' +
  'run_8051 runs a program (with optional serial input, pin levels and breakpoints) and reports serial output, registers, ports and timers, ' +
  'trace_8051 steps through instructions and shows what each one changed, disassemble_8051 lists code, and list_examples/get_example ' +
  'read the bundled example programs. Use them to assemble, run and check 8051 code while writing it.';

type Id = string | number | null;

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: Id;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

const ok = (id: Id, result: unknown): JsonRpcResponse => ({ jsonrpc: '2.0', id, result });
const err = (id: Id, code: number, message: string): JsonRpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });

/** Handle one parsed message. Returns null for notifications. */
export function handleMessage(msg: unknown): JsonRpcResponse | null {
  if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) {
    return err(null, -32600, 'Invalid Request');
  }
  const m = msg as Record<string, unknown>;
  const hasId = 'id' in m && m['id'] !== undefined;
  const id = (hasId ? m['id'] : null) as Id;
  if (typeof m['method'] !== 'string') {
    // A response or malformed message: nothing to answer unless it had an id.
    return hasId && !('result' in m) && !('error' in m) ? err(id, -32600, 'Invalid Request') : null;
  }
  if (!hasId) return null; // notification
  const params = (typeof m['params'] === 'object' && m['params'] !== null ? m['params'] : {}) as Record<string, unknown>;

  switch (m['method']) {
    case 'initialize': {
      const pv = typeof params['protocolVersion'] === 'string' ? params['protocolVersion'] : DEFAULT_PROTOCOL_VERSION;
      return ok(id, {
        protocolVersion: pv,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const name = params['name'];
      if (typeof name !== 'string') return err(id, -32602, "Invalid params: 'name' is required");
      const r = callTool(name, params['arguments']);
      if (r === null) return err(id, -32602, `Unknown tool: ${name}`);
      return ok(id, { content: [{ type: 'text', text: r.text }], ...(r.isError ? { isError: true } : {}) });
    }
    default:
      return err(id, -32601, `Method not found: ${m['method']}`);
  }
}

/** Handle one raw line of input. Returns the serialized response line, or null for nothing to send. */
export function handleLine(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed === '') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return JSON.stringify(err(null, -32700, 'Parse error'));
  }
  if (Array.isArray(parsed)) {
    const responses = parsed.map(handleMessage).filter((r): r is JsonRpcResponse => r !== null);
    return responses.length ? JSON.stringify(responses) : null;
  }
  const r = handleMessage(parsed);
  return r ? JSON.stringify(r) : null;
}
