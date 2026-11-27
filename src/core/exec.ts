// Instruction semantics. PC has already been advanced to `pcNext` when execute() runs,
// so relative branches and AJMP/ACALL use the address of the next instruction.

import { returnFromInterrupt } from './interrupts';
import {
  getA, getDptr, getFlag, popByte, pushByte, readBit, readDirect, readIndirect, reg,
  setA, setDptr, setFlag, setReg, writeBit, writeDirect, writeIndirect, readCode, sfrRaw,
} from './memory';
import { PSW_MASK, SFR } from './sfr';
import type { CpuState } from './state';

const CY = PSW_MASK.CY;
const AC = PSW_MASK.AC;
const OV = PSW_MASK.OV;

function addWithCarry(s: CpuState, src: number, carryIn: number): void {
  const a = getA(s);
  const r = a + src + carryIn;
  setFlag(s, CY, r > 0xff);
  setFlag(s, AC, (a & 0x0f) + (src & 0x0f) + carryIn > 0x0f);
  setFlag(s, OV, ((a ^ r) & (src ^ r) & 0x80) !== 0);
  setA(s, r);
}

function subtractWithBorrow(s: CpuState, src: number): void {
  const a = getA(s);
  const cin = getFlag(s, CY) ? 1 : 0;
  const r = a - src - cin;
  setFlag(s, CY, r < 0);
  setFlag(s, AC, (a & 0x0f) - (src & 0x0f) - cin < 0);
  setFlag(s, OV, ((a ^ src) & (a ^ r) & 0x80) !== 0);
  setA(s, r);
}

function decimalAdjust(s: CpuState): void {
  let a = getA(s);
  let cy = getFlag(s, CY);
  if ((a & 0x0f) > 9 || getFlag(s, AC)) {
    a += 0x06;
    if (a > 0xff) cy = true;
    a &= 0xff;
  }
  if ((a >> 4) > 9 || cy) {
    a += 0x60;
    if (a > 0xff) cy = true;
    a &= 0xff;
  }
  setA(s, a);
  setFlag(s, CY, cy);
}

export function execute(s: CpuState, op: number, b1: number, b2: number, pcNext: number): void {
  const lo = op & 0x0f;
  const hi = op >> 4;
  const relTo = (b: number): number => (pcNext + ((b << 24) >> 24)) & 0xffff;
  const ptr = (i: number): number => reg(s, i & 1);

  /** Source operand for the A,<src> families at x4..xF (ADD, ADDC, SUBB, ORL, ANL, XRL). */
  const srcOperand = (): number => {
    if (lo === 0x4) return b1;
    if (lo === 0x5) return readDirect(s, b1);
    if (lo <= 0x7) return readIndirect(s, ptr(lo));
    return reg(s, lo & 7);
  };

  switch (op) {
    case 0x00: // NOP
      return;

    // --- branches ---
    case 0x02: s.pc = (b1 << 8) | b2; return;
    case 0x12:
      pushByte(s, pcNext & 0xff);
      pushByte(s, pcNext >> 8);
      s.pc = (b1 << 8) | b2;
      return;
    case 0x22: {
      const high = popByte(s);
      const low = popByte(s);
      s.pc = ((high << 8) | low) & 0xffff;
      return;
    }
    case 0x32: returnFromInterrupt(s); return;
    case 0x73: s.pc = (getA(s) + getDptr(s)) & 0xffff; return;
    case 0x80: s.pc = relTo(b1); return;
    case 0x40: if (getFlag(s, CY)) s.pc = relTo(b1); return;
    case 0x50: if (!getFlag(s, CY)) s.pc = relTo(b1); return;
    case 0x60: if (getA(s) === 0) s.pc = relTo(b1); return;
    case 0x70: if (getA(s) !== 0) s.pc = relTo(b1); return;
    case 0x20: if (readBit(s, b1)) s.pc = relTo(b2); return;
    case 0x30: if (!readBit(s, b1)) s.pc = relTo(b2); return;
    case 0x10:
      if (readBit(s, b1, true)) {
        writeBit(s, b1, false);
        s.pc = relTo(b2);
      }
      return;
    case 0xd5: {
      const v = (readDirect(s, b1, true) - 1) & 0xff;
      writeDirect(s, b1, v);
      if (v !== 0) s.pc = relTo(b2);
      return;
    }

    // --- rotates, accumulator ops ---
    case 0x03: { const a = getA(s); setA(s, (a >> 1) | (a << 7)); return; }
    case 0x13: {
      const a = getA(s);
      const cy = getFlag(s, CY) ? 0x80 : 0;
      setFlag(s, CY, (a & 1) !== 0);
      setA(s, (a >> 1) | cy);
      return;
    }
    case 0x23: { const a = getA(s); setA(s, (a << 1) | (a >> 7)); return; }
    case 0x33: {
      const a = getA(s);
      const cy = getFlag(s, CY) ? 1 : 0;
      setFlag(s, CY, (a & 0x80) !== 0);
      setA(s, (a << 1) | cy);
      return;
    }
    case 0xc4: { const a = getA(s); setA(s, (a << 4) | (a >> 4)); return; }
    case 0xd4: decimalAdjust(s); return;
    case 0xe4: setA(s, 0); return;
    case 0xf4: setA(s, ~getA(s)); return;
    case 0xa3: setDptr(s, (getDptr(s) + 1) & 0xffff); return;
    case 0xa4: {
      const p = getA(s) * sfrRaw(s, SFR.B);
      setA(s, p);
      writeDirect(s, SFR.B, p >> 8);
      setFlag(s, CY, false);
      setFlag(s, OV, p > 0xff);
      return;
    }
    case 0x84: {
      const a = getA(s);
      const b = sfrRaw(s, SFR.B);
      setFlag(s, CY, false);
      if (b === 0) {
        setFlag(s, OV, true); // A and B are left unchanged (documented policy)
        return;
      }
      setA(s, Math.floor(a / b));
      writeDirect(s, SFR.B, a % b);
      setFlag(s, OV, false);
      return;
    }

    // --- logical with direct destination ---
    case 0x42: writeDirect(s, b1, readDirect(s, b1, true) | getA(s)); return;
    case 0x43: writeDirect(s, b1, readDirect(s, b1, true) | b2); return;
    case 0x52: writeDirect(s, b1, readDirect(s, b1, true) & getA(s)); return;
    case 0x53: writeDirect(s, b1, readDirect(s, b1, true) & b2); return;
    case 0x62: writeDirect(s, b1, readDirect(s, b1, true) ^ getA(s)); return;
    case 0x63: writeDirect(s, b1, readDirect(s, b1, true) ^ b2); return;

    // --- boolean ---
    case 0x72: if (readBit(s, b1)) setFlag(s, CY, true); return;
    case 0x82: if (!readBit(s, b1)) setFlag(s, CY, false); return;
    case 0xa0: if (!readBit(s, b1)) setFlag(s, CY, true); return;
    case 0xb0: if (readBit(s, b1)) setFlag(s, CY, false); return;
    case 0x92: writeBit(s, b1, getFlag(s, CY)); return;
    case 0xa2: setFlag(s, CY, readBit(s, b1)); return;
    case 0xb2: writeBit(s, b1, !readBit(s, b1, true)); return;
    case 0xb3: setFlag(s, CY, !getFlag(s, CY)); return;
    case 0xc2: writeBit(s, b1, false); return;
    case 0xc3: setFlag(s, CY, false); return;
    case 0xd2: writeBit(s, b1, true); return;
    case 0xd3: setFlag(s, CY, true); return;

    // --- data transfer ---
    case 0x74: setA(s, b1); return;
    case 0x75: writeDirect(s, b1, b2); return;
    case 0x76:
    case 0x77: writeIndirect(s, ptr(lo), b1); return;
    case 0x85: writeDirect(s, b2, readDirect(s, b1)); return; // encoded: src, dst
    case 0x86:
    case 0x87: writeDirect(s, b1, readIndirect(s, ptr(lo))); return;
    case 0x90: setDptr(s, (b1 << 8) | b2); return;
    case 0x83: setA(s, readCode(s, pcNext + getA(s))); return;
    case 0x93: setA(s, readCode(s, getDptr(s) + getA(s))); return;
    case 0xa6:
    case 0xa7: writeIndirect(s, ptr(lo), readDirect(s, b1)); return;
    case 0xc0: pushByte(s, readDirect(s, b1)); return;
    case 0xd0: writeDirect(s, b1, popByte(s)); return;
    case 0xc5: { const v = readDirect(s, b1); writeDirect(s, b1, getA(s)); setA(s, v); return; }
    case 0xc6:
    case 0xc7: {
      const addr = ptr(lo);
      const v = readIndirect(s, addr);
      writeIndirect(s, addr, getA(s));
      setA(s, v);
      return;
    }
    case 0xd6:
    case 0xd7: {
      const addr = ptr(lo);
      const m = readIndirect(s, addr);
      const a = getA(s);
      writeIndirect(s, addr, (m & 0xf0) | (a & 0x0f));
      setA(s, (a & 0xf0) | (m & 0x0f));
      return;
    }
    case 0xe0: setA(s, s.xram[getDptr(s)]!); return;
    case 0xe2:
    case 0xe3: setA(s, s.xram[(sfrRaw(s, SFR.P2) << 8) | ptr(lo)]!); return; // P2 supplies the high byte
    case 0xf0: s.xram[getDptr(s)] = getA(s); return;
    case 0xf2:
    case 0xf3: s.xram[(sfrRaw(s, SFR.P2) << 8) | ptr(lo)] = getA(s); return;
    case 0xe5: setA(s, readDirect(s, b1)); return;
    case 0xe6:
    case 0xe7: setA(s, readIndirect(s, ptr(lo))); return;
    case 0xf5: writeDirect(s, b1, getA(s)); return;
    case 0xf6:
    case 0xf7: writeIndirect(s, ptr(lo), getA(s)); return;

    case 0xa5: // reserved; step() halts before reaching here
      return;

    default:
      break;
  }

  // --- families ---
  if (lo === 0x1) {
    // AJMP (even high nibble) / ACALL (odd high nibble)
    const addr11 = (((op >> 5) & 7) << 8) | b1;
    if ((hi & 1) === 1) {
      pushByte(s, pcNext & 0xff);
      pushByte(s, pcNext >> 8);
    }
    s.pc = (pcNext & 0xf800) | addr11;
    return;
  }

  if (hi <= 0x1 && lo >= 0x4) {
    // INC / DEC
    const d = hi === 0 ? 1 : -1;
    if (lo === 0x4) setA(s, getA(s) + d);
    else if (lo === 0x5) writeDirect(s, b1, readDirect(s, b1, true) + d);
    else if (lo <= 0x7) {
      const addr = ptr(lo);
      writeIndirect(s, addr, readIndirect(s, addr) + d);
    } else setReg(s, lo & 7, reg(s, lo & 7) + d);
    return;
  }

  if (lo >= 0x4) {
    switch (hi) {
      case 0x2: addWithCarry(s, srcOperand(), 0); return;
      case 0x3: addWithCarry(s, srcOperand(), getFlag(s, CY) ? 1 : 0); return;
      case 0x9: subtractWithBorrow(s, srcOperand()); return;
      case 0x4: setA(s, getA(s) | srcOperand()); return;
      case 0x5: setA(s, getA(s) & srcOperand()); return;
      case 0x6: setA(s, getA(s) ^ srcOperand()); return;
      default: break;
    }
  }

  if (hi === 0x7 && lo >= 0x8) { setReg(s, lo & 7, b1); return; } // MOV Rn,#data
  if (hi === 0x8 && lo >= 0x8) { writeDirect(s, b1, reg(s, lo & 7)); return; } // MOV direct,Rn
  if (hi === 0xa && lo >= 0x8) { setReg(s, lo & 7, readDirect(s, b1)); return; } // MOV Rn,direct
  if (hi === 0xc && lo >= 0x8) { // XCH A,Rn
    const v = reg(s, lo & 7);
    setReg(s, lo & 7, getA(s));
    setA(s, v);
    return;
  }
  if (hi === 0xd && lo >= 0x8) { // DJNZ Rn,rel
    const v = (reg(s, lo & 7) - 1) & 0xff;
    setReg(s, lo & 7, v);
    if (v !== 0) s.pc = relTo(b1);
    return;
  }
  if (hi === 0xe && lo >= 0x8) { setA(s, reg(s, lo & 7)); return; } // MOV A,Rn
  if (hi === 0xf && lo >= 0x8) { setReg(s, lo & 7, getA(s)); return; } // MOV Rn,A

  if (hi === 0xb && lo >= 0x4) {
    // CJNE: dest, src
    let dest: number;
    let src: number;
    if (lo === 0x4) { dest = getA(s); src = b1; }
    else if (lo === 0x5) { dest = getA(s); src = readDirect(s, b1); }
    else if (lo <= 0x7) { dest = readIndirect(s, ptr(lo)); src = b1; }
    else { dest = reg(s, lo & 7); src = b1; }
    setFlag(s, CY, dest < src);
    if (dest !== src) s.pc = relTo(b2);
    return;
  }
}
