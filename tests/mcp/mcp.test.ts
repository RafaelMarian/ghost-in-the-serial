import { describe, expect, it } from 'vitest';
import { handleLine, handleMessage, type JsonRpcResponse } from '../../mcp/protocol';

let nextId = 1;
function call(name: string, args: Record<string, unknown> = {}): { text: string; isError: boolean } {
  const r = handleMessage({ jsonrpc: '2.0', id: nextId++, method: 'tools/call', params: { name, arguments: args } }) as JsonRpcResponse;
  expect(r.error).toBeUndefined();
  const res = r.result as { content: { type: string; text: string }[]; isError?: boolean };
  return { text: res.content[0]!.text, isError: res.isError === true };
}

function jsonBlock(text: string): any {
  const m = /```json\n([\s\S]*?)\n```/.exec(text);
  expect(m).not.toBeNull();
  return JSON.parse(m![1]!);
}

describe('protocol', () => {
  it('initialize echoes the protocol version', () => {
    const r = handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })!;
    const res = r.result as any;
    expect(res.protocolVersion).toBe('2024-11-05');
    expect(res.capabilities).toEqual({ tools: {} });
    expect(res.serverInfo).toEqual({ name: 'ghost-in-the-serial', version: '0.1.0' });
    expect(typeof res.instructions).toBe('string');
  });

  it('initialize defaults the protocol version', () => {
    const res = handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize' })!.result as any;
    expect(res.protocolVersion).toBe('2025-06-18');
  });

  it('ping returns {}', () => {
    expect(handleMessage({ jsonrpc: '2.0', id: 'a', method: 'ping' })).toEqual({ jsonrpc: '2.0', id: 'a', result: {} });
  });

  it('tools/list lists all six tools', () => {
    const res = handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' })!.result as any;
    expect(res.tools.map((t: any) => t.name)).toEqual([
      'assemble_8051', 'run_8051', 'trace_8051', 'disassemble_8051', 'list_examples', 'get_example',
    ]);
    for (const t of res.tools) expect(t.inputSchema.type).toBe('object');
  });

  it('unknown method gives -32601', () => {
    expect(handleMessage({ jsonrpc: '2.0', id: 3, method: 'nope' })!.error!.code).toBe(-32601);
  });

  it('notifications get no response', () => {
    expect(handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(handleLine('{"jsonrpc":"2.0","method":"notifications/initialized"}')).toBeNull();
  });

  it('bad JSON gives -32700', () => {
    expect(JSON.parse(handleLine('{oops')!).error.code).toBe(-32700);
  });

  it('unknown tool gives a JSON-RPC error', () => {
    const r = handleMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'zzz' } })!;
    expect(r.error!.code).toBe(-32602);
  });
});

describe('tools', () => {
  it('assemble_8051 returns hex and size', () => {
    const r = call('assemble_8051', { source: 'ORG 0\nMOV A,#5\nSJMP $\n' });
    expect(r.isError).toBe(false);
    const j = jsonBlock(r.text);
    expect(j.ok).toBe(true);
    expect(j.bytes).toBe(4);
    expect(j.hex).toContain(':00000001FF');
  });

  it('assemble_8051 reports errors with line numbers', () => {
    const r = call('assemble_8051', { source: 'NOP\nBOGUS A\nSJMP $\n' });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('line 2');
    expect(jsonBlock(r.text).errors[0].line).toBe(2);
  });

  it('validates inputs', () => {
    expect(call('assemble_8051', {}).isError).toBe(true);
    expect(call('run_8051', {}).isError).toBe(true);
    expect(call('run_8051', { source: 'NOP', hex: ':00000001FF' }).isError).toBe(true);
    expect(call('run_8051', { source: 'NOP', maxCycles: 'x' }).isError).toBe(true);
    expect(call('run_8051', { source: 'NOP', pins: { p9: 1 } }).isError).toBe(true);
    expect(call('run_8051', { hex: 'garbage' }).isError).toBe(true);
  });

  it('list_examples and get_example read the examples folder', () => {
    const l = call('list_examples');
    expect(l.isError).toBe(false);
    expect(l.text).toContain('uart_boo');
    const g = call('get_example', { id: 'echo' });
    expect(g.isError).toBe(false);
    expect(jsonBlock(g.text).asm).toContain('SBUF');
    expect(call('get_example', { id: 'nope' }).isError).toBe(true);
  });

  function example(id: string): string {
    return jsonBlock(call('get_example', { id }).text).asm as string;
  }

  it('run_8051 uart_boo prints BOO! and stops at SelfLoop', () => {
    const r = call('run_8051', { source: example('uart_boo') });
    expect(r.isError).toBe(false);
    const j = jsonBlock(r.text);
    expect(j.serialOutput.text).toBe('BOO!\r\n');
    expect(j.stop).toBe('SelfLoop');
  });

  it('run_8051 echo with serialInput', () => {
    const r = call('run_8051', { source: example('echo'), serialInput: 'hi\r', maxCycles: 200000 });
    expect(jsonBlock(r.text).serialOutput.text).toBe('hi\r');
  });

  it('run_8051 accepts hex and pins', () => {
    const r = call('run_8051', { source: example('switch_lamp'), pins: { p3: 0xfb }, maxCycles: 500 });
    expect(jsonBlock(r.text).ports.p1 & 1).toBe(1);
    const asm = jsonBlock(call('assemble_8051', { source: example('uart_boo') }).text);
    const r2 = call('run_8051', { hex: asm.hex });
    expect(jsonBlock(r2.text).serialOutput.text).toBe('BOO!\r\n');
  });

  it('run_8051 honours breakpoints and records port writes', () => {
    const src = 'MOV P1,#1\nMOV P1,#2\nMOV P1,#3\nSJMP $\n';
    const r = call('run_8051', { source: src, breakpoints: [6] });
    const j = jsonBlock(r.text);
    expect(j.stop).toBe('Breakpoint');
    expect(j.pc).toBe(6);
    expect(j.portWrites.total).toBe(2);
  });

  it('trace_8051 shows what changed', () => {
    const r = call('trace_8051', { source: 'MOV A,#5\nMOV R1,A\nSJMP $\n', steps: 5 });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('A=05');
    expect(r.text).toContain('R1=05');
    expect(jsonBlock(r.text).stop).toBe('SelfLoop');
  });

  it('disassemble_8051 lists instructions', () => {
    const r = call('disassemble_8051', { source: 'MOV A,#5\nSJMP $\n', count: 2 });
    const j = jsonBlock(r.text);
    expect(j.lines).toHaveLength(2);
    expect(j.lines[0].text).toContain('MOV');
  });
});
