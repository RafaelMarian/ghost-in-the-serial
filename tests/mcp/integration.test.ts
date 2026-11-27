import { describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const built = resolve(__dirname, '../../mcp-dist/server.js');

describe.skipIf(!existsSync(built))('mcp-dist/server.js over stdio', () => {
  it('answers initialize, tools/list and tools/call', async () => {
    const child = spawn(process.execPath, [built], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (c: string) => (out += c));
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_examples', arguments: {} } },
    ].map((m) => JSON.stringify(m)).join('\n');
    // Send in two odd-sized chunks to exercise partial-line handling.
    child.stdin.write(msgs.slice(0, 50));
    child.stdin.write(msgs.slice(50) + '\n');
    child.stdin.end();
    await new Promise<void>((res) => child.on('close', () => res()));
    const lines = out.split('\n').filter((l) => l.trim() !== '').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(3);
    expect(lines[0].result.serverInfo.name).toBe('ghost-in-the-serial');
    expect(lines[1].result.tools).toHaveLength(6);
    expect(lines[2].result.content[0].text).toContain('uart_boo');
  }, 20000);
});

if (!existsSync(built)) {
  console.warn('SKIPPED integration test: run `npm run build:mcp` first (mcp-dist/server.js missing)');
}
