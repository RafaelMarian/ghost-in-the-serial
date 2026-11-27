import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCpu } from '../../src/core/index';

function loaded(name: string) {
  const cpu = createCpu();
  cpu.loadHex(readFileSync(`examples/${name}.hex`, 'utf8'));
  return cpu;
}

describe('golden example programs', () => {
  it('uart_boo sends "BOO!\\r\\n" and ends in a self-loop at 001Fh', () => {
    const cpu = loaded('uart_boo');
    const sent: number[] = [];
    cpu.onSerialTx((b) => sent.push(b));
    const result = cpu.run(200_000);
    expect(result.stop).toBe('SelfLoop');
    expect(sent).toEqual([0x42, 0x4f, 0x4f, 0x21, 0x0d, 0x0a]);
    expect(cpu.snapshot().pc).toBe(0x001f);
  });

  it('blink_p1 toggles P1.0 every 130,823 machine cycles', () => {
    const cpu = loaded('blink_p1');
    const afterToggle = new Set([0x0002]); // the instruction after CPL P1.0
    const cycles: number[] = [];
    const levels: number[] = [];
    for (let i = 0; i < 4; i++) {
      expect(cpu.run(1_000_000, afterToggle).stop).toBe('Breakpoint');
      const s = cpu.snapshot();
      cycles.push(s.cycles);
      levels.push(s.sfr[0x10]! & 1);
    }
    expect(levels).toEqual([0, 1, 0, 1]);
    expect(cycles.slice(1).map((c, i) => c - cycles[i]!)).toEqual([130_823, 130_823, 130_823]);
  });

  it('counter_p2 shows 00h, 01h, 02h, ... on successive passes through 0004h', () => {
    const cpu = loaded('counter_p2');
    const afterWrite = new Set([0x0004]);
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      expect(cpu.run(1_000_000, afterWrite).stop).toBe('Breakpoint');
      seen.push(cpu.snapshot().sfr[0x20]!);
    }
    expect(seen).toEqual([0, 1, 2, 3]);
  });
});
