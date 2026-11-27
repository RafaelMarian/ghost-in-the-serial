import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCpu, RESET } from '../../src/core/index';

describe('skeleton smoke test', () => {
  it('creates a CPU placeholder with reset PC and SP', () => {
    const snap = createCpu().snapshot();
    expect(snap.pc).toBe(RESET.PC);
    expect(snap.sp).toBe(0x07);
  });

  it('example HEX files have valid Intel HEX checksums', () => {
    for (const name of ['blink_p1', 'counter_p2', 'uart_boo']) {
      const text = readFileSync(`examples/${name}.hex`, 'utf8');
      for (const line of text.split(/\r?\n/).filter(Boolean)) {
        expect(line.startsWith(':')).toBe(true);
        const bytes = line.slice(1).match(/../g)!.map((h) => parseInt(h, 16));
        const sum = bytes.reduce((s, b) => s + b, 0) & 0xff;
        expect(sum).toBe(0);
      }
    }
  });
});
