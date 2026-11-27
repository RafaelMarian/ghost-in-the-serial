// SFR addresses, bit addresses and symbolic names (design.md "SFR map").

export const SFR = {
  P0: 0x80,
  SP: 0x81,
  DPL: 0x82,
  DPH: 0x83,
  PCON: 0x87,
  TCON: 0x88,
  TMOD: 0x89,
  TL0: 0x8a,
  TL1: 0x8b,
  TH0: 0x8c,
  TH1: 0x8d,
  P1: 0x90,
  SCON: 0x98,
  SBUF: 0x99,
  P2: 0xa0,
  IE: 0xa8,
  P3: 0xb0,
  IP: 0xb8,
  PSW: 0xd0,
  ACC: 0xe0,
  B: 0xf0,
} as const;

/** Implemented SFR addresses. Everything else in 80h-FFh is unimplemented. */
export const IMPLEMENTED_SFRS: ReadonlySet<number> = new Set<number>(Object.values(SFR));

export const PORT_ADDRS = [SFR.P0, SFR.P1, SFR.P2, SFR.P3] as const;

/** Masks inside TCON. */
export const TCON_MASK = {
  IT0: 0x01, IE0: 0x02, IT1: 0x04, IE1: 0x08,
  TR0: 0x10, TF0: 0x20, TR1: 0x40, TF1: 0x80,
} as const;

/** Masks inside SCON. */
export const SCON_MASK = {
  RI: 0x01, TI: 0x02, RB8: 0x04, TB8: 0x08, REN: 0x10, SM2: 0x20, SM1: 0x40, SM0: 0x80,
} as const;

/** Masks inside IE / IP. */
export const IE_MASK = {
  EX0: 0x01, ET0: 0x02, EX1: 0x04, ET1: 0x08, ES: 0x10, EA: 0x80,
} as const;

/** Masks inside PSW. */
export const PSW_MASK = {
  P: 0x01, OV: 0x04, RS0: 0x08, RS1: 0x10, F0: 0x20, AC: 0x40, CY: 0x80,
} as const;

/** Bit addresses (design SFR map). */
export const BIT = {
  IT0: 0x88, IE0: 0x89, IT1: 0x8a, IE1: 0x8b, TR0: 0x8c, TF0: 0x8d, TR1: 0x8e, TF1: 0x8f,
  RI: 0x98, TI: 0x99, RB8: 0x9a, TB8: 0x9b, REN: 0x9c, SM2: 0x9d, SM1: 0x9e, SM0: 0x9f,
  EX0: 0xa8, ET0: 0xa9, EX1: 0xaa, ET1: 0xab, ES: 0xac, EA: 0xaf,
  PX0: 0xb8, PT0: 0xb9, PX1: 0xba, PT1: 0xbb, PS: 0xbc,
  P: 0xd0, OV: 0xd2, RS0: 0xd3, RS1: 0xd4, F0: 0xd5, AC: 0xd6, CY: 0xd7,
} as const;

/** Interrupt vectors. */
export const VECTOR = { EX0: 0x03, TF0: 0x0b, EX1: 0x13, TF1: 0x1b, SERIAL: 0x23 } as const;

export const SFR_NAMES: Readonly<Record<number, string>> = {
  0x80: 'P0', 0x81: 'SP', 0x82: 'DPL', 0x83: 'DPH', 0x87: 'PCON',
  0x88: 'TCON', 0x89: 'TMOD', 0x8a: 'TL0', 0x8b: 'TL1', 0x8c: 'TH0', 0x8d: 'TH1',
  0x90: 'P1', 0x98: 'SCON', 0x99: 'SBUF', 0xa0: 'P2', 0xa8: 'IE', 0xb0: 'P3',
  0xb8: 'IP', 0xd0: 'PSW', 0xe0: 'ACC', 0xf0: 'B',
};

const NAMED_BITS: Record<number, string> = {};
for (const [name, addr] of Object.entries(BIT)) NAMED_BITS[addr] = name;
// PSW bit 1 is a user flag; give it a name too.
NAMED_BITS[0xd1] = 'PSW.1';

/** Symbolic name of a bit address, e.g. 0x8E -> 'TR1', 0x90 -> 'P1.0', 0x24 -> '24h.4'. */
export function bitName(bitAddr: number): string {
  const named = NAMED_BITS[bitAddr];
  if (named !== undefined) return named;
  const bit = bitAddr & 7;
  if (bitAddr < 0x80) {
    const byte = 0x20 + (bitAddr >> 3);
    return `${byte.toString(16).toUpperCase()}h.${bit}`;
  }
  const base = bitAddr & 0xf8;
  const sfrName = SFR_NAMES[base];
  if (sfrName !== undefined) return `${sfrName}.${bit}`;
  const digits = base.toString(16).toUpperCase();
  return `${/^[A-F]/.test(digits) ? '0' : ''}${digits}h.${bit}`;
}
