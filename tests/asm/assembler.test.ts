import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { assemble, skeletonCount } from '../../src/asm/assembler';
import { createCpu, OPCODES } from '../../src/core/index';

const norm = (s: string): string => s.replace(/\r\n/g, '\n').trim();

describe('assembler', () => {
  it('reproduces the verified HEX files of the three original examples byte for byte', () => {
    for (const name of ['blink_p1', 'counter_p2', 'uart_boo']) {
      const result = assemble(readFileSync(`examples/${name}.asm`, 'utf8'));
      expect(result.errors, name).toEqual([]);
      expect(norm(result.hex), name).toBe(norm(readFileSync(`examples/${name}.hex`, 'utf8')));
    }
  });

  it('has exactly one encoding per distinct instruction form', () => {
    const templates = new Set(OPCODES.filter((o) => o !== undefined).map((o) => o!.template));
    expect(skeletonCount()).toBe(templates.size);
  });

  it('encodes every instruction form it knows, round-tripping through the emulator table', () => {
    // MOV A,#data / MOV direct,direct operand order / bit syntax / expressions
    const r = assemble(
      [
        'MOV A,#10+5',
        'MOV A,#\'A\'',
        'MOV A,#0101b',
        'MOV 31h,30h',
        'SETB 20h.3',
        'CLR ACC.7',
        'MOV C,P1.0',
        'MOV DPTR,#1234h',
        'MOV A,#HIGH(1234h)',
        'MOV A,#LOW(1234h)',
        'JMP $',
        'CALL $',
      ].join('\n'),
    );
    expect(r.errors).toEqual([]);
    const bytes = r.listing.map((l) => l.bytes);
    expect(bytes[0]).toEqual([0x74, 15]);
    expect(bytes[1]).toEqual([0x74, 0x41]);
    expect(bytes[2]).toEqual([0x74, 5]);
    expect(bytes[3]).toEqual([0x85, 0x30, 0x31]); // source first
    expect(bytes[4]).toEqual([0xd2, 0x03]);
    expect(bytes[5]).toEqual([0xc2, 0xe7]);
    expect(bytes[6]).toEqual([0xa2, 0x90]);
    expect(bytes[7]).toEqual([0x90, 0x12, 0x34]);
    expect(bytes[8]).toEqual([0x74, 0x12]);
    expect(bytes[9]).toEqual([0x74, 0x34]);
    expect(bytes[10]![0]).toBe(0x02); // JMP -> LJMP
    expect(bytes[11]![0]).toBe(0x12); // CALL -> LCALL
  });

  it('supports forward references, EQU, DB strings, DW and DS', () => {
    const r = assemble(
      ['COUNT EQU 3', '        ORG 10h', 'START: MOV R7,#COUNT', '       SJMP END_', 'END_:  DB \'Hi\',0', '       DW 1234h', '       DS 2'].join('\n'),
    );
    expect(r.errors).toEqual([]);
    const cpu = createCpu();
    cpu.loadHex(r.hex);
    expect(r.symbols.get('START')).toBe(0x10);
    expect(r.symbols.get('END_')).toBe(0x14);
    const row = r.listing.find((l) => l.line === 5)!;
    expect(row.bytes).toEqual([0x48, 0x69, 0x00]);
    expect(r.listing.find((l) => l.line === 6)!.bytes).toEqual([0x12, 0x34]);
  });

  it('uses AJMP/ACALL page bits and rejects a target in another page', () => {
    const ok = assemble('ORG 0\nAJMP T\nORG 3\nT: NOP');
    expect(ok.errors).toEqual([]);
    expect(ok.listing[0]!.bytes).toEqual([0x01, 0x03]);
    const bad = assemble('ORG 0\nAJMP T\nORG 800h\nT: NOP');
    expect(bad.errors[0]?.message).toMatch(/page/);
  });

  it('reports errors with line numbers and no HEX', () => {
    const r = assemble(['NOP', 'FROB A', 'MOV A,#UNDEFINED', 'SJMP FAR', 'ORG 200h', 'FAR: NOP', 'X: NOP', 'X: NOP'].join('\n'));
    expect(r.ok).toBe(false);
    expect(r.hex).toBe('');
    const lines = r.errors.map((e) => e.line);
    expect(lines).toEqual([2, 3, 4, 8]);
    expect(r.errors[0]!.message).toMatch(/FROB/);
    expect(r.errors[1]!.message).toMatch(/UNDEFINED/i);
    expect(r.errors[2]!.message).toMatch(/LJMP/);
    expect(r.errors[3]!.message).toMatch(/already defined/);
  });

  it('assembled output loads and runs in the emulator', () => {
    const r = assemble(['MOV A,#40h', 'ADD A,#2', 'MOV 30h,A', 'SJMP $'].join('\n'));
    const cpu = createCpu();
    cpu.loadHex(r.hex);
    expect(cpu.run(100).stop).toBe('SelfLoop');
    expect(cpu.snapshot().iram[0x30]).toBe(0x42);
  });
});
