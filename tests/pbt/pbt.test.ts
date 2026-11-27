import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createCpu, disassemble, OPCODES } from '../../src/core/index';
import { assemble } from '../../src/asm/assembler';

const byte = fc.integer({ min: 0, max: 255 });

function runBytes(code: number[], steps: number, origin = 0) {
  const cpu = createCpu();
  cpu.loadBinary(Uint8Array.from(code), origin);
  for (let i = 0; i < steps; i++) cpu.step();
  return cpu.snapshot();
}

const parity = (v: number): boolean => {
  let n = 0;
  for (let i = 0; i < 8; i++) n += (v >> i) & 1;
  return n % 2 === 1;
};

describe('PBT: assembler <-> disassembler round trip', () => {
  it('reassembles the disassembly of every defined opcode to identical bytes', () => {
    const ops = OPCODES.filter((o) => o !== undefined).map((o) => o!.op);
    expect(ops.length).toBe(255);
    for (const op of ops) {
      fc.assert(
        fc.property(fc.integer({ min: 0x200, max: 0xfd00 }), byte, byte, (addr, b1, b2) => {
          const bytes = [op, b1, b2];
          const line = disassembleAt(bytes, addr);
          const r = assemble(`ORG ${addr}\n${line.text}`);
          expect(r.errors, `${line.text} @${addr}`).toEqual([]);
          expect(r.listing[0]!.bytes).toEqual(line.bytes);
        }),
        { numRuns: 20 },
      );
    }
  });
});

function disassembleAt(bytes: number[], addr: number) {
  const mem = new Uint8Array(0x10000);
  mem.set(bytes, addr);
  return disassemble(mem, addr);
}

// Bit-level references (independent of exec.ts).
function refAdd(a: number, b: number, cin: number) {
  let c = cin;
  let res = 0;
  let c3 = 0;
  let c6 = 0;
  for (let i = 0; i < 8; i++) {
    const x = (a >> i) & 1;
    const y = (b >> i) & 1;
    res |= (x ^ y ^ c) << i;
    c = (x & y) | (x & c) | (y & c);
    if (i === 3) c3 = c;
    if (i === 6) c6 = c;
  }
  return { a: res, cy: c, ac: c3, ov: c ^ c6 };
}

function refSub(a: number, b: number, bin: number) {
  let br = bin;
  let res = 0;
  let b3 = 0;
  let b6 = 0;
  for (let i = 0; i < 8; i++) {
    const x = (a >> i) & 1;
    const y = (b >> i) & 1;
    res |= (x ^ y ^ br) << i;
    br = (~x & 1 & y) | (~(x ^ y) & 1 & br);
    if (i === 3) b3 = br;
    if (i === 6) b6 = br;
  }
  return { a: res, cy: br, ac: b3, ov: br ^ b6 };
}

describe('PBT: ALU reference model', () => {
  const cases: [string, number, boolean][] = [
    ['ADD', 0x24, false],
    ['ADDC', 0x34, false],
    ['SUBB', 0x94, true],
  ];
  for (const [name, opc, sub] of cases) {
    it(`${name} matches bit-level reference`, () => {
      fc.assert(
        fc.property(byte, byte, fc.boolean(), (a, b, cin) => {
          const carry = name === 'ADD' ? 0 : cin ? 1 : 0;
          const setC = carry ? 0xd3 : 0xc3;
          const s = runBytes([0x74, a, setC, opc, b], 3);
          const ref = sub ? refSub(a, b, carry) : refAdd(a, b, carry);
          expect(s.a).toBe(ref.a);
          expect(s.flags.cy).toBe(ref.cy === 1);
          expect(s.flags.ac).toBe(ref.ac === 1);
          expect(s.flags.ov).toBe(ref.ov === 1);
        }),
        { numRuns: 1500 },
      );
    });
  }
});

describe('PBT: DA A', () => {
  it('ADD then DA A adds packed BCD', () => {
    const bcd = fc.integer({ min: 0, max: 99 }).map((n) => ((n / 10) | 0) * 16 + (n % 10));
    const val = (x: number) => (x >> 4) * 10 + (x & 15);
    fc.assert(
      fc.property(bcd, bcd, (a, b) => {
        const s = runBytes([0x74, a, 0x24, b, 0xd4], 3);
        const sum = val(a) + val(b);
        const r = sum % 100;
        expect(s.a).toBe(((r / 10) | 0) * 16 + (r % 10));
        expect(s.flags.cy).toBe(sum >= 100);
      }),
      { numRuns: 1500 },
    );
  });
});

describe('PBT: MUL / DIV', () => {
  it('MUL AB', () => {
    fc.assert(
      fc.property(byte, byte, (a, b) => {
        const s = runBytes([0x74, a, 0x75, 0xf0, b, 0xa4], 3);
        expect(s.b * 256 + s.a).toBe(a * b);
        expect(s.flags.ov).toBe(a * b > 255);
        expect(s.flags.cy).toBe(false);
      }),
      { numRuns: 1500 },
    );
  });
  it('DIV AB', () => {
    fc.assert(
      fc.property(byte, byte, (a, b) => {
        const s = runBytes([0x74, a, 0x75, 0xf0, b, 0x84], 3);
        expect(s.flags.cy).toBe(false);
        if (b === 0) {
          expect(s.flags.ov).toBe(true);
          expect(s.a).toBe(a);
          expect(s.b).toBe(0);
        } else {
          expect(s.flags.ov).toBe(false);
          expect(s.a * b + s.b).toBe(a);
          expect(s.b).toBeLessThan(b);
        }
      }),
      { numRuns: 1500 },
    );
  });
});

const randomProgram = fc
  .array(byte, { minLength: 16, maxLength: 128 })
  .map((p) => p.map((x) => (x === 0xa5 ? 0x00 : x)));

describe('PBT: invariants over random programs', () => {
  it('PSW.P always equals parity of A', () => {
    fc.assert(
      fc.property(randomProgram, fc.integer({ min: 1, max: 60 }), (prog, steps) => {
        const cpu = createCpu();
        cpu.loadBinary(Uint8Array.from(prog), 0);
        for (let i = 0; i < steps; i++) {
          cpu.step();
          const s = cpu.snapshot();
          expect(s.flags.p).toBe(parity(s.a));
        }
      }),
      { numRuns: 500 },
    );
  });

  it('is deterministic', () => {
    fc.assert(
      fc.property(randomProgram, fc.integer({ min: 1, max: 200 }), (prog, steps) => {
        const a = runBytes(prog, steps);
        const b = runBytes(prog, steps);
        expect(a).toEqual(b);
      }),
      { numRuns: 300 },
    );
  });
});

describe('PBT: stack', () => {
  it('PUSH then POP restores value and SP', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0x07, max: 0x7e }), byte, (sp, x) => {
        const s = runBytes([0x75, 0x81, sp, 0x75, 0x30, x, 0xc0, 0x30, 0xd0, 0x31], 4);
        expect(s.iram[0x31]).toBe(x);
        expect(s.sp).toBe(sp);
      }),
      { numRuns: 1000 },
    );
  });
});

describe('PBT: HEX round trip', () => {
  it('assembled DB data loads back identically with valid checksums', () => {
    fc.assert(
      fc.property(
        fc.array(byte, { minLength: 1, maxLength: 80 }),
        fc.integer({ min: 0, max: 0xffff - 80 }),
        (data, org) => {
          const r = assemble(`ORG ${org}\nDB ${data.join(',')}`);
          expect(r.errors).toEqual([]);
          const lines = r.hex.split(/\r?\n/).filter((l) => l !== '');
          let total = 0;
          for (const l of lines) {
            expect(l[0]).toBe(':');
            const bs = l.slice(1).match(/../g)!.map((h) => parseInt(h, 16));
            expect(bs.length).toBe(bs[0]! + 5);
            expect(bs.reduce((x, y) => x + y, 0) & 0xff).toBe(0);
            if (bs[3] === 0) total += bs[0]!;
          }
          expect(total).toBe(data.length);
          expect(lines[lines.length - 1]).toBe(':00000001FF');

          const cpu = createCpu();
          cpu.loadHex(r.hex);
          data.forEach((d, i) => expect(cpu.disassemble(org + i).bytes[0]).toBe(d));
        },
      ),
      { numRuns: 300 },
    );
  });
});
