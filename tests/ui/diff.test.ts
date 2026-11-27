import { describe, expect, it } from 'vitest';
import { createCpu } from '../../src/core/index';
import { diffSnapshots } from '../../src/ui/diff';
import { cpuWith } from '../core/helpers';

describe('diffSnapshots', () => {
  it('returns nothing without a previous snapshot', () => {
    const d = diffSnapshots(null, createCpu().snapshot());
    expect(d.regs.size + d.iram.size + d.sfr.size + d.bits.size).toBe(0);
  });

  it('reports changed registers, flags, RAM, SFRs and bits', () => {
    // MOV A,#FFh ; ADD A,#1 -> A=0, CY=1, P=0 ; then SETB 00h ; MOV R3,#9
    const cpu = cpuWith([0x74, 0xff, 0x24, 0x01, 0xd2, 0x00, 0x7b, 0x09]);
    cpu.step();
    let prev = cpu.snapshot();
    cpu.step();
    let d = diffSnapshots(prev, cpu.snapshot());
    // FFh has even parity and so does 00h, so P does not change; CY and AC do.
    expect([...d.regs].sort()).toEqual(['A', 'AC', 'CY', 'PC', 'PSW']);
    expect(d.sfr.has(0xe0)).toBe(true);
    expect(d.bits.get(0xd0)).toBe(0xc0);

    prev = cpu.snapshot();
    cpu.step();
    d = diffSnapshots(prev, cpu.snapshot());
    expect([...d.iram]).toEqual([0x20]);
    expect(d.bits.get(0x20)).toBe(0x01);

    prev = cpu.snapshot();
    cpu.step();
    d = diffSnapshots(prev, cpu.snapshot());
    expect(d.regs.has('R3')).toBe(true);
    expect(d.iram.has(3)).toBe(true);
  });

  it('is empty when nothing changed', () => {
    const snap = createCpu().snapshot();
    const d = diffSnapshots(snap, snap);
    expect(d.regs.size + d.iram.size + d.sfr.size + d.bits.size).toBe(0);
  });
});
