import { describe, expect, it } from 'vitest';
import { diffSnapshots } from '../../src/ui/diff';
import { activeBlocks, blocksForInstruction, buildPins } from '../../src/ui/chipmap';
import { cpuWith } from '../core/helpers';

const ids = (s: Set<string>): string[] => [...s].sort();

describe('blocksForInstruction', () => {
  it('always fetches and decodes', () => {
    expect(ids(blocksForInstruction('NOP'))).toEqual(['ctrl', 'rom']);
  });

  it('maps arithmetic to the ALU and registers', () => {
    const b = blocksForInstruction('ADD A,#01h');
    expect(b.has('alu') && b.has('regs')).toBe(true);
    expect(b.has('ports')).toBe(false);
  });

  it('maps port, timer, serial, interrupt and memory operands', () => {
    expect(blocksForInstruction('CPL P1.0').has('ports')).toBe(true);
    expect(blocksForInstruction('MOV P2,R0').has('ports')).toBe(true);
    expect(blocksForInstruction('SETB TR1').has('timers')).toBe(true);
    expect(blocksForInstruction('MOV TMOD,#20h').has('timers')).toBe(true);
    expect(blocksForInstruction('JNB TI,0017h').has('uart')).toBe(true);
    expect(blocksForInstruction('MOV SBUF,A').has('uart')).toBe(true);
    expect(blocksForInstruction('SETB EA').has('int')).toBe(true);
    expect(blocksForInstruction('MOV @R0,A').has('ram')).toBe(true);
    expect(blocksForInstruction('MOV 30h,#42h').has('ram')).toBe(true);
    expect(blocksForInstruction('ACALL 0006h').has('ram')).toBe(true); // return address goes on the stack
    expect(blocksForInstruction('RETI').has('int')).toBe(true);
  });

  it('does not treat an immediate or a jump target as a RAM address', () => {
    expect(blocksForInstruction('MOV A,#30h').has('ram')).toBe(false);
    expect(blocksForInstruction('SJMP 0030h').has('ram')).toBe(false);
  });
});

describe('activeBlocks', () => {
  it('is empty without a previous snapshot', () => {
    const cpu = cpuWith([0x00]);
    const s = cpu.snapshot();
    expect(activeBlocks(s, null, diffSnapshots(null, s)).size).toBe(0);
  });

  it('lights the ALU and registers after an ADD, and ports after a port write', () => {
    const cpu = cpuWith([0x74, 0xff, 0x24, 0x01, 0x75, 0x90, 0x55]); // A=FF ; ADD A,#1 ; MOV P1,#55h
    cpu.step();
    let prev = cpu.snapshot();
    cpu.step();
    let curr = cpu.snapshot();
    let blocks = activeBlocks(curr, prev, diffSnapshots(prev, curr));
    expect(blocks.has('alu') && blocks.has('regs')).toBe(true);

    prev = curr;
    cpu.step();
    curr = cpu.snapshot();
    blocks = activeBlocks(curr, prev, diffSnapshots(prev, curr));
    expect(blocks.has('ports')).toBe(true);
  });
});

describe('buildPins', () => {
  it('describes a 40-pin DIP with all 32 I/O pins', () => {
    const pins = buildPins();
    expect(pins).toHaveLength(40);
    expect(pins.map((p) => p.n)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(pins.filter((p) => p.kind === 'io')).toHaveLength(32);
    const find = (n: number) => pins.find((p) => p.n === n)!;
    expect(find(1)).toMatchObject({ port: 1, bit: 0 });
    expect(find(11)).toMatchObject({ port: 3, bit: 1, name: 'P3.1 TXD' });
    expect(find(21)).toMatchObject({ port: 2, bit: 0 });
    expect(find(32)).toMatchObject({ port: 0, bit: 7 });
    expect(find(39)).toMatchObject({ port: 0, bit: 0 });
    expect(find(40).name).toBe('VCC');
    expect(find(20).name).toBe('GND');
  });
});
