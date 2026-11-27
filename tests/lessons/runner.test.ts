import { describe, expect, it } from 'vitest';
import { runLesson } from '../../src/lessons/index';

const UART = `        MOV TMOD,#20h
        MOV TH1,#0FDh
        MOV TL1,#0FDh
        MOV SCON,#50h
        SETB TR1
`;

describe('runLesson', () => {
  it('reports assembly errors without throwing', () => {
    const r = runLesson('BOGUS\n', { maxCycles: 100 });
    expect(r.assembled.ok).toBe(false);
    expect(r.assembled.errors[0]!.line).toBe(1);
  });

  it('records port writes with cycles and stops on SJMP $', () => {
    const r = runLesson('MOV P1,#01h\nMOV P2,#02h\nSJMP $\n', { maxCycles: 1000 });
    expect(r.stop).toBe('SelfLoop');
    expect(r.portWrites.map((w) => [w.port, w.value])).toEqual([[1, 1], [2, 2]]);
    expect(r.portWrites[1]!.cycle).toBeGreaterThan(r.portWrites[0]!.cycle);
  });

  it('applies pin script at the requested cycle', () => {
    const src = 'LOOP: MOV C,P3.2\nCPL C\nMOV P1.0,C\nSJMP LOOP\n';
    const r = runLesson(src, { maxCycles: 3000, pinScript: [{ atCycle: 1000, port: 3, value: 0xfb }] });
    const p1 = r.portWrites.filter((w) => w.port === 1);
    const before = p1.filter((w) => w.cycle < 990);
    const after = p1.filter((w) => w.cycle > 1020);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((w) => (w.value & 1) === 0)).toBe(true);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((w) => (w.value & 1) === 1)).toBe(true);
  });

  it('feeds serial input one byte at a time', () => {
    const src = `${UART}LOOP: JNB RI,LOOP\nMOV A,SBUF\nCLR RI\nMOV SBUF,A\nW: JNB TI,W\nCLR TI\nSJMP LOOP\n`;
    const r = runLesson(src, { maxCycles: 40000, serialInput: 'abc\r' });
    expect(r.serialText).toBe('abc\r');
  });

  it('is deterministic', () => {
    const src = `${UART}LOOP: JNB RI,LOOP\nMOV A,SBUF\nCLR RI\nMOV SBUF,A\nW: JNB TI,W\nCLR TI\nSJMP LOOP\n`;
    const plan = { maxCycles: 20000, serialInput: 'xyz' };
    const a = runLesson(src, plan);
    const b = runLesson(src, plan);
    expect(b).toEqual(a);
  });

  it('terminates runaway programs quickly and respects the cap', () => {
    const t0 = Date.now();
    const r = runLesson('L: INC A\nSJMP L\n', { maxCycles: 5_000_000 });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(r.stop).toBe('Budget');
    expect(r.cycles).toBeLessThanOrEqual(1_000_010);
  });

  it('terminates when input is pending but the program never reads it', () => {
    const t0 = Date.now();
    const r = runLesson('L: INC A\nSJMP L\n', { maxCycles: 200_000, serialInput: 'zzz' });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(r.serialText).toBe('');
  });
});
