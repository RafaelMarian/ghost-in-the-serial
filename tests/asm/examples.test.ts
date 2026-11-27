import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { assemble } from '../../src/asm/assembler';
import { createCpu, type Cpu } from '../../src/core/index';

interface Entry { id: string; hex?: string; asm: string; c?: string }
const index = JSON.parse(readFileSync('examples/index.json', 'utf8')) as Entry[];

function boot(name: string): { cpu: Cpu; tx: number[]; symbols: Map<string, number> } {
  const result = assemble(readFileSync(`examples/${name}.asm`, 'utf8'));
  expect(result.errors, name).toEqual([]);
  const cpu = createCpu();
  cpu.loadHex(result.hex);
  const tx: number[] = [];
  cpu.onSerialTx((b) => tx.push(b));
  return { cpu, tx, symbols: result.symbols };
}

const text = (bytes: number[]): string => String.fromCharCode(...bytes);

/** Type `input` one character at a time, letting the program run between characters. */
function type(cpu: Cpu, input: string, cyclesPerChar = 4000): void {
  for (const ch of input) {
    cpu.serialRx(ch.charCodeAt(0));
    cpu.run(cyclesPerChar);
  }
}

describe('example index', () => {
  it('lists existing files, with an assembler source and a C version for every example', () => {
    expect(index.length).toBeGreaterThanOrEqual(9);
    for (const e of index) {
      expect(() => readFileSync(`examples/${e.asm}`, 'utf8'), e.id).not.toThrow();
      expect(() => readFileSync(`examples/${e.c}`, 'utf8'), e.id).not.toThrow();
      if (e.hex) expect(() => readFileSync(`examples/${e.hex}`, 'utf8'), e.id).not.toThrow();
    }
  });

  it('every example assembles without errors', () => {
    for (const e of index) {
      const r = assemble(readFileSync(`examples/${e.asm}`, 'utf8'));
      expect(r.errors, e.id).toEqual([]);
    }
  });
});

describe('serial examples', () => {
  it('echo sends back what you type', () => {
    const { cpu, tx } = boot('echo');
    cpu.run(3000);
    type(cpu, 'boo!\r');
    expect(text(tx)).toBe('boo!\r');
  });

  it('shout turns lowercase letters into capitals and leaves everything else alone', () => {
    const { cpu, tx } = boot('shout');
    cpu.run(3000);
    type(cpu, 'aZ9z{`@a');
    expect(text(tx)).toBe('AZ9Z{`@A');
  });

  it('hello_name asks, listens and greets, then asks again', () => {
    const { cpu, tx } = boot('hello_name');
    cpu.run(30_000);
    expect(text(tx)).toBe('Who goes there? ');
    type(cpu, 'Bob\r', 5000);
    cpu.run(80_000);
    expect(text(tx)).toBe('Who goes there? Hello, Bob! BOO!\r\nWho goes there? ');
  });
});

describe('hardware examples', () => {
  it('chase_p2 runs a light back and forth along P2', () => {
    const { cpu, symbols } = boot('chase_p2');
    const stops = new Set([symbols.get('LEFT')! + 2, symbols.get('RIGHT')! + 2]); // after MOV P2,A
    const seen: number[] = [];
    for (let i = 0; i < 16; i++) {
      expect(cpu.run(2_000_000, stops).stop).toBe('Breakpoint');
      seen.push(cpu.snapshot().sfr[0x20]!);
    }
    expect(seen).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 64, 32, 16, 8, 4, 2, 1, 2]);
  });

  it('switch_lamp lights P1.0 while the P3.2 pin is held low', () => {
    const { cpu } = boot('switch_lamp');
    cpu.run(200);
    expect(cpu.snapshot().sfr[0x10]! & 1).toBe(0); // not pressed: lamp off
    cpu.setPortPins(3, 0xfb); // press: P3.2 low
    cpu.run(200);
    expect(cpu.snapshot().sfr[0x10]! & 1).toBe(1);
    cpu.setPortPins(3, 0xff); // release
    cpu.run(200);
    expect(cpu.snapshot().sfr[0x10]! & 1).toBe(0);
  });

  it('timer_irq flips P1.0 from the Timer 0 interrupt about every 50 ms (46,080 cycles)', () => {
    const { cpu } = boot('timer_irq');
    expect(cpu.run(40_000).stop).toBe('Budget');
    expect(cpu.snapshot().sfr[0x10]! & 1).toBe(1); // no overflow yet
    cpu.run(10_000); // t = 50,000: first overflow has happened
    expect(cpu.snapshot().sfr[0x10]! & 1).toBe(0);
    cpu.run(50_000); // t = 100,000: second overflow
    expect(cpu.snapshot().sfr[0x10]! & 1).toBe(1);
  });
});
