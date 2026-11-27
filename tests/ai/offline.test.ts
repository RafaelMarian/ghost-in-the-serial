import { describe, expect, it } from 'vitest';
import { offlineExplain } from '../../src/ai/offline';
import { cpuWith, stepN } from './helpers';

const PROG = [0x74, 0xff, 0x24, 0x01, 0xf5, 0x90, 0x80, 0xfe];

describe('offlineExplain', () => {
  it('explains an ADD with A and CY changes', () => {
    const { before, after } = stepN(cpuWith(PROG), 2);
    const t = offlineExplain(before, after);
    expect(t).toContain('ADD A,#01h');
    expect(t).toMatch(/Add the number 01h to A/);
    expect(t).toContain('A went from FFh to 00h');
    expect(t).toContain('CY 0\u21921');
  });

  it('explains a port write', () => {
    const { before, after } = stepN(cpuWith(PROG), 3);
    const t = offlineExplain(before, after);
    expect(t).toContain('port P1');
    expect(t).toContain('FFh to 00h');
  });

  it('says the program finished on a self loop', () => {
    const cpu = cpuWith([0x80, 0xfe]);
    const { before, after } = stepN(cpu, 1);
    expect(offlineExplain(before, after, 'instruction', { stop: 'SelfLoop' })).toMatch(/program has finished/);
    expect(offlineExplain(before, after)).toMatch(/program has finished/);
  });

  it('hints at an illegal opcode', () => {
    const cpu = cpuWith([0xa5]);
    const before = cpu.snapshot();
    cpu.step();
    const t = offlineExplain(before, cpu.snapshot(), 'instruction', { stop: 'IllegalOpcode' });
    expect(t).toMatch(/illegal opcode/);
  });

  it('mentions a breakpoint', () => {
    const cpu = cpuWith([0x00, 0x00]);
    const { before, after } = stepN(cpu, 1);
    expect(offlineExplain(before, after, 'instruction', { stop: 'Breakpoint' })).toMatch(/breakpoint/);
  });

  it('surfaces warnings', () => {
    // MOV R0,#90h ; MOV A,@R0 (indirect access to an SFR address)
    const cpu = cpuWith([0x78, 0x90, 0xe6]);
    const { before, after } = stepN(cpu, 2);
    const snap = { ...after, warnings: ['indirect access to 90h is not RAM'] };
    expect(offlineExplain(before, snap)).toContain('Warning: indirect access to 90h is not RAM');
  });

  it('handles no previous snapshot', () => {
    const cpu = cpuWith(PROG);
    expect(offlineExplain(null, cpu.snapshot())).toContain('Nothing has run yet');
  });
});
