import { describe, expect, it } from 'vitest';
import { cpuWith, steps } from './helpers';

describe('timers', () => {
  it('mode 1 from FFF0h overflows after exactly 16 cycles', () => {
    // MOV TMOD,#01h ; MOV TH0,#FFh ; MOV TL0,#F0h ; SETB TR0 ; NOPs...
    const cpu = cpuWith([0x75, 0x89, 0x01, 0x75, 0x8c, 0xff, 0x75, 0x8a, 0xf0, 0xd2, 0x8c]);
    steps(cpu, 4); // SETB TR0 is tick 1
    expect(cpu.snapshot().timers.t0).toMatchObject({ th: 0xff, tl: 0xf1, running: true, overflowFlag: false });
    steps(cpu, 14); // tick 15
    expect(cpu.snapshot().timers.t0.overflowFlag).toBe(false);
    cpu.step(); // tick 16
    expect(cpu.snapshot().timers.t0).toMatchObject({ th: 0, tl: 0, overflowFlag: true });
  });

  it('mode 2 reloads TL from TH on overflow', () => {
    const cpu = cpuWith([0x75, 0x89, 0x02, 0x75, 0x8c, 0xf0, 0x75, 0x8a, 0xfe, 0xd2, 0x8c]);
    steps(cpu, 4); // tick 1: FEh -> FFh
    expect(cpu.snapshot().timers.t0).toMatchObject({ tl: 0xff, overflowFlag: false });
    cpu.step(); // tick 2: overflow, reload F0h
    expect(cpu.snapshot().timers.t0).toMatchObject({ tl: 0xf0, overflowFlag: true });
  });

  it('mode 0 is a 13-bit timer', () => {
    const cpu = cpuWith([0x75, 0x89, 0x00, 0x75, 0x8c, 0xff, 0x75, 0x8a, 0x1f, 0xd2, 0x8c]);
    steps(cpu, 4);
    expect(cpu.snapshot().timers.t0).toMatchObject({ th: 0, tl: 0, overflowFlag: true });
  });

  it('GATE=1 counts only while INT0 is high', () => {
    const cpu = cpuWith([0x75, 0x89, 0x09, 0xd2, 0x8c]); // mode 1, GATE0
    cpu.setPortPins(3, 0xfb); // P3.2 (INT0) low
    steps(cpu, 2);
    cpu.step();
    expect(cpu.snapshot().timers.t0.tl).toBe(0);
    cpu.setPortPins(3, 0xff);
    cpu.step();
    expect(cpu.snapshot().timers.t0.tl).toBe(1);
  });

  it('counter mode counts falling edges on T0', () => {
    const cpu = cpuWith([0x75, 0x89, 0x05, 0xd2, 0x8c]); // mode 1, C/T0=1
    steps(cpu, 2);
    cpu.step();
    expect(cpu.snapshot().timers.t0.tl).toBe(0);
    cpu.setPortPins(3, 0xef); // P3.4 falls
    cpu.step();
    expect(cpu.snapshot().timers.t0.tl).toBe(1);
    cpu.step(); // still low: no new edge
    expect(cpu.snapshot().timers.t0.tl).toBe(1);
  });

  it('timer 0 in mode 3: TH0 is gated by TR1 and sets TF1', () => {
    // TMOD=03h ; TH0=FFh ; SETB TR1 -> TH0 overflows on the next cycle
    const cpu = cpuWith([0x75, 0x89, 0x03, 0x75, 0x8c, 0xff, 0xd2, 0x8e]);
    steps(cpu, 3); // SETB TR1 ticks once: TH0 FFh -> 00h
    const s = cpu.snapshot();
    expect(s.timers.t0.th).toBe(0);
    expect(s.timers.t1.overflowFlag).toBe(true);
  });
});

describe('UART mode 1', () => {
  it('emits the SBUF byte and sets TI after exactly 960 cycles', () => {
    const cpu = cpuWith([0x75, 0x98, 0x40, 0x75, 0x99, 0x41]);
    const sent: number[] = [];
    cpu.onSerialTx((b) => sent.push(b));
    steps(cpu, 2); // MOV SCON,#40h ; MOV SBUF,#41h
    expect(sent).toEqual([0x41]);
    expect(cpu.snapshot().warnings).toEqual([]);
    steps(cpu, 959);
    expect(cpu.snapshot().uart.scon & 0x02).toBe(0);
    cpu.step();
    expect(cpu.snapshot().uart.scon & 0x02).toBe(0x02);
  });

  it('onPortWrite reports every port latch write with its cycle', () => {
    // MOV P1,#55h (2 cycles) ; CPL P2.0 (1 cycle) ; MOV 30h,#1 (not a port)
    const cpu = cpuWith([0x75, 0x90, 0x55, 0xb2, 0xa0, 0x75, 0x30, 0x01]);
    const seen: [number, number, number][] = [];
    cpu.onPortWrite((port, value, cycle) => seen.push([port, value, cycle]));
    steps(cpu, 3);
    expect(seen).toEqual([[1, 0x55, 2], [2, 0xfe, 3]]);
  });

  it('unsubscribe stops delivery', () => {
    const cpu = cpuWith([0x75, 0x99, 0x41]);
    const sent: number[] = [];
    const off = cpu.onSerialTx((b) => sent.push(b));
    off();
    cpu.step();
    expect(sent).toEqual([]);
  });

  it('writing SBUF outside mode 1 still sends but warns', () => {
    const cpu = cpuWith([0x75, 0x99, 0x41]);
    const sent: number[] = [];
    cpu.onSerialTx((b) => sent.push(b));
    cpu.step();
    expect(sent).toEqual([0x41]);
    expect(cpu.snapshot().warnings.some((w) => w.includes('mode 1'))).toBe(true);
  });

  it('serialRx with REN sets RI and SBUF reads the receive buffer', () => {
    const cpu = cpuWith([0x75, 0x98, 0x50, 0xe5, 0x99]);
    cpu.step();
    cpu.serialRx(0x42);
    expect(cpu.snapshot().uart.scon & 0x01).toBe(1);
    cpu.step();
    expect(cpu.snapshot().a).toBe(0x42);
  });

  it('drops a byte with a warning when RI is still set', () => {
    const cpu = cpuWith([0x75, 0x98, 0x50]);
    cpu.step();
    cpu.serialRx(1);
    cpu.serialRx(2);
    const s = cpu.snapshot();
    expect(s.uart.rxBuf).toBe(1);
    expect(s.warnings.some((w) => w.includes('dropped'))).toBe(true);
  });
});

describe('interrupts', () => {
  /** `reload` is TH0; FFh makes Timer 0 overflow on every cycle, even during vectoring. */
  const timer0Program = (reload = 0xff): ReturnType<typeof cpuWith> => {
    const cpu = cpuWith([0x02, 0x00, 0x30]); // LJMP 0030h
    cpu.loadBinary(Uint8Array.from([0x32]), 0x0b); // RETI at the Timer 0 vector
    cpu.loadBinary(
      Uint8Array.from([
        0x75, 0x89, 0x02, // TMOD = mode 2
        0x75, 0x8c, reload, // TH0
        0x75, 0x8a, 0xff, // TL0
        0x75, 0xa8, 0x82, // IE = EA | ET0
        0xd2, 0x8c,       // SETB TR0 -> overflow on the next tick
      ]),
      0x30,
    );
    return cpu;
  };

  it('Timer 0 overflow vectors to 000Bh, clears TF0 and costs 2 extra cycles', () => {
    const cpu = timer0Program(0xf0);
    steps(cpu, 6); // LJMP + 4 MOVs + SETB TR0 (vectors)
    const s = cpu.snapshot();
    expect(s.pc).toBe(0x0b);
    expect(s.timers.t0.overflowFlag).toBe(false);
    expect(s.sp).toBe(9);
    expect(s.iram[8]).toBe(0x3e);
    expect(s.iram[9]).toBe(0x00);
    expect(s.cycles).toBe(13); // LJMP 2 + four MOVs 8 + SETB 1 + vectoring 2
  });

  it('RETI is followed by one more instruction before the next interrupt', () => {
    const cpu = timer0Program();
    steps(cpu, 6);
    cpu.step(); // RETI
    expect(cpu.snapshot().pc).toBe(0x3e);
    cpu.step(); // one NOP runs first
    const s = cpu.snapshot();
    expect(s.pc).toBe(0x0b);
    expect(s.iram[8]).toBe(0x3f);
  });

  it('serves IE0, TF0, IE1, TF1, serial in fixed order and keeps the other flags', () => {
    // TCON = TF1|TF0 ; IE = EA|ET1|ET0 ; NOP
    const cpu = cpuWith([0x75, 0x88, 0xa0, 0x75, 0xa8, 0x8a, 0x00]);
    steps(cpu, 3);
    const s = cpu.snapshot();
    expect(s.pc).toBe(0x0b);
    expect(s.timers.t0.overflowFlag).toBe(false);
    expect(s.timers.t1.overflowFlag).toBe(true);
  });

  it('a high-priority request preempts a low-priority handler', () => {
    // IP = PT1 ; IE = EA|ET0|ET1 ; TCON = TF0 -> enters the Timer 0 handler; then TF1 preempts it
    const cpu = cpuWith([0x75, 0xb8, 0x08, 0x75, 0xa8, 0x8a, 0x75, 0x88, 0x20, 0x00]);
    cpu.loadBinary(Uint8Array.from([0x75, 0x88, 0x80, 0x00, 0x00]), 0x0b); // handler sets TF1
    steps(cpu, 3); // writes to IP and IE defer the check; the TCON write does not
    expect(cpu.snapshot().pc).toBe(0x0b);
    cpu.step(); // MOV TCON,#80h inside the handler
    const s = cpu.snapshot();
    expect(s.pc).toBe(0x1b);
    expect(s.timers.t1.overflowFlag).toBe(false);
  });

  it('serial interrupt vectors to 0023h without clearing TI', () => {
    // SCON=40h ; IE=EA|ES ; SBUF=41h ; SJMP $ (so 0023h is only reached by the interrupt)
    const cpu = cpuWith([0x75, 0x98, 0x40, 0x75, 0xa8, 0x90, 0x75, 0x99, 0x41, 0x80, 0xfe]);
    const r = cpu.run(5000, new Set([0x23]));
    expect(r.stop).toBe('Breakpoint');
    expect(cpu.snapshot().uart.scon & 0x02).toBe(0x02);
  });

  it('an idle SJMP $ is not reported as a self-loop while interrupts are enabled', () => {
    const cpu = cpuWith([0x75, 0xa8, 0x82, 0x80, 0xfe]);
    steps(cpu, 1);
    expect(cpu.step().stop).toBeUndefined();
  });
});
