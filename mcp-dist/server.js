var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const table = new Array(256).fill(void 0);
function def(op, template, bytes, cycles, kinds = []) {
  table[op] = { op, template, bytes, cycles, kinds };
}
function accForms(hi, name, cycles = 1) {
  const b = hi << 4;
  def(b | 4, `${name} A,#$0`, 2, cycles, ["imm"]);
  def(b | 5, `${name} A,$0`, 2, cycles, ["direct"]);
  def(b | 6, `${name} A,@R0`, 1, cycles);
  def(b | 7, `${name} A,@R1`, 1, cycles);
  for (let n = 0; n < 8; n++) def(b | 8 + n, `${name} A,R${n}`, 1, cycles);
}
function incDec(hi, name) {
  const b = hi << 4;
  def(b | 4, `${name} A`, 1, 1);
  def(b | 5, `${name} $0`, 2, 1, ["direct"]);
  def(b | 6, `${name} @R0`, 1, 1);
  def(b | 7, `${name} @R1`, 1, 1);
  for (let n = 0; n < 8; n++) def(b | 8 + n, `${name} R${n}`, 1, 1);
}
incDec(0, "INC");
incDec(1, "DEC");
accForms(2, "ADD");
accForms(3, "ADDC");
accForms(9, "SUBB");
def(163, "INC DPTR", 1, 2);
def(164, "MUL AB", 1, 4);
def(132, "DIV AB", 1, 4);
def(212, "DA A", 1, 1);
accForms(4, "ORL");
accForms(5, "ANL");
accForms(6, "XRL");
for (const [hi, name] of [[4, "ORL"], [5, "ANL"], [6, "XRL"]]) {
  def(hi << 4 | 2, `${name} $0,A`, 2, 1, ["direct"]);
  def(hi << 4 | 3, `${name} $0,#$1`, 3, 2, ["direct", "imm"]);
}
def(3, "RR A", 1, 1);
def(19, "RRC A", 1, 1);
def(35, "RL A", 1, 1);
def(51, "RLC A", 1, 1);
def(196, "SWAP A", 1, 1);
def(228, "CLR A", 1, 1);
def(244, "CPL A", 1, 1);
def(116, "MOV A,#$0", 2, 1, ["imm"]);
def(117, "MOV $0,#$1", 3, 2, ["direct", "imm"]);
def(118, "MOV @R0,#$0", 2, 1, ["imm"]);
def(119, "MOV @R1,#$0", 2, 1, ["imm"]);
def(133, "MOV $1,$0", 3, 2, ["direct", "direct"]);
def(134, "MOV $0,@R0", 2, 2, ["direct"]);
def(135, "MOV $0,@R1", 2, 2, ["direct"]);
def(144, "MOV DPTR,#$0", 3, 2, ["imm16"]);
def(166, "MOV @R0,$0", 2, 2, ["direct"]);
def(167, "MOV @R1,$0", 2, 2, ["direct"]);
def(229, "MOV A,$0", 2, 1, ["direct"]);
def(230, "MOV A,@R0", 1, 1);
def(231, "MOV A,@R1", 1, 1);
def(245, "MOV $0,A", 2, 1, ["direct"]);
def(246, "MOV @R0,A", 1, 1);
def(247, "MOV @R1,A", 1, 1);
for (let n = 0; n < 8; n++) {
  def(120 + n, `MOV R${n},#$0`, 2, 1, ["imm"]);
  def(136 + n, `MOV $0,R${n}`, 2, 2, ["direct"]);
  def(168 + n, `MOV R${n},$0`, 2, 2, ["direct"]);
  def(232 + n, `MOV A,R${n}`, 1, 1);
  def(248 + n, `MOV R${n},A`, 1, 1);
  def(200 + n, `XCH A,R${n}`, 1, 1);
}
def(131, "MOVC A,@A+PC", 1, 2);
def(147, "MOVC A,@A+DPTR", 1, 2);
def(224, "MOVX A,@DPTR", 1, 2);
def(226, "MOVX A,@R0", 1, 2);
def(227, "MOVX A,@R1", 1, 2);
def(240, "MOVX @DPTR,A", 1, 2);
def(242, "MOVX @R0,A", 1, 2);
def(243, "MOVX @R1,A", 1, 2);
def(192, "PUSH $0", 2, 2, ["direct"]);
def(208, "POP $0", 2, 2, ["direct"]);
def(197, "XCH A,$0", 2, 1, ["direct"]);
def(198, "XCH A,@R0", 1, 1);
def(199, "XCH A,@R1", 1, 1);
def(214, "XCHD A,@R0", 1, 1);
def(215, "XCHD A,@R1", 1, 1);
def(16, "JBC $0,$1", 3, 2, ["bit", "rel"]);
def(32, "JB $0,$1", 3, 2, ["bit", "rel"]);
def(48, "JNB $0,$1", 3, 2, ["bit", "rel"]);
def(64, "JC $0", 2, 2, ["rel"]);
def(80, "JNC $0", 2, 2, ["rel"]);
def(114, "ORL C,$0", 2, 2, ["bit"]);
def(130, "ANL C,$0", 2, 2, ["bit"]);
def(146, "MOV $0,C", 2, 2, ["bit"]);
def(160, "ORL C,/$0", 2, 2, ["bit"]);
def(162, "MOV C,$0", 2, 1, ["bit"]);
def(176, "ANL C,/$0", 2, 2, ["bit"]);
def(178, "CPL $0", 2, 1, ["bit"]);
def(179, "CPL C", 1, 1);
def(194, "CLR $0", 2, 1, ["bit"]);
def(195, "CLR C", 1, 1);
def(210, "SETB $0", 2, 1, ["bit"]);
def(211, "SETB C", 1, 1);
for (let hi = 0; hi < 16; hi++) {
  def(hi << 4 | 1, `${hi % 2 === 0 ? "AJMP" : "ACALL"} $0`, 2, 2, ["addr11"]);
}
def(2, "LJMP $0", 3, 2, ["addr16"]);
def(18, "LCALL $0", 3, 2, ["addr16"]);
def(34, "RET", 1, 2);
def(50, "RETI", 1, 2);
def(96, "JZ $0", 2, 2, ["rel"]);
def(112, "JNZ $0", 2, 2, ["rel"]);
def(115, "JMP @A+DPTR", 1, 2);
def(128, "SJMP $0", 2, 2, ["rel"]);
def(180, "CJNE A,#$0,$1", 3, 2, ["imm", "rel"]);
def(181, "CJNE A,$0,$1", 3, 2, ["direct", "rel"]);
def(182, "CJNE @R0,#$0,$1", 3, 2, ["imm", "rel"]);
def(183, "CJNE @R1,#$0,$1", 3, 2, ["imm", "rel"]);
for (let n = 0; n < 8; n++) {
  def(184 + n, `CJNE R${n},#$0,$1`, 3, 2, ["imm", "rel"]);
  def(216 + n, `DJNZ R${n},$0`, 2, 2, ["rel"]);
}
def(213, "DJNZ $0,$1", 3, 2, ["direct", "rel"]);
def(0, "NOP", 1, 1);
const OPCODES = table;
const SFR = {
  P0: 128,
  SP: 129,
  DPL: 130,
  DPH: 131,
  PCON: 135,
  TCON: 136,
  TMOD: 137,
  TL0: 138,
  TL1: 139,
  TH0: 140,
  TH1: 141,
  P1: 144,
  SCON: 152,
  SBUF: 153,
  P2: 160,
  IE: 168,
  P3: 176,
  IP: 184,
  PSW: 208,
  ACC: 224,
  B: 240
};
const IMPLEMENTED_SFRS = new Set(Object.values(SFR));
const TCON_MASK = {
  IT0: 1,
  IE0: 2,
  IT1: 4,
  IE1: 8,
  TR0: 16,
  TF0: 32,
  TR1: 64,
  TF1: 128
};
const SCON_MASK = {
  RI: 1,
  TI: 2,
  REN: 16,
  SM1: 64,
  SM0: 128
};
const IE_MASK = {
  EX0: 1,
  ET0: 2,
  EX1: 4,
  ET1: 8,
  ES: 16,
  EA: 128
};
const PSW_MASK = {
  P: 1,
  OV: 4,
  RS0: 8,
  RS1: 16,
  F0: 32,
  AC: 64,
  CY: 128
};
const BIT = {
  IT0: 136,
  IE0: 137,
  IT1: 138,
  IE1: 139,
  TR0: 140,
  TF0: 141,
  TR1: 142,
  TF1: 143,
  RI: 152,
  TI: 153,
  RB8: 154,
  TB8: 155,
  REN: 156,
  SM2: 157,
  SM1: 158,
  SM0: 159,
  EX0: 168,
  ET0: 169,
  EX1: 170,
  ET1: 171,
  ES: 172,
  EA: 175,
  PX0: 184,
  PT0: 185,
  PX1: 186,
  PT1: 187,
  PS: 188,
  P: 208,
  OV: 210,
  RS0: 211,
  RS1: 212,
  F0: 213,
  AC: 214,
  CY: 215
};
const VECTOR = { EX0: 3, TF0: 11, EX1: 19, TF1: 27, SERIAL: 35 };
const SFR_NAMES = {
  128: "P0",
  129: "SP",
  130: "DPL",
  131: "DPH",
  135: "PCON",
  136: "TCON",
  137: "TMOD",
  138: "TL0",
  139: "TL1",
  140: "TH0",
  141: "TH1",
  144: "P1",
  152: "SCON",
  153: "SBUF",
  160: "P2",
  168: "IE",
  176: "P3",
  184: "IP",
  208: "PSW",
  224: "ACC",
  240: "B"
};
const NAMED_BITS = {};
for (const [name, addr] of Object.entries(BIT)) NAMED_BITS[addr] = name;
NAMED_BITS[209] = "PSW.1";
function bitName(bitAddr) {
  const named = NAMED_BITS[bitAddr];
  if (named !== void 0) return named;
  const bit = bitAddr & 7;
  if (bitAddr < 128) {
    const byte = 32 + (bitAddr >> 3);
    return `${byte.toString(16).toUpperCase()}h.${bit}`;
  }
  const base = bitAddr & 248;
  const sfrName = SFR_NAMES[base];
  if (sfrName !== void 0) return `${sfrName}.${bit}`;
  const digits = base.toString(16).toUpperCase();
  return `${/^[A-F]/.test(digits) ? "0" : ""}${digits}h.${bit}`;
}
function hex8(v) {
  const s = (v & 255).toString(16).toUpperCase().padStart(2, "0");
  return (/^[A-F]/.test(s) ? "0" : "") + s + "h";
}
function hex16(v) {
  const s = (v & 65535).toString(16).toUpperCase().padStart(4, "0");
  return (/^[A-F]/.test(s) ? "0" : "") + s + "h";
}
function directName(v) {
  return v >= 128 ? SFR_NAMES[v] ?? hex8(v) : hex8(v);
}
function disassemble(code, addr) {
  const at = addr & 65535;
  const byte = (i) => (code[at + i & 65535] ?? 0) & 255;
  const op = byte(0);
  const info = OPCODES[op];
  if (!info) {
    return { addr: at, text: `DB ${hex8(op)}`, bytes: [op], length: 1 };
  }
  const bytes = [];
  for (let i = 0; i < info.bytes; i++) bytes.push(byte(i));
  const next = at + info.bytes & 65535;
  const resolved = {};
  const fmt = (kind, index) => {
    const b = byte(1 + index);
    switch (kind) {
      case "direct":
        return directName(b);
      case "imm":
        return hex8(b);
      case "imm16":
        return hex16(byte(1) << 8 | byte(2));
      case "bit":
        return bitName(b);
      case "rel": {
        resolved.target = next + (b << 24 >> 24) & 65535;
        return hex16(resolved.target);
      }
      case "addr16": {
        resolved.target = byte(1) << 8 | byte(2);
        return hex16(resolved.target);
      }
      case "addr11": {
        resolved.target = next & 63488 | (op >> 5 & 7) << 8 | byte(1);
        return hex16(resolved.target);
      }
    }
  };
  const operands = info.kinds.map((k, i) => fmt(k, i));
  const text = info.template.replace(/\$(\d)/g, (_m, d) => operands[Number(d)] ?? "?");
  const line = { addr: at, text, bytes, length: info.bytes };
  if (resolved.target !== void 0) line.target = resolved.target;
  return line;
}
const MAX_WARNINGS = 64;
function createState(variant, codeSize) {
  return {
    code: new Uint8Array(codeSize),
    iram: new Uint8Array(256),
    sfr: new Uint8Array(128),
    xram: new Uint8Array(65536),
    pc: 0,
    cycles: 0,
    variant,
    portPins: [255, 255, 255, 255],
    irq: { inService: 0, blockNext: false },
    uart: { rxBuf: 0, txCountdown: 0 },
    halted: null,
    warnings: [],
    warnSet: /* @__PURE__ */ new Set(),
    instrCycles: 0,
    prev: { t0: true, t1: true, int0: true, int1: true },
    txListeners: /* @__PURE__ */ new Set(),
    portListeners: /* @__PURE__ */ new Set()
  };
}
function warn(s, msg) {
  if (s.warnSet.has(msg) || s.warnings.length >= MAX_WARNINGS) return;
  s.warnSet.add(msg);
  s.warnings.push(msg);
}
function resetState(s) {
  s.sfr.fill(0);
  s.sfr[SFR.SP - 128] = 7;
  s.sfr[SFR.P0 - 128] = 255;
  s.sfr[SFR.P1 - 128] = 255;
  s.sfr[SFR.P2 - 128] = 255;
  s.sfr[SFR.P3 - 128] = 255;
  s.pc = 0;
  s.cycles = 0;
  s.irq.inService = 0;
  s.irq.blockNext = false;
  s.uart.rxBuf = 0;
  s.uart.txCountdown = 0;
  s.halted = null;
  s.warnings.length = 0;
  s.warnSet.clear();
  s.instrCycles = 0;
  s.prev = { t0: true, t1: true, int0: true, int1: true };
}
const FRAME_CYCLES = 960;
const SCON_IDX = SFR.SCON - 128;
function uartWrite(s, value) {
  const byte = value & 255;
  const scon = s.sfr[SCON_IDX];
  if ((scon & (SCON_MASK.SM0 | SCON_MASK.SM1)) !== SCON_MASK.SM1) {
    warn(s, "SCON is not in mode 1: only UART mode 1 is modeled");
  }
  if (s.uart.txCountdown > 0) {
    warn(s, "SBUF written while the previous frame was still being sent");
  }
  s.uart.txCountdown = FRAME_CYCLES + s.instrCycles;
  for (const cb of s.txListeners) cb(byte);
}
function uartTick(s) {
  if (s.uart.txCountdown > 0) {
    s.uart.txCountdown--;
    if (s.uart.txCountdown === 0) s.sfr[SCON_IDX] = s.sfr[SCON_IDX] | SCON_MASK.TI;
  }
}
function uartReceive(s, value) {
  const scon = s.sfr[SCON_IDX];
  if ((scon & SCON_MASK.REN) !== 0 && (scon & SCON_MASK.RI) === 0) {
    s.uart.rxBuf = value & 255;
    s.sfr[SCON_IDX] = scon | SCON_MASK.RI;
  } else {
    warn(s, "serial byte dropped: REN=0 or RI still set");
  }
}
const hex2 = (v) => v.toString(16).toUpperCase().padStart(2, "0") + "h";
function parity(v) {
  let x = v & 255;
  x ^= x >> 4;
  x ^= x >> 2;
  x ^= x >> 1;
  return x & 1;
}
function sfrRaw(s, addr) {
  return s.sfr[addr - 128];
}
function setSfrRaw(s, addr, v) {
  s.sfr[addr - 128] = v & 255;
}
function readCode(s, addr) {
  const a = addr & 65535;
  return a < s.code.length ? s.code[a] : 0;
}
function getA(s) {
  return s.sfr[SFR.ACC - 128];
}
function setA(s, v) {
  s.sfr[SFR.ACC - 128] = v & 255;
}
function getPsw(s) {
  const raw = s.sfr[SFR.PSW - 128];
  return raw & -2 | parity(getA(s));
}
function getSp(s) {
  return s.sfr[SFR.SP - 128];
}
function setSp(s, v) {
  s.sfr[SFR.SP - 128] = v & 255;
}
function getDptr(s) {
  return s.sfr[SFR.DPH - 128] << 8 | s.sfr[SFR.DPL - 128];
}
function setDptr(s, v) {
  s.sfr[SFR.DPH - 128] = v >> 8 & 255;
  s.sfr[SFR.DPL - 128] = v & 255;
}
function getBank(s) {
  return getPsw(s) >> 3 & 3;
}
function getFlag(s, mask) {
  return (getPsw(s) & mask) !== 0;
}
function setFlag(s, mask, on) {
  const i = SFR.PSW - 128;
  const raw = s.sfr[i];
  s.sfr[i] = on ? raw | mask : raw & ~mask & 255;
}
function reg(s, n) {
  return s.iram[getBank(s) * 8 + (n & 7)];
}
function setReg(s, n, v) {
  s.iram[getBank(s) * 8 + (n & 7)] = v & 255;
}
function readDirect(s, addr, latch = false) {
  addr &= 255;
  if (addr < 128) return s.iram[addr];
  if (!IMPLEMENTED_SFRS.has(addr)) {
    warn(s, `read of unimplemented SFR ${hex2(addr)}`);
    return 0;
  }
  switch (addr) {
    case SFR.P0:
    case SFR.P1:
    case SFR.P2:
    case SFR.P3:
      return latch ? sfrRaw(s, addr) : sfrRaw(s, addr) & s.portPins[addr - 128 >> 4];
    case SFR.PSW:
      return getPsw(s);
    case SFR.SBUF:
      return s.uart.rxBuf;
    default:
      return sfrRaw(s, addr);
  }
}
function writeDirect(s, addr, value) {
  addr &= 255;
  const v = value & 255;
  if (addr < 128) {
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
  if ((addr & 15) === 0 && addr <= SFR.P3 && s.portListeners.size > 0) {
    const port = addr - 128 >> 4;
    const cycle = s.cycles + s.instrCycles;
    for (const cb of s.portListeners) cb(port, v, cycle);
  }
}
function readIndirect(s, addr) {
  addr &= 255;
  if (addr < 128 || s.variant === "8052") return s.iram[addr];
  warn(s, `indirect access to ${hex2(addr)}: no upper RAM on 8051`);
  return 0;
}
function writeIndirect(s, addr, value) {
  addr &= 255;
  if (addr < 128 || s.variant === "8052") {
    s.iram[addr] = value & 255;
    return;
  }
  warn(s, `indirect access to ${hex2(addr)}: no upper RAM on 8051`);
}
function pushByte(s, v) {
  const sp = getSp(s) + 1 & 255;
  setSp(s, sp);
  writeIndirect(s, sp, v);
}
function popByte(s) {
  const sp = getSp(s);
  const v = readIndirect(s, sp);
  setSp(s, sp - 1 & 255);
  return v;
}
function bitLocation(bitAddr) {
  bitAddr &= 255;
  return bitAddr < 128 ? { addr: 32 + (bitAddr >> 3), bit: bitAddr & 7 } : { addr: bitAddr & 248, bit: bitAddr & 7 };
}
function readBit(s, bitAddr, latch = false) {
  const { addr, bit } = bitLocation(bitAddr);
  return (readDirect(s, addr, latch) >> bit & 1) !== 0;
}
function writeBit(s, bitAddr, on) {
  const { addr, bit } = bitLocation(bitAddr);
  const old = readDirect(s, addr, true);
  writeDirect(s, addr, on ? old | 1 << bit : old & ~(1 << bit));
}
const TCON$1 = SFR.TCON - 128;
const TMOD = SFR.TMOD - 128;
const TL0 = SFR.TL0 - 128;
const TL1 = SFR.TL1 - 128;
const TH0 = SFR.TH0 - 128;
const TH1 = SFR.TH1 - 128;
function setTcon(s, mask) {
  s.sfr[TCON$1] = s.sfr[TCON$1] | mask;
}
function clearTcon(s, mask) {
  s.sfr[TCON$1] = s.sfr[TCON$1] & ~mask & 255;
}
function advance(s, tl, th, mode) {
  switch (mode) {
    case 0: {
      let v = (s.sfr[th] << 5 | s.sfr[tl] & 31) + 1;
      let ovf = false;
      if (v > 8191) {
        v = 0;
        ovf = true;
      }
      s.sfr[th] = v >> 5 & 255;
      s.sfr[tl] = s.sfr[tl] & 224 | v & 31;
      return ovf;
    }
    case 1: {
      let v = (s.sfr[th] << 8 | s.sfr[tl]) + 1;
      let ovf = false;
      if (v > 65535) {
        v = 0;
        ovf = true;
      }
      s.sfr[th] = v >> 8 & 255;
      s.sfr[tl] = v & 255;
      return ovf;
    }
    case 2: {
      const v = s.sfr[tl] + 1;
      if (v > 255) {
        s.sfr[tl] = s.sfr[th];
        return true;
      }
      s.sfr[tl] = v;
      return false;
    }
    default:
      return false;
  }
}
function timerCycle(s, pins, fall0, fall1) {
  const tmod = s.sfr[TMOD];
  const tcon = s.sfr[TCON$1];
  const mode0 = tmod & 3;
  const mode1 = tmod >> 4 & 3;
  const run0 = (tcon & TCON_MASK.TR0) !== 0 && ((tmod & 8) === 0 || pins.int0);
  const inc0 = run0 && ((tmod & 4) === 0 || fall0);
  if (inc0) {
    if (mode0 === 3) {
      const v = s.sfr[TL0] + 1;
      s.sfr[TL0] = v & 255;
      if (v > 255) setTcon(s, TCON_MASK.TF0);
    } else if (advance(s, TL0, TH0, mode0)) {
      setTcon(s, TCON_MASK.TF0);
    }
  }
  if (mode0 === 3 && (tcon & TCON_MASK.TR1) !== 0) {
    const v = s.sfr[TH0] + 1;
    s.sfr[TH0] = v & 255;
    if (v > 255) setTcon(s, TCON_MASK.TF1);
  }
  if (mode1 !== 3) {
    const t0Owns = mode0 === 3;
    const run1 = t0Owns || (tcon & TCON_MASK.TR1) !== 0 && ((tmod & 128) === 0 || pins.int1);
    const inc1 = run1 && ((tmod & 64) === 0 || fall1);
    if (inc1 && advance(s, TL1, TH1, mode1) && !t0Owns) setTcon(s, TCON_MASK.TF1);
  }
}
function sampleExternal(s, int0, int1) {
  const tcon = s.sfr[TCON$1];
  if ((tcon & TCON_MASK.IT0) !== 0) {
    if (s.prev.int0 && !int0) setTcon(s, TCON_MASK.IE0);
  } else if (!int0) setTcon(s, TCON_MASK.IE0);
  else clearTcon(s, TCON_MASK.IE0);
  if ((tcon & TCON_MASK.IT1) !== 0) {
    if (s.prev.int1 && !int1) setTcon(s, TCON_MASK.IE1);
  } else if (!int1) setTcon(s, TCON_MASK.IE1);
  else clearTcon(s, TCON_MASK.IE1);
}
function tickPeripherals(s, cycles) {
  const p3 = s.sfr[SFR.P3 - 128] & s.portPins[3];
  const int0 = (p3 & 4) !== 0;
  const int1 = (p3 & 8) !== 0;
  const t0 = (p3 & 16) !== 0;
  const t1 = (p3 & 32) !== 0;
  sampleExternal(s, int0, int1);
  const pins = { int0, int1 };
  for (let c = 0; c < cycles; c++) {
    const first = c === 0;
    timerCycle(s, pins, first && s.prev.t0 && !t0, first && s.prev.t1 && !t1);
    uartTick(s);
  }
  s.prev.t0 = t0;
  s.prev.t1 = t1;
  s.prev.int0 = int0;
  s.prev.int1 = int1;
}
const TCON = SFR.TCON - 128;
const SCON = SFR.SCON - 128;
const SOURCES = [
  {
    vector: VECTOR.EX0,
    enable: IE_MASK.EX0,
    pending: (s) => (s.sfr[TCON] & TCON_MASK.IE0) !== 0,
    ack: (s) => {
      if ((s.sfr[TCON] & TCON_MASK.IT0) !== 0) s.sfr[TCON] = s.sfr[TCON] & -3 & 255;
    }
  },
  {
    vector: VECTOR.TF0,
    enable: IE_MASK.ET0,
    pending: (s) => (s.sfr[TCON] & TCON_MASK.TF0) !== 0,
    ack: (s) => {
      s.sfr[TCON] = s.sfr[TCON] & -33 & 255;
    }
  },
  {
    vector: VECTOR.EX1,
    enable: IE_MASK.EX1,
    pending: (s) => (s.sfr[TCON] & TCON_MASK.IE1) !== 0,
    ack: (s) => {
      if ((s.sfr[TCON] & TCON_MASK.IT1) !== 0) s.sfr[TCON] = s.sfr[TCON] & -9 & 255;
    }
  },
  {
    vector: VECTOR.TF1,
    enable: IE_MASK.ET1,
    pending: (s) => (s.sfr[TCON] & TCON_MASK.TF1) !== 0,
    ack: (s) => {
      s.sfr[TCON] = s.sfr[TCON] & -129 & 255;
    }
  },
  {
    vector: VECTOR.SERIAL,
    enable: IE_MASK.ES,
    pending: (s) => (s.sfr[SCON] & (SCON_MASK.RI | SCON_MASK.TI)) !== 0,
    ack: () => {
    }
  }
];
function interruptsEnabled(s) {
  const ie = s.sfr[SFR.IE - 128];
  return (ie & IE_MASK.EA) !== 0 && (ie & 31) !== 0;
}
function checkInterrupts(s) {
  if (s.irq.blockNext) {
    s.irq.blockNext = false;
    return 0;
  }
  const ie = s.sfr[SFR.IE - 128];
  if ((ie & IE_MASK.EA) === 0) return 0;
  const ip = s.sfr[SFR.IP - 128];
  if ((s.irq.inService & 2) !== 0) return 0;
  for (const level of [1, 0]) {
    if (level === 0 && (s.irq.inService & 1) !== 0) break;
    for (const src of SOURCES) {
      if ((ie & src.enable) === 0) continue;
      const isHigh = (ip & src.enable) !== 0;
      if (isHigh !== (level === 1)) continue;
      if (!src.pending(s)) continue;
      pushByte(s, s.pc & 255);
      pushByte(s, s.pc >> 8 & 255);
      s.irq.inService |= level === 1 ? 2 : 1;
      s.pc = src.vector;
      src.ack(s);
      s.cycles += 2;
      tickPeripherals(s, 2);
      return 2;
    }
  }
  return 0;
}
function returnFromInterrupt(s) {
  const hi = popByte(s);
  const lo = popByte(s);
  s.pc = (hi << 8 | lo) & 65535;
  if ((s.irq.inService & 2) !== 0) s.irq.inService &= -3;
  else s.irq.inService &= -2;
  s.irq.blockNext = true;
}
const CY = PSW_MASK.CY;
const AC = PSW_MASK.AC;
const OV = PSW_MASK.OV;
function addWithCarry(s, src, carryIn) {
  const a = getA(s);
  const r = a + src + carryIn;
  setFlag(s, CY, r > 255);
  setFlag(s, AC, (a & 15) + (src & 15) + carryIn > 15);
  setFlag(s, OV, ((a ^ r) & (src ^ r) & 128) !== 0);
  setA(s, r);
}
function subtractWithBorrow(s, src) {
  const a = getA(s);
  const cin = getFlag(s, CY) ? 1 : 0;
  const r = a - src - cin;
  setFlag(s, CY, r < 0);
  setFlag(s, AC, (a & 15) - (src & 15) - cin < 0);
  setFlag(s, OV, ((a ^ src) & (a ^ r) & 128) !== 0);
  setA(s, r);
}
function decimalAdjust(s) {
  let a = getA(s);
  let cy = getFlag(s, CY);
  if ((a & 15) > 9 || getFlag(s, AC)) {
    a += 6;
    if (a > 255) cy = true;
    a &= 255;
  }
  if (a >> 4 > 9 || cy) {
    a += 96;
    if (a > 255) cy = true;
    a &= 255;
  }
  setA(s, a);
  setFlag(s, CY, cy);
}
function execute(s, op, b1, b2, pcNext) {
  const lo = op & 15;
  const hi = op >> 4;
  const relTo = (b) => pcNext + (b << 24 >> 24) & 65535;
  const ptr = (i) => reg(s, i & 1);
  const srcOperand = () => {
    if (lo === 4) return b1;
    if (lo === 5) return readDirect(s, b1);
    if (lo <= 7) return readIndirect(s, ptr(lo));
    return reg(s, lo & 7);
  };
  switch (op) {
    case 0:
      return;
    // --- branches ---
    case 2:
      s.pc = b1 << 8 | b2;
      return;
    case 18:
      pushByte(s, pcNext & 255);
      pushByte(s, pcNext >> 8);
      s.pc = b1 << 8 | b2;
      return;
    case 34: {
      const high = popByte(s);
      const low = popByte(s);
      s.pc = (high << 8 | low) & 65535;
      return;
    }
    case 50:
      returnFromInterrupt(s);
      return;
    case 115:
      s.pc = getA(s) + getDptr(s) & 65535;
      return;
    case 128:
      s.pc = relTo(b1);
      return;
    case 64:
      if (getFlag(s, CY)) s.pc = relTo(b1);
      return;
    case 80:
      if (!getFlag(s, CY)) s.pc = relTo(b1);
      return;
    case 96:
      if (getA(s) === 0) s.pc = relTo(b1);
      return;
    case 112:
      if (getA(s) !== 0) s.pc = relTo(b1);
      return;
    case 32:
      if (readBit(s, b1)) s.pc = relTo(b2);
      return;
    case 48:
      if (!readBit(s, b1)) s.pc = relTo(b2);
      return;
    case 16:
      if (readBit(s, b1, true)) {
        writeBit(s, b1, false);
        s.pc = relTo(b2);
      }
      return;
    case 213: {
      const v = readDirect(s, b1, true) - 1 & 255;
      writeDirect(s, b1, v);
      if (v !== 0) s.pc = relTo(b2);
      return;
    }
    // --- rotates, accumulator ops ---
    case 3: {
      const a = getA(s);
      setA(s, a >> 1 | a << 7);
      return;
    }
    case 19: {
      const a = getA(s);
      const cy = getFlag(s, CY) ? 128 : 0;
      setFlag(s, CY, (a & 1) !== 0);
      setA(s, a >> 1 | cy);
      return;
    }
    case 35: {
      const a = getA(s);
      setA(s, a << 1 | a >> 7);
      return;
    }
    case 51: {
      const a = getA(s);
      const cy = getFlag(s, CY) ? 1 : 0;
      setFlag(s, CY, (a & 128) !== 0);
      setA(s, a << 1 | cy);
      return;
    }
    case 196: {
      const a = getA(s);
      setA(s, a << 4 | a >> 4);
      return;
    }
    case 212:
      decimalAdjust(s);
      return;
    case 228:
      setA(s, 0);
      return;
    case 244:
      setA(s, ~getA(s));
      return;
    case 163:
      setDptr(s, getDptr(s) + 1 & 65535);
      return;
    case 164: {
      const p = getA(s) * sfrRaw(s, SFR.B);
      setA(s, p);
      writeDirect(s, SFR.B, p >> 8);
      setFlag(s, CY, false);
      setFlag(s, OV, p > 255);
      return;
    }
    case 132: {
      const a = getA(s);
      const b = sfrRaw(s, SFR.B);
      setFlag(s, CY, false);
      if (b === 0) {
        setFlag(s, OV, true);
        return;
      }
      setA(s, Math.floor(a / b));
      writeDirect(s, SFR.B, a % b);
      setFlag(s, OV, false);
      return;
    }
    // --- logical with direct destination ---
    case 66:
      writeDirect(s, b1, readDirect(s, b1, true) | getA(s));
      return;
    case 67:
      writeDirect(s, b1, readDirect(s, b1, true) | b2);
      return;
    case 82:
      writeDirect(s, b1, readDirect(s, b1, true) & getA(s));
      return;
    case 83:
      writeDirect(s, b1, readDirect(s, b1, true) & b2);
      return;
    case 98:
      writeDirect(s, b1, readDirect(s, b1, true) ^ getA(s));
      return;
    case 99:
      writeDirect(s, b1, readDirect(s, b1, true) ^ b2);
      return;
    // --- boolean ---
    case 114:
      if (readBit(s, b1)) setFlag(s, CY, true);
      return;
    case 130:
      if (!readBit(s, b1)) setFlag(s, CY, false);
      return;
    case 160:
      if (!readBit(s, b1)) setFlag(s, CY, true);
      return;
    case 176:
      if (readBit(s, b1)) setFlag(s, CY, false);
      return;
    case 146:
      writeBit(s, b1, getFlag(s, CY));
      return;
    case 162:
      setFlag(s, CY, readBit(s, b1));
      return;
    case 178:
      writeBit(s, b1, !readBit(s, b1, true));
      return;
    case 179:
      setFlag(s, CY, !getFlag(s, CY));
      return;
    case 194:
      writeBit(s, b1, false);
      return;
    case 195:
      setFlag(s, CY, false);
      return;
    case 210:
      writeBit(s, b1, true);
      return;
    case 211:
      setFlag(s, CY, true);
      return;
    // --- data transfer ---
    case 116:
      setA(s, b1);
      return;
    case 117:
      writeDirect(s, b1, b2);
      return;
    case 118:
    case 119:
      writeIndirect(s, ptr(lo), b1);
      return;
    case 133:
      writeDirect(s, b2, readDirect(s, b1));
      return;
    // encoded: src, dst
    case 134:
    case 135:
      writeDirect(s, b1, readIndirect(s, ptr(lo)));
      return;
    case 144:
      setDptr(s, b1 << 8 | b2);
      return;
    case 131:
      setA(s, readCode(s, pcNext + getA(s)));
      return;
    case 147:
      setA(s, readCode(s, getDptr(s) + getA(s)));
      return;
    case 166:
    case 167:
      writeIndirect(s, ptr(lo), readDirect(s, b1));
      return;
    case 192:
      pushByte(s, readDirect(s, b1));
      return;
    case 208:
      writeDirect(s, b1, popByte(s));
      return;
    case 197: {
      const v = readDirect(s, b1);
      writeDirect(s, b1, getA(s));
      setA(s, v);
      return;
    }
    case 198:
    case 199: {
      const addr = ptr(lo);
      const v = readIndirect(s, addr);
      writeIndirect(s, addr, getA(s));
      setA(s, v);
      return;
    }
    case 214:
    case 215: {
      const addr = ptr(lo);
      const m = readIndirect(s, addr);
      const a = getA(s);
      writeIndirect(s, addr, m & 240 | a & 15);
      setA(s, a & 240 | m & 15);
      return;
    }
    case 224:
      setA(s, s.xram[getDptr(s)]);
      return;
    case 226:
    case 227:
      setA(s, s.xram[sfrRaw(s, SFR.P2) << 8 | ptr(lo)]);
      return;
    // P2 supplies the high byte
    case 240:
      s.xram[getDptr(s)] = getA(s);
      return;
    case 242:
    case 243:
      s.xram[sfrRaw(s, SFR.P2) << 8 | ptr(lo)] = getA(s);
      return;
    case 229:
      setA(s, readDirect(s, b1));
      return;
    case 230:
    case 231:
      setA(s, readIndirect(s, ptr(lo)));
      return;
    case 245:
      writeDirect(s, b1, getA(s));
      return;
    case 246:
    case 247:
      writeIndirect(s, ptr(lo), getA(s));
      return;
    case 165:
      return;
  }
  if (lo === 1) {
    const addr11 = (op >> 5 & 7) << 8 | b1;
    if ((hi & 1) === 1) {
      pushByte(s, pcNext & 255);
      pushByte(s, pcNext >> 8);
    }
    s.pc = pcNext & 63488 | addr11;
    return;
  }
  if (hi <= 1 && lo >= 4) {
    const d = hi === 0 ? 1 : -1;
    if (lo === 4) setA(s, getA(s) + d);
    else if (lo === 5) writeDirect(s, b1, readDirect(s, b1, true) + d);
    else if (lo <= 7) {
      const addr = ptr(lo);
      writeIndirect(s, addr, readIndirect(s, addr) + d);
    } else setReg(s, lo & 7, reg(s, lo & 7) + d);
    return;
  }
  if (lo >= 4) {
    switch (hi) {
      case 2:
        addWithCarry(s, srcOperand(), 0);
        return;
      case 3:
        addWithCarry(s, srcOperand(), getFlag(s, CY) ? 1 : 0);
        return;
      case 9:
        subtractWithBorrow(s, srcOperand());
        return;
      case 4:
        setA(s, getA(s) | srcOperand());
        return;
      case 5:
        setA(s, getA(s) & srcOperand());
        return;
      case 6:
        setA(s, getA(s) ^ srcOperand());
        return;
    }
  }
  if (hi === 7 && lo >= 8) {
    setReg(s, lo & 7, b1);
    return;
  }
  if (hi === 8 && lo >= 8) {
    writeDirect(s, b1, reg(s, lo & 7));
    return;
  }
  if (hi === 10 && lo >= 8) {
    setReg(s, lo & 7, readDirect(s, b1));
    return;
  }
  if (hi === 12 && lo >= 8) {
    const v = reg(s, lo & 7);
    setReg(s, lo & 7, getA(s));
    setA(s, v);
    return;
  }
  if (hi === 13 && lo >= 8) {
    const v = reg(s, lo & 7) - 1 & 255;
    setReg(s, lo & 7, v);
    if (v !== 0) s.pc = relTo(b1);
    return;
  }
  if (hi === 14 && lo >= 8) {
    setA(s, reg(s, lo & 7));
    return;
  }
  if (hi === 15 && lo >= 8) {
    setReg(s, lo & 7, getA(s));
    return;
  }
  if (hi === 11 && lo >= 4) {
    let dest;
    let src;
    if (lo === 4) {
      dest = getA(s);
      src = b1;
    } else if (lo === 5) {
      dest = getA(s);
      src = readDirect(s, b1);
    } else if (lo <= 7) {
      dest = readIndirect(s, ptr(lo));
      src = b1;
    } else {
      dest = reg(s, lo & 7);
      src = b1;
    }
    setFlag(s, CY, dest < src);
    if (dest !== src) s.pc = relTo(b2);
    return;
  }
}
class HexError extends Error {
  constructor(line, reason) {
    super(`Intel HEX error on line ${line}: ${reason}`);
    __publicField(this, "line");
    __publicField(this, "reason");
    this.name = "HexError";
    this.line = line;
    this.reason = reason;
  }
}
function parseHex(text, codeSize = 65536) {
  const chunks = [];
  let base = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = -1;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = (lines[i] ?? "").trim();
    if (raw === "") continue;
    if (raw[0] !== ":") throw new HexError(lineNo, 'record must start with ":"');
    const digits = raw.slice(1);
    if (digits.length < 10 || digits.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(digits)) {
      throw new HexError(lineNo, "malformed record");
    }
    const bytes = (digits.match(/../g) ?? []).map((h) => parseInt(h, 16));
    const len = bytes[0];
    if (bytes.length !== len + 5) throw new HexError(lineNo, "length field does not match record size");
    const sum = bytes.reduce((s, b) => s + b, 0) & 255;
    if (sum !== 0) throw new HexError(lineNo, "checksum mismatch");
    const addr = bytes[1] << 8 | bytes[2];
    const type = bytes[3];
    const data = bytes.slice(4, 4 + len);
    if (type === 0) {
      const start = base + addr;
      const end = start + len;
      if (end > codeSize) {
        throw new HexError(lineNo, `data at ${start.toString(16).toUpperCase()}h exceeds code size`);
      }
      if (len > 0) {
        chunks.push({ address: start, bytes: data });
        min = Math.min(min, start);
        max = Math.max(max, end - 1);
      }
    } else if (type === 1) {
      break;
    } else if (type === 2 || type === 4) {
      if (len !== 2) throw new HexError(lineNo, `type ${type.toString(16).padStart(2, "0")} needs 2 data bytes`);
      const value = data[0] << 8 | data[1];
      base = type === 2 ? value << 4 : value * 65536;
      if (base >= 65536 && base >= codeSize) {
        throw new HexError(lineNo, "extended address is outside the code space");
      }
    } else if (type === 3 || type === 5) ;
    else {
      throw new HexError(lineNo, `unknown record type ${type.toString(16).padStart(2, "0")}`);
    }
  }
  if (chunks.length === 0) return { chunks, min: 0, max: 0 };
  return { chunks, min, max };
}
function createCpu(opts = {}) {
  const variant = opts.variant ?? "8051";
  const codeSize = opts.codeSize ?? 65536;
  const s = createState(variant, codeSize);
  resetState(s);
  const timerView = (which) => {
    const tmod = s.sfr[SFR.TMOD - 128];
    const tcon = s.sfr[SFR.TCON - 128];
    const mode = which === 0 ? tmod & 3 : tmod >> 4 & 3;
    return {
      mode,
      th: s.sfr[(which === 0 ? SFR.TH0 : SFR.TH1) - 128],
      tl: s.sfr[(which === 0 ? SFR.TL0 : SFR.TL1) - 128],
      running: (tcon & (which === 0 ? TCON_MASK.TR0 : TCON_MASK.TR1)) !== 0,
      overflowFlag: (tcon & (which === 0 ? TCON_MASK.TF0 : TCON_MASK.TF1)) !== 0
    };
  };
  const step = () => {
    if (s.halted !== null) return { cycles: 0, stop: s.halted };
    const op = readCode(s, s.pc);
    const info = OPCODES[op];
    if (info === void 0) {
      s.halted = "IllegalOpcode";
      return { cycles: 0, stop: "IllegalOpcode" };
    }
    const b1 = readCode(s, s.pc + 1);
    const b2 = readCode(s, s.pc + 2);
    const pcNext = s.pc + info.bytes & 65535;
    const selfLoop = op === 128 && b1 === 254;
    s.pc = pcNext;
    s.instrCycles = info.cycles;
    execute(s, op, b1, b2, pcNext);
    s.cycles += info.cycles;
    tickPeripherals(s, info.cycles);
    const cycles = info.cycles + checkInterrupts(s);
    if (selfLoop && !interruptsEnabled(s)) return { cycles, stop: "SelfLoop" };
    return { cycles };
  };
  const run = (maxCycles, breakpoints) => {
    let used = 0;
    let first = true;
    for (; ; ) {
      if (used >= maxCycles) return { cycles: used, stop: "Budget" };
      if (!first && (breakpoints == null ? void 0 : breakpoints.has(s.pc))) return { cycles: used, stop: "Breakpoint" };
      first = false;
      const r = step();
      used += r.cycles;
      if (r.stop !== void 0) return { cycles: used, stop: r.stop };
    }
  };
  const snapshot = () => {
    const psw = getPsw(s);
    const bank = psw >> 3 & 3;
    const sfr = Array.from(s.sfr);
    sfr[SFR.PSW - 128] = psw;
    sfr[SFR.SBUF - 128] = s.uart.rxBuf;
    const line = disassemble(s.code, s.pc);
    return {
      pc: s.pc,
      a: getA(s),
      b: s.sfr[SFR.B - 128],
      psw,
      flags: {
        cy: (psw & PSW_MASK.CY) !== 0,
        ac: (psw & PSW_MASK.AC) !== 0,
        f0: (psw & PSW_MASK.F0) !== 0,
        rs1: (psw & PSW_MASK.RS1) !== 0,
        rs0: (psw & PSW_MASK.RS0) !== 0,
        ov: (psw & PSW_MASK.OV) !== 0,
        p: (psw & PSW_MASK.P) !== 0
      },
      sp: getSp(s),
      dptr: getDptr(s),
      bank,
      banks: [0, 1, 2, 3].map((b) => Array.from(s.iram.subarray(b * 8, b * 8 + 8))),
      iram: Array.from(s.iram.subarray(0, variant === "8052" ? 256 : 128)),
      sfr,
      timers: { t0: timerView(0), t1: timerView(1) },
      uart: { scon: s.sfr[SFR.SCON - 128], txBusyCycles: s.uart.txCountdown, rxBuf: s.uart.rxBuf },
      cycles: s.cycles,
      next: { text: line.text, bytes: line.bytes },
      halted: s.halted,
      warnings: [...s.warnings]
    };
  };
  const powerOn = () => {
    s.iram.fill(0);
    s.xram.fill(0);
    resetState(s);
  };
  const cpu = {
    powerOn,
    reset: () => resetState(s),
    loadHex(text) {
      const parsed = parseHex(text, s.code.length);
      for (const chunk of parsed.chunks) s.code.set(chunk.bytes, chunk.address);
      return { min: parsed.min, max: parsed.max };
    },
    loadBinary(bytes, origin = 0) {
      if (origin < 0 || origin + bytes.length > s.code.length) {
        throw new RangeError("binary does not fit in code memory");
      }
      s.code.set(bytes, origin);
    },
    step,
    run,
    snapshot,
    disassemble: (addr) => disassemble(s.code, addr),
    setPortPins(port, value) {
      s.portPins[port] = value & 255;
    },
    serialRx(byte) {
      uartReceive(s, byte);
    },
    onSerialTx(cb) {
      s.txListeners.add(cb);
      return () => {
        s.txListeners.delete(cb);
      };
    },
    onPortWrite(cb) {
      s.portListeners.add(cb);
      return () => {
        s.portListeners.delete(cb);
      };
    }
  };
  return cpu;
}
class AsmFail extends Error {
}
function templateSkeleton(template) {
  return template.replace(/#\$\d/g, "#").replace(/\/\$\d/g, "/X").replace(/\$\d/g, "X");
}
const BY_SKELETON = /* @__PURE__ */ new Map();
for (const info of OPCODES) {
  if (!info) continue;
  const skeleton = templateSkeleton(info.template);
  if (BY_SKELETON.has(skeleton)) continue;
  const space = info.template.indexOf(" ");
  const operandText = space < 0 ? [] : info.template.slice(space + 1).split(",");
  const slots = operandText.map((op) => {
    const m = /\$(\d)/.exec(op);
    return m ? Number(m[1]) : -1;
  });
  BY_SKELETON.set(skeleton, { info, slots });
}
const LITERALS = /* @__PURE__ */ new Set([
  "A",
  "C",
  "AB",
  "DPTR",
  "R0",
  "R1",
  "R2",
  "R3",
  "R4",
  "R5",
  "R6",
  "R7",
  "@R0",
  "@R1",
  "@A+DPTR",
  "@A+PC",
  "@DPTR"
]);
function normalizeLiteral(operand) {
  const t = operand.replace(/\s+/g, "").toUpperCase();
  return LITERALS.has(t) ? t : null;
}
function operandSkeleton(operand) {
  const literal = normalizeLiteral(operand);
  if (literal) return literal;
  const t = operand.trim();
  if (t.startsWith("#")) return "#";
  if (t.startsWith("/")) return "/X";
  return "X";
}
function stripComment(line) {
  let quote = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"') quote = ch;
    else if (ch === ";") return line.slice(0, i);
  }
  return line;
}
function splitOperands(text) {
  const out = [];
  let quote = "";
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = "";
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      current += ch;
    } else if (ch === "(") {
      depth++;
      current += ch;
    } else if (ch === ")") {
      depth--;
      current += ch;
    } else if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim() !== "" || out.length > 0) out.push(current.trim());
  return out;
}
function tokenize(src) {
  const toks = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === "'" || ch === '"') {
      const end = src.indexOf(ch, i + 1);
      if (end < 0) throw new AsmFail("unterminated character literal");
      toks.push({ t: "str", v: src.slice(i + 1, end) });
      i = end + 1;
    } else if (/[0-9]/.test(ch)) {
      const m = /^[0-9][0-9A-Za-z]*/.exec(src.slice(i));
      toks.push({ t: "num", v: m[0] });
      i += m[0].length;
    } else if (/[A-Za-z_?]/.test(ch)) {
      const m = /^[A-Za-z_?][A-Za-z0-9_?]*/.exec(src.slice(i));
      toks.push({ t: "id", v: m[0] });
      i += m[0].length;
    } else if (src.startsWith("<<", i) || src.startsWith(">>", i)) {
      toks.push({ t: "op", v: src.slice(i, i + 2) });
      i += 2;
    } else if ("+-*/%&|^~().$".includes(ch)) {
      toks.push({ t: "op", v: ch });
      i++;
    } else {
      throw new AsmFail(`unexpected character '${ch}'`);
    }
  }
  return toks;
}
function parseNumber(text) {
  if (/^0[xX][0-9a-fA-F]+$/.test(text)) return parseInt(text.slice(2), 16);
  if (/^[0-9][0-9a-fA-F]*[hH]$/.test(text)) return parseInt(text.slice(0, -1), 16);
  if (/^[01]+[bB]$/.test(text)) return parseInt(text.slice(0, -1), 2);
  if (/^[0-7]+[oOqQ]$/.test(text)) return parseInt(text.slice(0, -1), 8);
  if (/^[0-9]+[dD]?$/.test(text)) return parseInt(text.replace(/[dD]$/, ""), 10);
  throw new AsmFail(`bad number '${text}'`);
}
function bitAddress(base, n) {
  if (n < 0 || n > 7) throw new AsmFail(`bit number ${n} must be 0-7`);
  if (base < 128) {
    if (base >= 32 && base <= 47) return (base - 32) * 8 + n;
    throw new AsmFail(`address ${base.toString(16).toUpperCase()}h is not bit-addressable (use 20h-2Fh)`);
  }
  if (base % 8 !== 0) throw new AsmFail(`address ${base.toString(16).toUpperCase()}h is not bit-addressable`);
  return base + n;
}
function evaluate(src, ctx) {
  const toks = tokenize(src);
  let pos = 0;
  const peek = () => toks[pos];
  const isOp = (v) => {
    var _a;
    return ((_a = peek()) == null ? void 0 : _a.t) === "op" && peek().v === v;
  };
  const primary = () => {
    var _a;
    const tok = toks[pos++];
    if (!tok) throw new AsmFail("expression expected");
    let value;
    if (tok.t === "num") value = parseNumber(tok.v);
    else if (tok.t === "str") {
      if (tok.v.length !== 1) throw new AsmFail(`character literal '${tok.v}' must be one character`);
      value = tok.v.charCodeAt(0);
    } else if (tok.t === "id") {
      const name = tok.v.toUpperCase();
      if ((name === "HIGH" || name === "LOW") && isOp("(")) {
        pos++;
        const inner = expr(0);
        if (!isOp(")")) throw new AsmFail("missing ')'");
        pos++;
        value = name === "HIGH" ? inner >> 8 & 255 : inner & 255;
      } else {
        const found = ctx.symbols.get(name);
        if (found === void 0) throw new AsmFail(`undefined symbol '${tok.v}'`);
        value = found;
      }
    } else if (tok.v === "$") value = ctx.pc;
    else if (tok.v === "(") {
      value = expr(0);
      if (!isOp(")")) throw new AsmFail("missing ')'");
      pos++;
    } else if (tok.v === "-") value = -primary();
    else if (tok.v === "+") value = primary();
    else if (tok.v === "~") value = ~primary();
    else throw new AsmFail(`unexpected '${tok.v}'`);
    while (isOp(".") && ((_a = toks[pos + 1]) == null ? void 0 : _a.t) === "num") {
      pos++;
      value = bitAddress(value, parseNumber(toks[pos++].v));
    }
    return value;
  };
  const PREC = {
    "|": 1,
    "^": 2,
    "&": 3,
    "<<": 4,
    ">>": 4,
    "+": 5,
    "-": 5,
    "*": 6,
    "/": 6,
    "%": 6
  };
  const expr = (minPrec) => {
    let left = primary();
    for (; ; ) {
      const tok = peek();
      if (!tok || tok.t !== "op") break;
      const prec = PREC[tok.v];
      if (prec === void 0 || prec < minPrec) break;
      pos++;
      const right = expr(prec + 1);
      switch (tok.v) {
        case "+":
          left = left + right;
          break;
        case "-":
          left = left - right;
          break;
        case "*":
          left = left * right;
          break;
        case "/":
          if (right === 0) throw new AsmFail("division by zero");
          left = Math.trunc(left / right);
          break;
        case "%":
          if (right === 0) throw new AsmFail("division by zero");
          left = left % right;
          break;
        case "&":
          left = left & right;
          break;
        case "|":
          left = left | right;
          break;
        case "^":
          left = left ^ right;
          break;
        case "<<":
          left = left << right;
          break;
        case ">>":
          left = left >> right;
          break;
      }
    }
    return left;
  };
  const result = expr(0);
  if (pos < toks.length) throw new AsmFail(`unexpected '${toks[pos].v}'`);
  return result;
}
const EQU_WORDS = /^(EQU|BIT|DATA|IDATA|XDATA|CODE)$/i;
function parseLine(raw, line) {
  let rest = stripComment(raw).trim();
  const labels = [];
  for (; ; ) {
    const m2 = /^([A-Za-z_?][A-Za-z0-9_?]*)\s*:\s*(.*)$/.exec(rest);
    if (!m2) break;
    labels.push({ line, name: m2[1] });
    rest = m2[2].trim();
  }
  if (rest === "") return { labels };
  const def2 = /^([A-Za-z_?][A-Za-z0-9_?]*)\s+(EQU|BIT|DATA|IDATA|XDATA|CODE)\b\s*(.*)$/i.exec(rest);
  if (def2 && EQU_WORDS.test(def2[2])) {
    return { labels, item: { line, kind: "equ", name: def2[1], arg: def2[3].trim() } };
  }
  const m = /^([A-Za-z]+)\b\s*(.*)$/.exec(rest);
  if (!m) throw new AsmFail(`cannot understand '${rest}'`);
  const word = m[1].toUpperCase();
  const tail = m[2].trim();
  switch (word) {
    case "ORG":
      return { labels, item: { line, kind: "org", arg: tail } };
    case "END":
      return { labels, item: { line, kind: "end" } };
    case "DS":
      return { labels, item: { line, kind: "ds", arg: tail } };
    case "DB":
      return { labels, item: { line, kind: "db", args: splitOperands(tail) } };
    case "DW":
      return { labels, item: { line, kind: "dw", args: splitOperands(tail) } };
    default:
      return { labels, item: { line, kind: "insn", mnemonic: word, operands: tail === "" ? [] : splitOperands(tail) } };
  }
}
function stringArg(arg) {
  const m = /^'([^']*)'$/.exec(arg) ?? /^"([^"]*)"$/.exec(arg);
  return m && m[1].length !== 1 ? m[1] : null;
}
function findEncoding(mnemonic, operands) {
  const skeleton = (m) => operands.length === 0 ? m : `${m} ${operands.map(operandSkeleton).join(",")}`;
  let found = BY_SKELETON.get(skeleton(mnemonic));
  if (!found && mnemonic === "JMP") found = BY_SKELETON.get(skeleton("LJMP"));
  if (!found && mnemonic === "CALL") found = BY_SKELETON.get(skeleton("LCALL"));
  if (!found) {
    throw new AsmFail(`'${mnemonic}${operands.length ? " " + operands.join(",") : ""}' is not a valid 8051 instruction form`);
  }
  return found;
}
function hexByte(v) {
  return v.toString(16).toUpperCase().padStart(2, "0");
}
function encode(enc, operands, addr, ctx) {
  const { info, slots } = enc;
  const values = [];
  slots.forEach((n, i) => {
    if (n >= 0) values[n] = operands[i].trim().replace(/^[#/]/, "");
  });
  const next = addr + info.bytes;
  const out = [info.op];
  const range = (v, lo, hi, what) => {
    if (v < lo || v > hi) throw new AsmFail(`${what} ${v} is out of range (${lo}..${hi})`);
    return v;
  };
  info.kinds.forEach((kind, n) => {
    const v = evaluate(values[n], ctx);
    switch (kind) {
      case "direct":
        out.push(range(v, 0, 255, "address"));
        break;
      case "imm":
        out.push(range(v, -128, 255, "value") & 255);
        break;
      case "bit":
        out.push(range(v, 0, 255, "bit address"));
        break;
      case "imm16":
      case "addr16":
        range(v, 0, 65535, kind === "imm16" ? "value" : "address");
        out.push(v >> 8 & 255, v & 255);
        break;
      case "rel": {
        const offset = range(v, 0, 65535, "address") - next;
        if (offset < -128 || offset > 127) {
          throw new AsmFail(`jump target is ${offset} bytes away; short jumps reach -128..127 (use LJMP)`);
        }
        out.push(offset & 255);
        break;
      }
      case "addr11":
        range(v, 0, 65535, "address");
        if ((v & 63488) !== (next & 63488)) {
          throw new AsmFail("target is in a different 2 KB page (use LJMP / LCALL)");
        }
        out[0] = info.op | (v >> 8 & 7) << 5;
        out.push(v & 255);
        break;
    }
  });
  return out;
}
function assemble(source) {
  var _a;
  const errors = [];
  const fail = (line, e) => {
    if (errors.some((x) => x.line === line)) return;
    errors.push({ line, message: e instanceof AsmFail ? e.message : String(e) });
  };
  const predefined = /* @__PURE__ */ new Map();
  for (const [addr, name] of Object.entries(SFR_NAMES)) predefined.set(name, Number(addr));
  for (const [name, addr] of Object.entries(BIT)) predefined.set(name, addr);
  const symbols = new Map(predefined);
  const userDefined = /* @__PURE__ */ new Set();
  const define = (line, name, value) => {
    const key = name.toUpperCase();
    if (userDefined.has(key)) throw new AsmFail(`symbol '${name}' is already defined`);
    userDefined.add(key);
    symbols.set(key, value);
  };
  const items = [];
  const labelAt = [];
  source.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    try {
      const parsed = parseLine(raw, line);
      for (const l of parsed.labels) labelAt.push({ name: l.name, line, index: items.length });
      if (parsed.item) items.push(parsed.item);
    } catch (e) {
      fail(line, e);
    }
  });
  const addrOf = new Array(items.length + 1).fill(0);
  let loc = 0;
  let endIndex = items.length;
  const labelsByIndex = /* @__PURE__ */ new Map();
  for (const l of labelAt) {
    const list = labelsByIndex.get(l.index) ?? [];
    list.push(l);
    labelsByIndex.set(l.index, list);
  }
  const defineLabelsAt = (index) => {
    for (const l of labelsByIndex.get(index) ?? []) {
      try {
        define(l.line, l.name, loc);
      } catch (e) {
        fail(l.line, e);
      }
    }
  };
  const sizes = new Array(items.length).fill(0);
  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    defineLabelsAt(idx);
    addrOf[idx] = loc;
    try {
      switch (item.kind) {
        case "org":
          loc = evaluate(item.arg, { symbols, pc: loc });
          if (loc < 0 || loc > 65535) throw new AsmFail("ORG address out of range");
          addrOf[idx] = loc;
          break;
        case "end":
          endIndex = idx;
          break;
        case "equ":
          define(item.line, item.name, evaluate(item.arg, { symbols, pc: loc }));
          break;
        case "ds": {
          const n = evaluate(item.arg, { symbols, pc: loc });
          if (n < 0) throw new AsmFail("DS size must not be negative");
          sizes[idx] = n;
          loc += n;
          break;
        }
        case "db": {
          let n = 0;
          for (const arg of item.args) n += ((_a = stringArg(arg)) == null ? void 0 : _a.length) ?? 1;
          sizes[idx] = n;
          loc += n;
          break;
        }
        case "dw":
          sizes[idx] = item.args.length * 2;
          loc += sizes[idx];
          break;
        case "insn": {
          const enc = findEncoding(item.mnemonic, item.operands);
          sizes[idx] = enc.info.bytes;
          loc += enc.info.bytes;
          break;
        }
      }
    } catch (e) {
      fail(item.line, e);
    }
    if (item.kind === "end") break;
  }
  if (endIndex === items.length) defineLabelsAt(items.length);
  const image = new Uint8Array(65536);
  const used = new Uint8Array(65536);
  const listing = [];
  const emit = (line, addr, bytes) => {
    if (addr + bytes.length > 65536) throw new AsmFail("code runs past FFFFh");
    bytes.forEach((b, i) => {
      if (used[addr + i]) throw new AsmFail(`address ${hexByte(addr + i >> 8)}${hexByte(addr + i & 255)}h is written twice (overlapping ORG?)`);
      image[addr + i] = b & 255;
      used[addr + i] = 1;
    });
    listing.push({ line, addr, bytes: bytes.map((b) => b & 255) });
  };
  for (let idx = 0; idx < Math.min(items.length, endIndex); idx++) {
    const item = items[idx];
    const addr = addrOf[idx];
    const ctx = { symbols, pc: addr };
    try {
      switch (item.kind) {
        case "db": {
          const bytes = [];
          for (const arg of item.args) {
            const text = stringArg(arg);
            if (text !== null) for (const ch of text) bytes.push(ch.charCodeAt(0) & 255);
            else bytes.push(evaluate(arg, ctx) & 255);
          }
          emit(item.line, addr, bytes);
          break;
        }
        case "dw": {
          const bytes = [];
          for (const arg of item.args) {
            const v = evaluate(arg, ctx);
            bytes.push(v >> 8 & 255, v & 255);
          }
          emit(item.line, addr, bytes);
          break;
        }
        case "ds":
          if (sizes[idx] > 0) emit(item.line, addr, new Array(sizes[idx]).fill(0));
          break;
        case "insn": {
          const enc = findEncoding(item.mnemonic, item.operands);
          emit(item.line, addr, encode(enc, item.operands, addr, ctx));
          break;
        }
        default:
          break;
      }
    } catch (e) {
      fail(item.line, e);
    }
  }
  errors.sort((a, b) => a.line - b.line);
  let min = -1;
  let max = -1;
  for (let a = 0; a < 65536; a++) {
    if (used[a]) {
      if (min < 0) min = a;
      max = a;
    }
  }
  let hex = "";
  if (errors.length === 0) {
    const lines = [];
    let a = 0;
    while (a < 65536) {
      if (!used[a]) {
        a++;
        continue;
      }
      let end = a;
      while (end < 65536 && used[end]) end++;
      for (let start = a; start < end; start += 16) {
        const data = Array.from(image.subarray(start, Math.min(start + 16, end)));
        const bytes = [data.length, start >> 8, start & 255, 0, ...data];
        const sum = bytes.reduce((s, b) => s + b, 0) & 255;
        lines.push(":" + [...bytes, 256 - sum & 255].map(hexByte).join(""));
      }
      a = end;
    }
    lines.push(":00000001FF");
    hex = lines.join("\r\n") + "\r\n";
  }
  return {
    ok: errors.length === 0,
    errors,
    listing,
    hex,
    min: min < 0 ? 0 : min,
    max: max < 0 ? 0 : max,
    symbols
  };
}
class ToolError extends Error {
}
const DEFAULT_MAX_CYCLES = 2e5;
const MAX_CYCLES_CAP = 5e6;
const DEFAULT_TRACE_STEPS = 30;
const MAX_TRACE_STEPS = 500;
const MAX_PORT_WRITES = 20;
const h2 = (v) => (v & 255).toString(16).toUpperCase().padStart(2, "0");
const h4 = (v) => (v & 65535).toString(16).toUpperCase().padStart(4, "0");
function optString(args, key) {
  const v = args[key];
  if (v === void 0 || v === null) return void 0;
  if (typeof v !== "string") throw new ToolError(`'${key}' must be a string`);
  return v;
}
function reqString(args, key) {
  const v = optString(args, key);
  if (v === void 0 || v.trim() === "") throw new ToolError(`'${key}' is required and must be a non-empty string`);
  return v;
}
function optInt(args, key, def2, min, max, cap = false) {
  const v = args[key];
  if (v === void 0 || v === null) return def2;
  if (typeof v !== "number" || !Number.isInteger(v)) throw new ToolError(`'${key}' must be an integer`);
  if (v < min) throw new ToolError(`'${key}' must be >= ${min}`);
  if (v > max) {
    if (cap) return max;
    throw new ToolError(`'${key}' must be <= ${max}`);
  }
  return v;
}
function json(value) {
  return "```json\n" + JSON.stringify(value) + "\n```";
}
function printable(bytes) {
  let out = "";
  for (const b of bytes) {
    if (b === 13) out += "\\r";
    else if (b === 10) out += "\\n";
    else if (b === 9) out += "\\t";
    else if (b === 92) out += "\\\\";
    else if (b >= 32 && b < 127) out += String.fromCharCode(b);
    else out += `\\x${h2(b)}`;
  }
  return out;
}
function flagString(f) {
  const names = [
    ["cy", "CY"],
    ["ac", "AC"],
    ["f0", "F0"],
    ["rs1", "RS1"],
    ["rs0", "RS0"],
    ["ov", "OV"],
    ["p", "P"]
  ];
  const set = names.filter(([k]) => f[k]).map(([, n]) => n);
  return set.length ? set.join(" ") : "-";
}
function loadProgram(args) {
  const source = optString(args, "source");
  const hex = optString(args, "hex");
  if (source === void 0 === (hex === void 0)) {
    throw new ToolError("provide exactly one of 'source' (8051 assembly) or 'hex' (Intel HEX)");
  }
  const cpu = createCpu();
  let hexText = hex;
  if (source !== void 0) {
    const r = assemble(source);
    if (!r.ok) {
      throw new ToolError("assembly failed:\n" + r.errors.map((e) => `  line ${e.line}: ${e.message}`).join("\n"));
    }
    hexText = r.hex;
  }
  try {
    const range = cpu.loadHex(hexText);
    return { cpu, range };
  } catch (e) {
    throw new ToolError(`could not load HEX: ${e instanceof Error ? e.message : String(e)}`);
  }
}
function examplesDir() {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "examples");
}
function loadIndex() {
  const dir2 = examplesDir();
  if (!existsSync(join(dir2, "index.json"))) {
    throw new ToolError(`examples folder not found at ${dir2} (expected next to the mcp/ or mcp-dist/ folder)`);
  }
  return JSON.parse(readFileSync(join(dir2, "index.json"), "utf8"));
}
const programProps = {
  source: { type: "string", description: "8051 assembly source. Give this OR hex." },
  hex: { type: "string", description: "Intel HEX text. Give this OR source." }
};
function assembleTool(args) {
  const source = reqString(args, "source");
  const r = assemble(source);
  if (!r.ok) {
    const text2 = `Assembly FAILED with ${r.errors.length} error(s):
` + r.errors.map((e) => `  line ${e.line}: ${e.message}`).join("\n") + "\n" + json({ ok: false, errors: r.errors });
    return { text: text2, isError: true };
  }
  const size = r.listing.reduce((n, l) => n + l.bytes.length, 0);
  const text = `Assembly OK: ${size} bytes, address range ${h4(r.min)}h-${h4(r.max)}h.

Intel HEX:
${r.hex.trim()}

` + json({ ok: true, bytes: size, min: r.min, max: r.max, hex: r.hex });
  return { text };
}
function runTool(args) {
  var _a;
  const maxCycles = optInt(args, "maxCycles", DEFAULT_MAX_CYCLES, 1, MAX_CYCLES_CAP, true);
  const serialInput = optString(args, "serialInput") ?? "";
  const bpRaw = args["breakpoints"];
  const breakpoints = /* @__PURE__ */ new Set();
  if (bpRaw !== void 0 && bpRaw !== null) {
    if (!Array.isArray(bpRaw)) throw new ToolError("'breakpoints' must be an array of addresses");
    for (const b of bpRaw) {
      if (typeof b !== "number" || !Number.isInteger(b) || b < 0 || b > 65535) {
        throw new ToolError("'breakpoints' entries must be integers 0-65535");
      }
      breakpoints.add(b);
    }
  }
  const pinsRaw = args["pins"];
  const pins = [];
  if (pinsRaw !== void 0 && pinsRaw !== null) {
    if (typeof pinsRaw !== "object" || Array.isArray(pinsRaw)) throw new ToolError(`'pins' must be an object like { "p3": 251 }`);
    for (const [k, v] of Object.entries(pinsRaw)) {
      const m = /^p([0-3])$/i.exec(k);
      if (!m) throw new ToolError(`unknown pin port '${k}' (use p0, p1, p2, p3)`);
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 255) throw new ToolError(`pins.${k} must be an integer 0-255`);
      pins.push([Number(m[1]), v]);
    }
  }
  const { cpu } = loadProgram(args);
  for (const [p, v] of pins) cpu.setPortPins(p, v);
  const tx = [];
  cpu.onSerialTx((b) => tx.push(b));
  const writes = [];
  let totalWrites = 0;
  cpu.onPortWrite((port, value, cycle) => {
    totalWrites++;
    writes.push({ port, value, cycle });
    if (writes.length > MAX_PORT_WRITES) writes.shift();
  });
  const input = Array.from(serialInput, (ch) => ch.charCodeAt(0) & 255);
  let fed = 0;
  let used = 0;
  let stop = "Budget";
  const bps = breakpoints.size ? breakpoints : void 0;
  const SLICE = 200;
  let first = true;
  while (used < maxCycles) {
    if (!first && (bps == null ? void 0 : bps.has(cpu.snapshot().pc))) {
      stop = "Breakpoint";
      break;
    }
    first = false;
    if (fed < input.length) {
      const scon = cpu.snapshot().uart.scon;
      if ((scon & 16) !== 0 && (scon & 1) === 0) cpu.serialRx(input[fed++]);
    }
    const budget = Math.min(fed < input.length ? SLICE : maxCycles, maxCycles - used);
    const r = cpu.run(budget, bps);
    used += r.cycles;
    if (r.stop !== "Budget") {
      stop = r.stop;
      break;
    }
  }
  const s = cpu.snapshot();
  const portNames = ["P0", "P1", "P2", "P3"];
  const ports = [0, 16, 32, 48].map((o) => s.sfr[o]);
  const regs = s.banks[s.bank];
  const warnings = s.warnings;
  const lines = [
    `Stopped: ${stop} after ${s.cycles} machine cycles; PC ${h4(s.pc)}h, next: ${((_a = s.next) == null ? void 0 : _a.text) ?? "?"}`,
    `Serial out: "${printable(tx)}"  hex: [${tx.map(h2).join(" ")}]` + (input.length ? `  (fed ${fed}/${input.length} input bytes)` : ""),
    `PC=${h4(s.pc)}h A=${h2(s.a)} B=${h2(s.b)} SP=${h2(s.sp)} DPTR=${h4(s.dptr)} PSW=${h2(s.psw)} [${flagString(s.flags)}] bank=${s.bank}`,
    `R0-R7: ${regs.map(h2).join(" ")}`,
    `Ports: ${ports.map((v, i) => `${portNames[i]}=${h2(v)}`).join(" ")}`,
    `Timers: T0 mode${s.timers.t0.mode} ${h2(s.timers.t0.th)}${h2(s.timers.t0.tl)} ${s.timers.t0.running ? "running" : "stopped"}${s.timers.t0.overflowFlag ? " TF0" : ""}; T1 mode${s.timers.t1.mode} ${h2(s.timers.t1.th)}${h2(s.timers.t1.tl)} ${s.timers.t1.running ? "running" : "stopped"}${s.timers.t1.overflowFlag ? " TF1" : ""}`,
    writes.length ? `Last port writes (${writes.length} of ${totalWrites}): ` + writes.map((w) => `P${w.port}=${h2(w.value)}@${w.cycle}`).join(" ") : "Port writes: none",
    warnings.length ? `Warnings:
${warnings.map((w) => "  - " + w).join("\n")}` : "Warnings: none"
  ];
  const data = {
    stop,
    cycles: s.cycles,
    serialOutput: { text: String.fromCharCode(...tx), hex: tx.map(h2).join(" ") },
    serialInputConsumed: fed,
    pc: s.pc,
    a: s.a,
    b: s.b,
    sp: s.sp,
    dptr: s.dptr,
    psw: s.psw,
    flags: s.flags,
    bank: s.bank,
    registers: regs,
    ports: { p0: ports[0], p1: ports[1], p2: ports[2], p3: ports[3] },
    timers: s.timers,
    portWrites: { total: totalWrites, last: writes },
    warnings
  };
  return { text: lines.join("\n") + "\n\n" + json(data) };
}
function traceTool(args) {
  const steps = optInt(args, "steps", DEFAULT_TRACE_STEPS, 1, MAX_TRACE_STEPS, true);
  const { cpu } = loadProgram(args);
  const tx = [];
  cpu.onSerialTx((b) => tx.push(b));
  const portW = [];
  cpu.onPortWrite((port, value) => portW.push(`P${port}<-${h2(value)}`));
  const out = [];
  const rows = [];
  let prev = cpu.snapshot();
  let stopped = null;
  for (let i = 0; i < steps; i++) {
    const addr = prev.pc;
    const dis = cpu.disassemble(addr);
    tx.length = 0;
    portW.length = 0;
    const r = cpu.step();
    if (r.stop && r.cycles === 0) {
      stopped = r.stop;
      break;
    }
    const cur = cpu.snapshot();
    const changes = diffSnapshots(prev, cur);
    for (const b of tx) changes.push(`TX '${printable([b])}'`);
    out.push(`${h4(addr)}  ${dis.text.padEnd(22)}${changes.length ? "; " + changes.join(", ") : ""}`);
    rows.push({ addr, text: dis.text, changes });
    prev = cur;
    if (r.stop) {
      stopped = r.stop;
      break;
    }
  }
  const header = `Traced ${rows.length} instruction(s)` + (stopped ? `, stopped: ${stopped}` : "") + `; final cycles ${prev.cycles}, PC ${h4(prev.pc)}h`;
  out.unshift(header + "\n(timer counter registers TL0/TH0/TL1/TH1 are omitted from changes)");
  return { text: out.join("\n") + "\n\n" + json({ stop: stopped, steps: rows }) };
}
const TIMER_COUNTERS = /* @__PURE__ */ new Set([138, 139, 140, 141]);
function diffSnapshots(a, b) {
  const c = [];
  const bankBase = b.bank * 8;
  const sfrName = (addr) => SFR_NAMES[addr] ?? hex8(addr);
  for (let i = 0; i < b.iram.length; i++) {
    if (a.iram[i] === b.iram[i]) continue;
    const label = i >= bankBase && i < bankBase + 8 ? `R${i - bankBase}` : `[${hex8(i)}]`;
    c.push(`${label}=${h2(b.iram[i])}`);
  }
  for (let i = 0; i < b.sfr.length; i++) {
    const addr = 128 + i;
    if (a.sfr[i] === b.sfr[i] || TIMER_COUNTERS.has(addr)) continue;
    if (addr === 153) continue;
    if (addr === 208) {
      c.push(`PSW=${h2(b.psw)} [${flagString(b.flags)}]`);
      continue;
    }
    c.push(`${addr === 224 ? "A" : sfrName(addr)}=${h2(b.sfr[i])}`);
  }
  if (a.sfr[25] !== b.sfr[25]) c.push(`SBUF=${h2(b.sfr[25])}`);
  return c;
}
function disassembleTool(args) {
  const start = optInt(args, "start", 0, 0, 65535);
  const count = optInt(args, "count", 20, 1, 500, true);
  const { cpu } = loadProgram(args);
  const lines = [];
  const rows = [];
  let addr = start;
  for (let i = 0; i < count && addr <= 65535; i++) {
    const d = cpu.disassemble(addr);
    const bytes = d.bytes.map(h2).join(" ");
    lines.push(`${h4(addr)}  ${bytes.padEnd(9)} ${d.text}`);
    rows.push({ addr, bytes, text: d.text });
    addr += d.length;
  }
  return { text: lines.join("\n") + "\n\n" + json({ lines: rows }) };
}
function listExamplesTool() {
  const index = loadIndex();
  const text = index.map((e) => `${e.id}: ${e.title ?? ""} - ${e.description ?? ""}`).join("\n");
  return { text: text + "\n\n" + json(index.map((e) => ({ id: e.id, title: e.title, description: e.description }))) };
}
function getExampleTool(args) {
  const id = reqString(args, "id");
  const index = loadIndex();
  const e = index.find((x) => x.id === id);
  if (!e) throw new ToolError(`unknown example '${id}'. Available: ${index.map((x) => x.id).join(", ")}`);
  const dir2 = examplesDir();
  const read = (f) => {
    if (!f) return void 0;
    const p = join(dir2, f);
    return existsSync(p) ? readFileSync(p, "utf8") : void 0;
  };
  const asm = read(e.asm);
  const c = read(e.c);
  const text = `Example ${e.id}: ${e.title ?? ""}
${e.description ?? ""}
${e.story ?? ""}

--- ${e.asm} ---
${asm ?? "(missing)"}

` + (c !== void 0 ? `--- ${e.c} ---
${c}

` : "") + json({ id: e.id, title: e.title, description: e.description, story: e.story, asm, c });
  return { text };
}
const TOOLS = [
  {
    name: "assemble_8051",
    description: "Assemble 8051 assembly source. Returns ok/errors with line numbers, byte size, address range and the Intel HEX.",
    inputSchema: {
      type: "object",
      properties: { source: { type: "string", description: "8051 assembly source text" } },
      required: ["source"]
    },
    run: assembleTool
  },
  {
    name: "run_8051",
    description: "Assemble (source) or load (hex) a program and run it on the emulated 8051. Reports stop reason, cycles, serial output, registers, ports, timers, warnings and the last port writes.",
    inputSchema: {
      type: "object",
      properties: {
        ...programProps,
        maxCycles: { type: "integer", description: `Machine-cycle budget (default ${DEFAULT_MAX_CYCLES}, max ${MAX_CYCLES_CAP})`, minimum: 1 },
        serialInput: { type: "string", description: "Text fed to the UART one byte at a time whenever the program has REN=1 and RI=0" },
        pins: { type: "object", description: 'External pin levels per port, e.g. { "p3": 251 } holds P3.2 low', properties: { p0: { type: "integer" }, p1: { type: "integer" }, p2: { type: "integer" }, p3: { type: "integer" } } },
        breakpoints: { type: "array", items: { type: "integer" }, description: "Code addresses at which to stop" }
      }
    },
    run: runTool
  },
  {
    name: "trace_8051",
    description: "Single-step a program and list one line per executed instruction: address, disassembly and what changed (registers, flags, RAM, SFRs).",
    inputSchema: {
      type: "object",
      properties: { ...programProps, steps: { type: "integer", description: `Instructions to trace (default ${DEFAULT_TRACE_STEPS}, max ${MAX_TRACE_STEPS})`, minimum: 1 } }
    },
    run: traceTool
  },
  {
    name: "disassemble_8051",
    description: "Disassemble a program (from assembly source or Intel HEX).",
    inputSchema: {
      type: "object",
      properties: {
        ...programProps,
        start: { type: "integer", description: "Start address (default 0)", minimum: 0, maximum: 65535 },
        count: { type: "integer", description: "Number of instructions (default 20)", minimum: 1 }
      }
    },
    run: disassembleTool
  },
  {
    name: "list_examples",
    description: "List the example programs bundled with the project.",
    inputSchema: { type: "object", properties: {} },
    run: () => listExamplesTool()
  },
  {
    name: "get_example",
    description: "Get the assembly (and C) source of a bundled example by id.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Example id from list_examples" } },
      required: ["id"]
    },
    run: getExampleTool
  }
];
function callTool(name, args) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return null;
  try {
    if (args !== void 0 && args !== null && (typeof args !== "object" || Array.isArray(args))) {
      throw new ToolError("arguments must be an object");
    }
    return tool.run(args ?? {});
  } catch (e) {
    if (e instanceof ToolError) return { text: `Error: ${e.message}`, isError: true };
    return { text: `Internal error: ${e instanceof Error ? e.message : String(e)}`, isError: true };
  }
}
const SERVER_INFO = { name: "ghost-in-the-serial", version: "0.1.0" };
const DEFAULT_PROTOCOL_VERSION = "2025-06-18";
const INSTRUCTIONS = "Tools for Intel 8051 firmware development on the Ghost in the Serial emulator: assemble_8051 assembles source to Intel HEX, run_8051 runs a program (with optional serial input, pin levels and breakpoints) and reports serial output, registers, ports and timers, trace_8051 steps through instructions and shows what each one changed, disassemble_8051 lists code, and list_examples/get_example read the bundled example programs. Use them to assemble, run and check 8051 code while writing it.";
const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const err = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
function handleMessage(msg) {
  if (typeof msg !== "object" || msg === null || Array.isArray(msg)) {
    return err(null, -32600, "Invalid Request");
  }
  const m = msg;
  const hasId = "id" in m && m["id"] !== void 0;
  const id = hasId ? m["id"] : null;
  if (typeof m["method"] !== "string") {
    return hasId && !("result" in m) && !("error" in m) ? err(id, -32600, "Invalid Request") : null;
  }
  if (!hasId) return null;
  const params = typeof m["params"] === "object" && m["params"] !== null ? m["params"] : {};
  switch (m["method"]) {
    case "initialize": {
      const pv = typeof params["protocolVersion"] === "string" ? params["protocolVersion"] : DEFAULT_PROTOCOL_VERSION;
      return ok(id, {
        protocolVersion: pv,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const name = params["name"];
      if (typeof name !== "string") return err(id, -32602, "Invalid params: 'name' is required");
      const r = callTool(name, params["arguments"]);
      if (r === null) return err(id, -32602, `Unknown tool: ${name}`);
      return ok(id, { content: [{ type: "text", text: r.text }], ...r.isError ? { isError: true } : {} });
    }
    default:
      return err(id, -32601, `Method not found: ${m["method"]}`);
  }
}
function handleLine(line) {
  const trimmed = line.trim();
  if (trimmed === "") return null;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return JSON.stringify(err(null, -32700, "Parse error"));
  }
  if (Array.isArray(parsed)) {
    const responses = parsed.map(handleMessage).filter((r2) => r2 !== null);
    return responses.length ? JSON.stringify(responses) : null;
  }
  const r = handleMessage(parsed);
  return r ? JSON.stringify(r) : null;
}
const dir = examplesDir();
if (!existsSync(join(dir, "index.json"))) {
  process.stderr.write(`[ghost-8051] WARNING: examples folder not found at ${dir}. list_examples/get_example will fail.
`);
}
process.stderr.write("[ghost-8051] MCP server ready (stdio)\n");
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let nl;
  while ((nl = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, nl);
    buffer = buffer.slice(nl + 1);
    const out = handleLine(line);
    if (out !== null) process.stdout.write(out + "\n");
  }
});
process.stdin.on("end", () => {
  const out = handleLine(buffer);
  buffer = "";
  if (out !== null) process.stdout.write(out + "\n");
});
