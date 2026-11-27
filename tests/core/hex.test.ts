import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCpu, HexError } from '../../src/core/index';

function record(addr: number, type: number, data: number[]): string {
  const bytes = [data.length, (addr >> 8) & 0xff, addr & 0xff, type, ...data];
  const sum = bytes.reduce((s, b) => s + b, 0) & 0xff;
  bytes.push((0x100 - sum) & 0xff);
  return ':' + bytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

const EOF = ':00000001FF';

describe('Intel HEX loader', () => {
  it('loads data at the right addresses and reports min/max', () => {
    const cpu = createCpu();
    const range = cpu.loadHex([record(0x0010, 0, [1, 2, 3]), record(0x0100, 0, [9]), EOF].join('\n'));
    expect(range).toEqual({ min: 0x10, max: 0x100 });
  });

  it('rejects a bad checksum, names the line and leaves code memory unchanged', () => {
    const cpu = createCpu();
    const good = record(0x0000, 0, [0x74, 0x55]); // MOV A,#55h
    const bad = record(0x0010, 0, [1, 2]).slice(0, -2) + '00';
    let error: unknown;
    try {
      cpu.loadHex([good, bad, EOF].join('\r\n'));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(HexError);
    expect((error as HexError).line).toBe(2);
    cpu.step(); // code is still all NOPs, so A stays 0
    expect(cpu.snapshot().a).toBe(0);
  });

  it('rejects data beyond the code size', () => {
    const cpu = createCpu({ codeSize: 0x100 });
    expect(() => cpu.loadHex([record(0x00ff, 0, [1, 2]), EOF].join('\n'))).toThrow(HexError);
  });

  it('handles type 04 (extended linear address) only inside the code space', () => {
    const cpu = createCpu();
    expect(() => cpu.loadHex([record(0, 4, [0, 0]), record(0x20, 0, [1]), EOF].join('\n'))).not.toThrow();
    expect(() => cpu.loadHex([record(0, 4, [0, 1]), record(0x20, 0, [1]), EOF].join('\n'))).toThrow(HexError);
  });

  it('accepts all three example files', () => {
    for (const name of ['blink_p1', 'counter_p2', 'uart_boo']) {
      const cpu = createCpu();
      const range = cpu.loadHex(readFileSync(`examples/${name}.hex`, 'utf8'));
      expect(range.min).toBe(0);
      expect(range.max).toBeGreaterThan(0);
    }
  });
});
