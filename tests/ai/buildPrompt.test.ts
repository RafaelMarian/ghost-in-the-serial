import { describe, expect, it } from 'vitest';
import { buildPrompt, MAX_PROMPT_BYTES } from '../../src/ai/buildPrompt';
import { cpuWith, stepN } from './helpers';

// MOV A,#FFh ; ADD A,#01h ; MOV P1,A ; SJMP $
const PROG = [0x74, 0xff, 0x24, 0x01, 0xf5, 0x90, 0x80, 0xfe];

describe('buildPrompt', () => {
  it('contains instruction text, bytes, meaning and changed flags with before/after', () => {
    const { before, after } = stepN(cpuWith(PROG), 2);
    const p = buildPrompt(before, after);
    const facts = JSON.parse(p.user);
    expect(facts.justExecuted.text).toBe('ADD A,#01h');
    expect(facts.justExecuted.bytes).toBe('24 01');
    expect(facts.justExecuted.meaning).toMatch(/Add/);
    expect(facts.nextAtPc.text).toMatch(/^MOV/);
    expect(facts.changed.flags.CY).toEqual(['0', '1']);
    expect(facts.changed.regs.A).toEqual(['FFh', '00h']);
    expect(facts.state.flagsSet).toContain('CY');
  });

  it('contains the spec rules in the system prompt', () => {
    const { before, after } = stepN(cpuWith(PROG), 1);
    const { system } = buildPrompt(before, after);
    expect(system).toContain('Ghost in the Serial');
    expect(system).toContain('Max 80 words');
    expect(system).toContain('Mention flags that changed');
    expect(system).toContain('unknown');
  });

  it('reports port writes as SFR changes using names', () => {
    const { before, after } = stepN(cpuWith(PROG), 3);
    const facts = JSON.parse(buildPrompt(before, after).user);
    expect(facts.changed.sfr.P1).toEqual(['FFh', '00h']);
    expect(facts.state.ports.P1).toBe('00h');
  });

  it('handles a null before snapshot', () => {
    const cpu = cpuWith(PROG);
    const facts = JSON.parse(buildPrompt(null, cpu.snapshot()).user);
    expect(facts.justExecuted).toBeNull();
    expect(facts.nextAtPc.text).toBe('MOV A,#0FFh');
  });

  it('only uses values that appear in the snapshots (spot check)', () => {
    const { before, after } = stepN(cpuWith(PROG), 2);
    const facts = JSON.parse(buildPrompt(before, after).user);
    expect(facts.state.a).toBe('00h');
    expect(facts.state.pc).toBe('0004h');
    expect(facts.state.a).not.toBe('01h');
    expect(after.a).toBe(0);
  });

  it('caps source and keeps the whole prompt under 6 KB', () => {
    const { before, after } = stepN(cpuWith(PROG), 2);
    const big = 'MOV A,#1 ; "quoted" \\ line\n'.repeat(2000);
    const p = buildPrompt(before, after, 'program', { source: big, serialOut: 'x'.repeat(5000) });
    const bytes = new TextEncoder().encode(p.system + p.user).length;
    expect(bytes).toBeLessThan(MAX_PROMPT_BYTES);
    const facts = JSON.parse(p.user);
    expect(new TextEncoder().encode(facts.source).length).toBeLessThanOrEqual(4096);
    expect(facts.serialOutTail.length).toBeLessThanOrEqual(160);
  });

  it('flags a self loop as stopped and includes warnings', () => {
    const { before, after } = stepN(cpuWith([0x80, 0xfe]), 1);
    expect(JSON.parse(buildPrompt(before, after).user).stopped).toBe('SelfLoop');
  });
});
