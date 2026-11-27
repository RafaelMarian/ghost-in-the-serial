// MCP stdio server entry. stdout carries ONLY protocol messages; logs go to stderr.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { handleLine } from './protocol';
import { examplesDir } from './tools';

const dir = examplesDir();
if (!existsSync(join(dir, 'index.json'))) {
  process.stderr.write(`[ghost-8051] WARNING: examples folder not found at ${dir}. list_examples/get_example will fail.\n`);
}
process.stderr.write('[ghost-8051] MCP server ready (stdio)\n');

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk: string) => {
  buffer += chunk;
  let nl: number;
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl);
    buffer = buffer.slice(nl + 1);
    const out = handleLine(line);
    if (out !== null) process.stdout.write(out + '\n');
  }
});
process.stdin.on('end', () => {
  const out = handleLine(buffer);
  buffer = '';
  if (out !== null) process.stdout.write(out + '\n');
});
