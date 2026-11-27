import { describe, expect, it } from 'vitest';
import { createCpu } from '../../src/core/index';
import { cpuWith, steps } from './helpers';

describe('reset and run control', () => {
  it('starts from the documented reset state', () => {
    const s = createCpu().snapshot();
    expect(s).toMatchObject({ pc: 0, a: 0, b: 0, psw: 0, sp: 7, dptr: 0, cycles: 0 });
    expect([0x00, 0x10, 0x20, 0x30].map((i) => s.sfr[i])).toEqual([0xff, 0xff, 0xff, 0xff]);
  });

  it('NOP advances PC by 1 and cycles by 1', () => {
    const cpu = cpuWith([0x00]);
    expect(cpu.step()).toEqual({ cycles: 1 });
    expect(cpu.snapshot()).toMatchObject({ pc: 1, cycles: 1 });
  });

  it('reset keeps code and RAM, powerOn clears RAM', () => {
    const cpu = cpuWith([0x75, 0x30, 0x42]); // MOV 30h,#42h
    cpu.step();
    cpu.reset();
    expect(cpu.snapshot().iram[0x30]).toBe(0x42);
    expect(cpu.snapshot().pc).toBe(0);
    cpu.step();
    expect(cpu.snapshot().iram[0x30]).toBe(0x42); // code survived
    cpu.powerOn();
    expect(cpu.snapshot().iram[0x30]).toBe(0);
  });

  it('SJMP $ reports SelfLoop', () => {
    const cpu = cpuWith([0x80, 0xfe]);
    expect(cpu.step()).toEqual({ cycles: 2, stop: 'SelfLoop' });
    expect(cpu.snapshot().pc).toBe(0);
  });

  it('run stops on the cycle budget', () => {
    expect(createCpu().run(10)).toEqual({ cycles: 10, stop: 'Budget' });
  });

  it('run stops at a breakpoint and executes one instruction before breaking again', () => {
    const cpu = createCpu();
    const bp = new Set([5]);
    expect(cpu.run(100, bp)).toEqual({ cycles: 5, stop: 'Breakpoint' });
    expect(cpu.snapshot().pc).toBe(5);
    const again = cpu.run(100, bp);
    expect(again.stop).toBe('Budget');
    expect(cpu.snapshot().pc).toBe(105);
  });

  it('snapshot is JSON-serializable and runs are deterministic', () => {
    const prog = [0x74, 0x19, 0x24, 0x28, 0xd4, 0x80, 0xfe];
    const a = cpuWith(prog);
    const b = cpuWith(prog);
    a.run(50);
    b.run(50);
    expect(a.snapshot()).toEqual(b.snapshot());
    const snap = a.snapshot();
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
  });
});

describe('arithmetic', () => {
  it('ADD sets OV and AC: 7Fh + 01h', () => {
    const cpu = cpuWith([0x74, 0x7f, 0x24, 0x01]);
    steps(cpu, 2);
    const s = cpu.snapshot();
    expect(s.a).toBe(0x80);
    expect(s.flags).toMatchObject({ ov: true, cy: false, ac: true, p: true });
  });

  it('ADD sets CY on carry out: FFh + 01h', () => {
    const cpu = cpuWith([0x74, 0xff, 0x24, 0x01]);
    steps(cpu, 2);
    expect(cpu.snapshot()).toMatchObject({ a: 0, flags: expect.objectContaining({ cy: true, ov: false }) });
  });

  it('ADDC adds the carry', () => {
    const cpu = cpuWith([0x74, 0xff, 0x24, 0x01, 0x74, 0x10, 0x34, 0x01]); // ... then 10h + 1 + CY
    steps(cpu, 4);
    expect(cpu.snapshot().a).toBe(0x12);
  });

  it('SUBB sets OV and AC: 80h - 01h', () => {
    const cpu = cpuWith([0x74, 0x80, 0xc3, 0x94, 0x01]); // MOV A,#80h; CLR C; SUBB A,#1
    steps(cpu, 3);
    const s = cpu.snapshot();
    expect(s.a).toBe(0x7f);
    expect(s.flags).toMatchObject({ ov: true, cy: false, ac: true });
  });

  it('SUBB borrows: 00h - 01h', () => {
    const cpu = cpuWith([0xc3, 0x94, 0x01]);
    steps(cpu, 2);
    expect(cpu.snapshot()).toMatchObject({ a: 0xff, flags: expect.objectContaining({ cy: true }) });
  });

  it('INC/DEC wrap and INC DPTR wraps FFFFh to 0000h', () => {
    const cpu = cpuWith([0x74, 0xff, 0x04, 0x14, 0x90, 0xff, 0xff, 0xa3]);
    steps(cpu, 3);
    expect(cpu.snapshot().a).toBe(0xff);
    steps(cpu, 2);
    expect(cpu.snapshot().dptr).toBe(0);
  });

  it('MUL AB sets OV when the product exceeds FFh', () => {
    const cpu = cpuWith([0x74, 0xff, 0x75, 0xf0, 0x02, 0xa4]);
    steps(cpu, 3);
    expect(cpu.snapshot()).toMatchObject({ a: 0xfe, b: 1, flags: expect.objectContaining({ ov: true, cy: false }) });
  });

  it('DIV AB divides; B=0 sets OV and leaves A and B', () => {
    const div = cpuWith([0x74, 0x0a, 0x75, 0xf0, 0x03, 0x84]);
    steps(div, 3);
    expect(div.snapshot()).toMatchObject({ a: 3, b: 1, flags: expect.objectContaining({ ov: false }) });
    const zero = cpuWith([0x74, 0x05, 0x75, 0xf0, 0x00, 0x84]);
    steps(zero, 3);
    expect(zero.snapshot()).toMatchObject({ a: 5, b: 0, flags: expect.objectContaining({ ov: true, cy: false }) });
  });

  it('DA A after BCD adds: 19+28 -> 47, 99+01 -> 00 with CY', () => {
    const a = cpuWith([0x74, 0x19, 0x24, 0x28, 0xd4]);
    steps(a, 3);
    expect(a.snapshot().a).toBe(0x47);
    const b = cpuWith([0x74, 0x99, 0x24, 0x01, 0xd4]);
    steps(b, 3);
    expect(b.snapshot()).toMatchObject({ a: 0, flags: expect.objectContaining({ cy: true }) });
  });

  it('parity follows ACC, including direct writes to E0h', () => {
    const cpu = cpuWith([0x75, 0xe0, 0x07]); // MOV ACC,#07h -> three 1 bits -> P=1
    cpu.step();
    expect(cpu.snapshot().flags.p).toBe(true);
  });
});

describe('data transfer and addressing', () => {
  it('MOV direct,direct encodes source first (85 src dst)', () => {
    const cpu = cpuWith([0x75, 0x30, 0x11, 0x85, 0x30, 0x31]);
    steps(cpu, 2);
    const s = cpu.snapshot();
    expect(s.iram[0x31]).toBe(0x11);
    expect(s.cycles).toBe(4);
  });

  it('direct 80h+ hits SFRs, indirect 80h+ on the 8051 returns 0 with a warning', () => {
    const cpu = cpuWith([0x75, 0x90, 0x55, 0xe5, 0x90, 0x78, 0x90, 0xe6]);
    steps(cpu, 2);
    expect(cpu.snapshot().a).toBe(0x55); // MOV A,P1
    steps(cpu, 2);
    const s = cpu.snapshot();
    expect(s.a).toBe(0);
    expect(s.warnings.some((w) => w.includes('90h'))).toBe(true);
  });

  it('indirect 80h+ hits upper RAM on the 8052 and leaves the SFR alone', () => {
    const cpu = cpuWith([0x78, 0x90, 0x76, 0xaa, 0xe6], { variant: '8052' });
    steps(cpu, 3);
    const s = cpu.snapshot();
    expect(s.a).toBe(0xaa);
    expect(s.iram[0x90]).toBe(0xaa);
    expect(s.sfr[0x10]).toBe(0xff);
    expect(s.warnings).toEqual([]);
  });

  it('register banks follow PSW.RS1:RS0', () => {
    const cpu = cpuWith([0x75, 0xd0, 0x10, 0x78, 0x77]); // PSW=10h (bank 2); MOV R0,#77h
    steps(cpu, 2);
    const s = cpu.snapshot();
    expect(s.bank).toBe(2);
    expect(s.iram[0x10]).toBe(0x77);
    expect(s.banks[2]![0]).toBe(0x77);
  });

  it('bit addresses map into 20h-2Fh and the SFRs', () => {
    const cpu = cpuWith([0xd2, 0x07, 0xd2, 0x7f, 0xd2, 0x00, 0xc2, 0x90, 0xd2, 0xd7]);
    steps(cpu, 5);
    const s = cpu.snapshot();
    expect(s.iram[0x20]).toBe(0x81);
    expect(s.iram[0x2f]).toBe(0x80);
    expect(s.sfr[0x10]).toBe(0xfe); // P1.0 cleared
    expect(s.flags.cy).toBe(true);
  });

  it('reads see pin AND latch, read-modify-write sees the latch', () => {
    const cpu = cpuWith([0xe5, 0x90, 0xb2, 0x90]); // MOV A,P1 ; CPL P1.0
    cpu.setPortPins(1, 0x0f);
    cpu.step();
    expect(cpu.snapshot().a).toBe(0x0f);
    cpu.step();
    expect(cpu.snapshot().sfr[0x10]).toBe(0xfe);
  });

  it('PUSH pre-increments SP and POP post-decrements it', () => {
    const cpu = cpuWith([0x74, 0x5a, 0xc0, 0xe0, 0xd0, 0xf0]); // PUSH ACC ; POP B
    steps(cpu, 2);
    let s = cpu.snapshot();
    expect(s.sp).toBe(8);
    expect(s.iram[8]).toBe(0x5a);
    cpu.step();
    s = cpu.snapshot();
    expect(s.sp).toBe(7);
    expect(s.b).toBe(0x5a);
  });

  it('MOVC A,@A+PC uses the address after the instruction', () => {
    const cpu = cpuWith([0x74, 0x01, 0x83, 0x00, 0x99]); // A=1 ; MOVC at 2, next=3, table at 3+1=4
    steps(cpu, 2);
    expect(cpu.snapshot().a).toBe(0x99);
  });

  it('MOVX stores and loads external RAM; XCH and XCHD swap', () => {
    const cpu = cpuWith([0x90, 0x12, 0x34, 0x74, 0xab, 0xf0, 0xe4, 0xe0]);
    steps(cpu, 5);
    expect(cpu.snapshot().a).toBe(0xab);
    const x = cpuWith([0x74, 0x12, 0x78, 0x30, 0x76, 0x34, 0xd6]); // XCHD A,@R0
    steps(x, 4);
    const s = x.snapshot();
    expect(s.a).toBe(0x14);
    expect(s.iram[0x30]).toBe(0x32);
  });
});

describe('logic, boolean and branches', () => {
  it('rotates through carry', () => {
    const cpu = cpuWith([0xd3, 0x74, 0x80, 0x33]); // SETB C ; A=80h ; RLC A
    steps(cpu, 3);
    expect(cpu.snapshot()).toMatchObject({ a: 0x01, flags: expect.objectContaining({ cy: true }) });
  });

  it('SWAP, CPL A, ANL/ORL/XRL', () => {
    const cpu = cpuWith([0x74, 0x12, 0xc4, 0xf4, 0x54, 0x0f, 0x44, 0x80, 0x64, 0xff]);
    steps(cpu, 6); // 12h -> SWAP 21h -> CPL DEh -> ANL 0Eh -> ORL 8Eh -> XRL 71h
    expect(cpu.snapshot().a).toBe(0x71);
  });

  it('JBC clears the bit only when it jumps', () => {
    const cpu = cpuWith([0xd2, 0x00, 0x10, 0x00, 0x02, 0x00, 0x00, 0x10, 0x01, 0x00]);
    steps(cpu, 2); // SETB 00h ; JBC 00h,+2 -> jumps to 7
    let s = cpu.snapshot();
    expect(s.pc).toBe(7);
    expect(s.iram[0x20]).toBe(0);
    cpu.step(); // JBC 01h,... bit clear -> falls through, bit unchanged
    s = cpu.snapshot();
    expect(s.pc).toBe(10);
  });

  it('LCALL pushes low then high; RET pops high then low', () => {
    const cpu = cpuWith([0x12, 0x00, 0x10]);
    cpu.loadBinary(Uint8Array.from([0x22]), 0x10);
    cpu.step();
    let s = cpu.snapshot();
    expect(s).toMatchObject({ pc: 0x10, sp: 9 });
    expect(s.iram[8]).toBe(0x03);
    expect(s.iram[9]).toBe(0x00);
    cpu.step();
    s = cpu.snapshot();
    expect(s).toMatchObject({ pc: 3, sp: 7 });
  });

  it('AJMP uses the page of the next instruction', () => {
    const cpu = cpuWith([0x02, 0x07, 0xfe]);
    cpu.loadBinary(Uint8Array.from([0x01, 0x05]), 0x07fe); // AJMP 005h, next = 0800h
    steps(cpu, 2);
    expect(cpu.snapshot().pc).toBe(0x0805);
  });

  it('CJNE sets CY when dest < src and branches when not equal', () => {
    const cpu = cpuWith([0x74, 0x03, 0xb4, 0x05, 0x02]);
    steps(cpu, 2);
    const s = cpu.snapshot();
    expect(s.flags.cy).toBe(true);
    expect(s.pc).toBe(7);
  });

  it('DJNZ Rn loops until zero', () => {
    const cpu = cpuWith([0x7f, 0x03, 0xdf, 0xfe]); // MOV R7,#3 ; DJNZ R7,$
    steps(cpu, 1 + 3);
    const s = cpu.snapshot();
    expect(s.banks[0]![7]).toBe(0);
    expect(s.pc).toBe(4);
  });
});
