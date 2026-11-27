import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCpu, disassemble, OPCODES } from '../../src/core/index';

describe('opcode table', () => {
  it('has 255 entries and no A5h', () => {
    expect(OPCODES.filter((o) => o !== undefined)).toHaveLength(255);
    expect(OPCODES[0xa5]).toBeUndefined();
  });

  it('spot-checks bytes and cycles', () => {
    const spots: [number, number, number][] = [
      [0x85, 3, 2], [0x84, 1, 4], [0xa4, 1, 4], [0x90, 3, 2], [0xd8, 2, 2], [0x75, 3, 2],
    ];
    for (const [op, bytes, cycles] of spots) {
      expect(OPCODES[op]?.bytes, `bytes of ${op.toString(16)}`).toBe(bytes);
      expect(OPCODES[op]?.cycles, `cycles of ${op.toString(16)}`).toBe(cycles);
    }
  });

  it('every defined opcode steps for exactly its table cycles', () => {
    for (const info of OPCODES) {
      if (!info) continue;
      const cpu = createCpu();
      cpu.loadBinary(Uint8Array.from([info.op, 0, 0]), 0x1000);
      cpu.loadBinary(Uint8Array.from([0x02, 0x10, 0x00]), 0); // LJMP 1000h
      cpu.step();
      const r = cpu.step();
      expect(r.cycles, `opcode ${info.op.toString(16)}`).toBe(info.cycles);
      expect(r.stop === undefined || r.stop === 'SelfLoop').toBe(true);
    }
  });

  it('A5h halts with IllegalOpcode and changes nothing else', () => {
    const cpu = createCpu();
    cpu.loadBinary(Uint8Array.from([0xa5]), 0);
    expect(cpu.step()).toEqual({ cycles: 0, stop: 'IllegalOpcode' });
    const snap = cpu.snapshot();
    expect(snap.pc).toBe(0);
    expect(snap.cycles).toBe(0);
    expect(snap.halted).toBe('IllegalOpcode');
  });
});

describe('disassembler', () => {
  /** Read the code image straight from the HEX file (data records only). */
  const code = (name: string): Uint8Array => {
    const bytes = new Uint8Array(0x100);
    for (const line of readFileSync(`examples/${name}.hex`, 'utf8').split(/\r?\n/)) {
      if (!line.startsWith(':')) continue;
      const b = line.slice(1).match(/../g)!.map((h) => parseInt(h, 16));
      if (b[3] === 0) bytes.set(b.slice(4, 4 + b[0]!), (b[1]! << 8) | b[2]!);
    }
    return bytes;
  };

  it('matches the uart_boo listing', () => {
    const mem = code('uart_boo');
    const expected: [number, string][] = [
      [0x00, 'MOV TMOD,#20h'], [0x03, 'MOV TH1,#0FDh'], [0x06, 'MOV TL1,#0FDh'],
      [0x09, 'MOV SCON,#50h'], [0x0c, 'SETB TR1'], [0x0e, 'MOV DPTR,#0021h'],
      [0x11, 'CLR A'], [0x12, 'MOVC A,@A+DPTR'], [0x13, 'JZ 001Fh'], [0x15, 'MOV SBUF,A'],
      [0x17, 'JNB TI,0017h'], [0x1a, 'CLR TI'], [0x1c, 'INC DPTR'], [0x1d, 'SJMP 0011h'],
      [0x1f, 'SJMP 001Fh'],
    ];
    for (const [addr, text] of expected) expect(disassemble(mem, addr).text).toBe(text);
  });

  it('matches the blink_p1 and counter_p2 listings', () => {
    const blink = code('blink_p1');
    expect(disassemble(blink, 0x00).text).toBe('CPL P1.0');
    expect(disassemble(blink, 0x02).text).toBe('ACALL 0006h');
    expect(disassemble(blink, 0x04).text).toBe('SJMP 0000h');
    expect(disassemble(blink, 0x06).text).toBe('MOV R7,#0FFh');
    expect(disassemble(blink, 0x0a).text).toBe('DJNZ R6,000Ah');
    expect(disassemble(blink, 0x0c).text).toBe('DJNZ R7,0008h');
    expect(disassemble(blink, 0x0e).text).toBe('RET');
    const counter = code('counter_p2');
    expect(disassemble(counter, 0x02).text).toBe('MOV P2,R0');
    expect(disassemble(counter, 0x05).text).toBe('ACALL 0009h');
    expect(disassemble(counter, 0x07).text).toBe('SJMP 0002h');
  });
});
