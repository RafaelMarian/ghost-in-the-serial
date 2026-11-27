// Memory model: direct / indirect / bit addressing, register banks, ports.

import { IMPLEMENTED_SFRS, PSW_MASK, SFR } from './sfr';
import { warn, type CpuState } from './state';
import { uartWrite } from './uart';

const hex2 = (v: number): string => v.toString(16).toUpperCase().padStart(2, '0') + 'h';

export function parity(v: number): number {
  let x = v & 0xff;
  x ^= x >> 4;
  x ^= x >> 2;
  x ^= x >> 1;
  return x & 1;
}

/** Raw stored SFR byte (no side effects). */
export function sfrRaw(s: CpuState, addr: number): number {
  return s.sfr[addr - 0x80]!;
}

export function setSfrRaw(s: CpuState, addr: number, v: number): void {
  s.sfr[addr - 0x80] = v & 0xff;
}

/** Code memory read; addresses past the configured code size read as 00h. */
export function readCode(s: CpuState, addr: number): number {
  const a = addr & 0xffff;
  return a < s.code.length ? s.code[a]! : 0;
}

export function getA(s: CpuState): number {
  return s.sfr[SFR.ACC - 0x80]!;
}

export function setA(s: CpuState, v: number): void {
  s.sfr[SFR.ACC - 0x80] = v & 0xff;
}

export function getPsw(s: CpuState): number {
  const raw = s.sfr[SFR.PSW - 0x80]!;
  return (raw & ~PSW_MASK.P) | parity(getA(s));
}

export function getSp(s: CpuState): number {
  return s.sfr[SFR.SP - 0x80]!;
}

export function setSp(s: CpuState, v: number): void {
  s.sfr[SFR.SP - 0x80] = v & 0xff;
}

export function getDptr(s: CpuState): number {
  return (s.sfr[SFR.DPH - 0x80]! << 8) | s.sfr[SFR.DPL - 0x80]!;
}

export function setDptr(s: CpuState, v: number): void {
  s.sfr[SFR.DPH - 0x80] = (v >> 8) & 0xff;
  s.sfr[SFR.DPL - 0x80] = v & 0xff;
}

export function getBank(s: CpuState): number {
  return (getPsw(s) >> 3) & 3;
}

export function getFlag(s: CpuState, mask: number): boolean {
  return (getPsw(s) & mask) !== 0;
}

export function setFlag(s: CpuState, mask: number, on: boolean): void {
  const i = SFR.PSW - 0x80;
  const raw = s.sfr[i]!;
  s.sfr[i] = on ? raw | mask : raw & ~mask & 0xff;
}

export function reg(s: CpuState, n: number): number {
  return s.iram[getBank(s) * 8 + (n & 7)]!;
}

export function setReg(s: CpuState, n: number, v: number): void {
  s.iram[getBank(s) * 8 + (n & 7)] = v & 0xff;
}

export function readPortLatch(s: CpuState, port: 0 | 1 | 2 | 3): number {
  return s.sfr[port * 0x10]!; // P0=80h, P1=90h, P2=A0h, P3=B0h
}

export function readPortPin(s: CpuState, port: 0 | 1 | 2 | 3): number {
  return readPortLatch(s, port) & s.portPins[port];
}

/** Direct read. `latch=true` is used by read-modify-write instructions. */
export function readDirect(s: CpuState, addr: number, latch = false): number {
  addr &= 0xff;
  if (addr < 0x80) return s.iram[addr]!;
  if (!IMPLEMENTED_SFRS.has(addr)) {
    warn(s, `read of unimplemented SFR ${hex2(addr)}`);
    return 0;
  }
  switch (addr) {
    case SFR.P0:
    case SFR.P1:
    case SFR.P2:
    case SFR.P3:
      return latch ? sfrRaw(s, addr) : sfrRaw(s, addr) & s.portPins[(addr - 0x80) >> 4]!;
    case SFR.PSW:
      return getPsw(s);
    case SFR.SBUF:
      return s.uart.rxBuf;
    default:
      return sfrRaw(s, addr);
  }
}

export function writeDirect(s: CpuState, addr: number, value: number): void {
  addr &= 0xff;
  const v = value & 0xff;
  if (addr < 0x80) {
    s.iram[addr] = v;
    return;
  }
  if (!IMPLEMENTED_SFRS.has(addr)) {
    warn(s, `write to unimplemented SFR ${hex2(addr)} ignored`);
    return;
  }
  if (addr === SFR.SBUF) {
    uartWrite(s, v);
    return;
  }
  if (addr === SFR.IE || addr === SFR.IP) s.irq.blockNext = true;
  setSfrRaw(s, addr, v);
  if ((addr & 0x0f) === 0 && addr <= SFR.P3 && s.portListeners.size > 0) {
    const port = ((addr - 0x80) >> 4) as 0 | 1 | 2 | 3;
    const cycle = s.cycles + s.instrCycles;
    for (const cb of s.portListeners) cb(port, v, cycle);
  }
}

export function readIndirect(s: CpuState, addr: number): number {
  addr &= 0xff;
  if (addr < 0x80 || s.variant === '8052') return s.iram[addr]!;
  warn(s, `indirect access to ${hex2(addr)}: no upper RAM on 8051`);
  return 0;
}

export function writeIndirect(s: CpuState, addr: number, value: number): void {
  addr &= 0xff;
  if (addr < 0x80 || s.variant === '8052') {
    s.iram[addr] = value & 0xff;
    return;
  }
  warn(s, `indirect access to ${hex2(addr)}: no upper RAM on 8051`);
}

/** Pre-increment SP, then write indirectly. */
export function pushByte(s: CpuState, v: number): void {
  const sp = (getSp(s) + 1) & 0xff;
  setSp(s, sp);
  writeIndirect(s, sp, v);
}

/** Read indirectly, then post-decrement SP. */
export function popByte(s: CpuState): number {
  const sp = getSp(s);
  const v = readIndirect(s, sp);
  setSp(s, (sp - 1) & 0xff);
  return v;
}

/** Byte address and bit index for a bit address. */
export function bitLocation(bitAddr: number): { addr: number; bit: number } {
  bitAddr &= 0xff;
  return bitAddr < 0x80
    ? { addr: 0x20 + (bitAddr >> 3), bit: bitAddr & 7 }
    : { addr: bitAddr & 0xf8, bit: bitAddr & 7 };
}

export function readBit(s: CpuState, bitAddr: number, latch = false): boolean {
  const { addr, bit } = bitLocation(bitAddr);
  return ((readDirect(s, addr, latch) >> bit) & 1) !== 0;
}

/** Writes always read the latch first (read-modify-write). */
export function writeBit(s: CpuState, bitAddr: number, on: boolean): void {
  const { addr, bit } = bitLocation(bitAddr);
  const old = readDirect(s, addr, true);
  writeDirect(s, addr, on ? old | (1 << bit) : old & ~(1 << bit));
}
