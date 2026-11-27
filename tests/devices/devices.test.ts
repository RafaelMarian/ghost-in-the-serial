import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { assemble } from '../../src/asm/assembler';
import { createCpu, type Cpu } from '../../src/core/index';
import { attachBoard, createBuzzer, createLcd, sevenSegment, type Lcd } from '../../src/devices/index';

/** Send a byte to the LCD the way the board wiring does: P0, RS, E high then low. */
function send(lcd: Lcd, rs: 0 | 1, byte: number): void {
  const rsBit = rs ? 0x40 : 0;
  lcd.feed(0, byte, 0);
  lcd.feed(3, rsBit | 0x80, 0);
  lcd.feed(3, rsBit, 0);
}
const cmd = (l: Lcd, b: number): void => send(l, 0, b);
const text = (l: Lcd, s: string): void => { for (const ch of s) send(l, 1, ch.charCodeAt(0)); };

describe('Lcd', () => {
  it('clears to spaces and writes text', () => {
    const l = createLcd();
    cmd(l, 0x01);
    text(l, 'BOO');
    const v = l.view();
    expect(v.lines[0]).toBe('BOO' + ' '.repeat(13));
    expect(v.lines[1]).toBe(' '.repeat(16));
    expect(v.cursor).toMatchObject({ row: 0, col: 3 });
    cmd(l, 0x01);
    expect(l.view().lines[0]).toBe(' '.repeat(16));
    expect(l.view().cursor.col).toBe(0);
  });

  it('line 2 starts at DDRAM 40h', () => {
    const l = createLcd();
    cmd(l, 0x01);
    cmd(l, 0xc2);
    text(l, 'HI');
    expect(l.view().lines[1]).toBe('  HI' + ' '.repeat(12));
    expect(l.view().cursor).toMatchObject({ row: 1, col: 4 });
  });

  it('stores custom characters in CGRAM', () => {
    const l = createLcd();
    cmd(l, 0x40);
    for (const b of [0x0e, 0x1f, 0x15, 0x1f, 0x1f, 0x1f, 0x15, 0xff]) send(l, 1, b);
    expect(l.view().cgram[0]).toEqual([0x0e, 0x1f, 0x15, 0x1f, 0x1f, 0x1f, 0x15, 0x1f]);
    cmd(l, 0x80);
    send(l, 1, 0);
    expect(l.view().codes[0]![0]).toBe(0);
    expect(l.view().lines[0]![0]).toBe('\u0000');
  });

  it('latches only on the falling edge of E', () => {
    const l = createLcd();
    cmd(l, 0x01);
    l.feed(0, 0x41, 0);
    l.feed(3, 0xc0, 0); // RS=1, E rises: nothing yet
    expect(l.view().lines[0]![0]).toBe(' ');
    l.feed(3, 0xc0, 0); // E stays high
    l.feed(3, 0x40, 0); // E falls: latched once
    l.feed(3, 0x40, 0); // E stays low
    l.feed(3, 0x41, 0);
    expect(l.view().lines[0]).toBe('A' + ' '.repeat(15));
  });

  it('RS selects command or data', () => {
    const l = createLcd();
    cmd(l, 0x01);
    send(l, 1, 0x01); // data 0x01 is a character, not "clear"
    send(l, 0, 0x80); // command 0x80 moves the cursor
    send(l, 1, 0x58);
    expect(l.view().codes[0]!.slice(0, 2)).toEqual([0x58, 0x20]);
    send(l, 0, 0x80);
    send(l, 1, 0x59);
    expect(l.view().codes[0]![0]).toBe(0x59);
  });

  it('display/cursor flags and entry mode', () => {
    const l = createLcd();
    cmd(l, 0x0f);
    expect(l.view()).toMatchObject({ displayOn: true, cursor: { visible: true, blink: true } });
    cmd(l, 0x08);
    expect(l.view().displayOn).toBe(false);
    cmd(l, 0x04); // decrement
    cmd(l, 0x8a);
    text(l, 'AB');
    expect(l.view().codes[0]!.slice(9, 11)).toEqual([0x42, 0x41]);
  });

  it('warns about 4-bit mode and keeps working', () => {
    const l = createLcd();
    cmd(l, 0x28);
    cmd(l, 0x01);
    text(l, 'OK');
    const v = l.view();
    expect(v.warnings.length).toBe(1);
    expect(v.warnings[0]).toMatch(/4-bit/);
    expect(v.lines[0]!.startsWith('OK')).toBe(true);
    l.reset();
    expect(l.view().warnings).toEqual([]);
  });
});

describe('sevenSegment', () => {
  const table = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
  it('recognises all digits', () => {
    table.forEach((v, d) => expect(sevenSegment(v).glyph).toBe(String(d)));
  });
  it('recognises letters, dash, blank, unknown, and ignores dp', () => {
    expect(sevenSegment(0x77).glyph).toBe('A');
    expect(sevenSegment(0x71).glyph).toBe('F');
    expect(sevenSegment(0x40).glyph).toBe('-');
    expect(sevenSegment(0x00).glyph).toBe(' ');
    expect(sevenSegment(0x01).glyph).toBe('?');
    expect(sevenSegment(0xbf).glyph).toBe('0');
  });
  it('maps bits to segments', () => {
    const s = sevenSegment(0x86).segments;
    expect(s).toEqual({ a: false, b: true, c: true, d: false, e: false, f: false, g: false, dp: true });
  });
});

describe('Buzzer', () => {
  it('measures frequency from toggles', () => {
    const b = createBuzzer();
    let t = 1000;
    for (let i = 0; i < 10; i++) {
      b.feed(3, i % 2 === 0 ? 0xdf : 0xff, t);
      t += 461;
    }
    const s = b.state(t);
    expect(s.on).toBe(true);
    expect(Math.abs(s.hz - 1000)).toBeLessThan(10);
  });
  it('goes silent, ignores other pins and ports', () => {
    const b = createBuzzer();
    expect(b.state(0)).toEqual({ on: false, hz: 0 });
    b.feed(3, 0xdf, 100);
    b.feed(3, 0xff, 561);
    b.feed(3, 0xdf, 1022);
    expect(b.state(1100).on).toBe(true);
    expect(b.state(1022 + 461 * 2 + 1).on).toBe(false);
    expect(b.state(100_000).on).toBe(false);
    b.reset();
    b.feed(1, 0x00, 5);
    b.feed(3, 0xdf ^ 0x04, 6); // other pin only
    expect(b.state(7).on).toBe(false);
  });
});

function boot(name: string): { cpu: Cpu; symbols: Map<string, number> } {
  const r = assemble(readFileSync(`examples/${name}.asm`, 'utf8'));
  expect(r.errors, name).toEqual([]);
  const cpu = createCpu();
  cpu.loadHex(r.hex);
  return { cpu, symbols: r.symbols };
}

describe('board + examples (golden runs)', () => {
  it('lcd_hello writes both lines and the ghost', () => {
    const { cpu } = boot('lcd_hello');
    const board = attachBoard(cpu);
    cpu.run(200_000);
    const v = board.lcd.view();
    expect(v.lines[0]).toBe('HAPPY KIROWEEN  ');
    expect(v.codes[1]).toEqual([
      0x20, 0x20, 0x20, 0x20, 0, 0x20, 0x42, 0x4f, 0x4f, 0x21, 0x20, 0, 0x20, 0x20, 0x20, 0x20,
    ]);
    expect(v.lines[1]).toBe('    \u0000 BOO! \u0000    ');
    expect(v.cgram[0]).toEqual([0x0e, 0x1f, 0x15, 0x1f, 0x1f, 0x1f, 0x15, 0x00]);
    expect(v.displayOn).toBe(true);
    expect(v.warnings).toEqual([]);
    board.detach();
  });

  it('detach stops updates', () => {
    const { cpu } = boot('lcd_hello');
    const board = attachBoard(cpu);
    board.detach();
    cpu.run(200_000);
    expect(board.lcd.view().lines[0]).toBe(' '.repeat(16));
  });

  it('seven_seg counts down 9..0 then a dash', () => {
    const { cpu } = boot('seven_seg');
    const writes: number[] = [];
    cpu.onPortWrite((p, v) => { if (p === 2) writes.push(v); });
    cpu.run(3_000_000);
    const glyphs = writes.map((v) => sevenSegment(v).glyph).join('');
    expect(glyphs.startsWith('9876543210-9876')).toBe(true);
  });

  it('buzzer_tune plays at least 3 distinct pitches and lights candles', () => {
    const { cpu } = boot('buzzer_tune');
    const board = attachBoard(cpu);
    const pitches = new Set<number>();
    let now = 0;
    let sawCandles = false;
    for (let i = 0; i < 400; i++) {
      now += cpu.run(5000).cycles;
      const s = board.buzzer.state(cpu.snapshot().cycles);
      if (s.on) pitches.add(Math.round(s.hz / 100));
      if (cpu.snapshot().sfr[0x10]! !== 0) sawCandles = true;
    }
    expect(now).toBeGreaterThan(1_000_000);
    expect(pitches.size).toBeGreaterThanOrEqual(3);
    expect(sawCandles).toBe(true);
  });

  it('pumpkin counts presses of A and resets with B', () => {
    const { cpu } = boot('pumpkin');
    const digit = (): string => sevenSegment(cpu.snapshot().sfr[0x20]!).glyph;
    const press = (pin: number): void => {
      cpu.setPortPins(3, 0xff & ~pin);
      cpu.run(100_000);
      cpu.setPortPins(3, 0xff);
      cpu.run(100_000);
    };
    cpu.run(100_000);
    expect(digit()).toBe('0');
    press(0x04);
    expect(digit()).toBe('1');
    press(0x04);
    press(0x04);
    expect(digit()).toBe('3');
    // holding A down counts only once
    cpu.setPortPins(3, 0xfb);
    cpu.run(300_000);
    expect(digit()).toBe('4');
    cpu.setPortPins(3, 0xff);
    cpu.run(100_000);
    press(0x08);
    expect(digit()).toBe('0');
    // candles flicker: P1 changes
    const seen = new Set<number>();
    for (let i = 0; i < 20; i++) { cpu.run(30_000); seen.add(cpu.snapshot().sfr[0x10]!); }
    expect(seen.size).toBeGreaterThan(5);
  });
});
