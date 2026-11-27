// 7-segment display on P2 (common cathode: a bit set to 1 lights the segment). Pure model.
// bit0=a, bit1=b, bit2=c, bit3=d, bit4=e, bit5=f, bit6=g, bit7=dp.

export interface SevenSegment {
  segments: { a: boolean; b: boolean; c: boolean; d: boolean; e: boolean; f: boolean; g: boolean; dp: boolean };
  /** The digit or letter shown (0-9, A-F, '-', ' ' for blank) or '?' when not recognisable. */
  glyph: string;
}

/** Segment patterns (without dp) for the glyphs we recognise. */
const GLYPHS: Record<number, string> = {
  0x3f: '0', 0x06: '1', 0x5b: '2', 0x4f: '3', 0x66: '4', 0x6d: '5', 0x7d: '6', 0x07: '7',
  0x7f: '8', 0x6f: '9', 0x77: 'A', 0x7c: 'B', 0x39: 'C', 0x5e: 'D', 0x79: 'E', 0x71: 'F',
  0x40: '-', 0x00: ' ',
};

export function sevenSegment(value: number): SevenSegment {
  const v = value & 0xff;
  const bit = (n: number): boolean => (v & (1 << n)) !== 0;
  return {
    segments: { a: bit(0), b: bit(1), c: bit(2), d: bit(3), e: bit(4), f: bit(5), g: bit(6), dp: bit(7) },
    glyph: GLYPHS[v & 0x7f] ?? '?',
  };
}
