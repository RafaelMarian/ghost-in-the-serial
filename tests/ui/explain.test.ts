import { describe, expect, it } from 'vitest';
import { explainInstruction } from '../../src/ui/explain';

describe('explainInstruction', () => {
  it('explains common instructions in plain words', () => {
    expect(explainInstruction('NOP')).toBe('Do nothing for one tick.');
    expect(explainInstruction('MOV TMOD,#20h')).toBe('Copy the number 20h into the TMOD control register.');
    expect(explainInstruction('MOV A,R0')).toBe('Copy register R0 into A (the CPU\u2019s main workspace).');
    expect(explainInstruction('CPL P1.0')).toBe('Flip pin P1.0 (0 becomes 1, 1 becomes 0).');
    expect(explainInstruction('SETB TR1')).toBe('Switch the TR1 bit on (1).');
    expect(explainInstruction('DJNZ R6,000Ah')).toContain('countdown loop');
    expect(explainInstruction('JNB TI,0017h')).toContain('the TI bit is off');
  });

  it('never returns an empty string, even for unknown text', () => {
    expect(explainInstruction('FROB A').length).toBeGreaterThan(0);
    expect(explainInstruction('DB 0A5h').length).toBeGreaterThan(0);
  });
});
