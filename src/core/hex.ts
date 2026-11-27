// Intel HEX parser. Parses the whole file first; the caller commits afterwards.

export class HexError extends Error {
  readonly line: number;
  readonly reason: string;
  constructor(line: number, reason: string) {
    super(`Intel HEX error on line ${line}: ${reason}`);
    this.name = 'HexError';
    this.line = line;
    this.reason = reason;
  }
}

export interface HexChunk {
  address: number;
  bytes: number[];
}

export interface ParsedHex {
  chunks: HexChunk[];
  min: number;
  max: number;
}

export function parseHex(text: string, codeSize = 0x10000): ParsedHex {
  const chunks: HexChunk[] = [];
  let base = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = -1;
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = (lines[i] ?? '').trim();
    if (raw === '') continue;
    if (raw[0] !== ':') throw new HexError(lineNo, 'record must start with ":"');
    const digits = raw.slice(1);
    if (digits.length < 10 || digits.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(digits)) {
      throw new HexError(lineNo, 'malformed record');
    }
    const bytes = (digits.match(/../g) ?? []).map((h) => parseInt(h, 16));
    const len = bytes[0]!;
    if (bytes.length !== len + 5) throw new HexError(lineNo, 'length field does not match record size');
    const sum = bytes.reduce((s, b) => s + b, 0) & 0xff;
    if (sum !== 0) throw new HexError(lineNo, 'checksum mismatch');

    const addr = (bytes[1]! << 8) | bytes[2]!;
    const type = bytes[3]!;
    const data = bytes.slice(4, 4 + len);

    if (type === 0x00) {
      const start = base + addr;
      const end = start + len; // exclusive
      if (end > codeSize) {
        throw new HexError(lineNo, `data at ${start.toString(16).toUpperCase()}h exceeds code size`);
      }
      if (len > 0) {
        chunks.push({ address: start, bytes: data });
        min = Math.min(min, start);
        max = Math.max(max, end - 1);
      }
    } else if (type === 0x01) {
      break; // EOF: ignore anything after it
    } else if (type === 0x02 || type === 0x04) {
      if (len !== 2) throw new HexError(lineNo, `type ${type.toString(16).padStart(2, '0')} needs 2 data bytes`);
      const value = (data[0]! << 8) | data[1]!;
      base = type === 0x02 ? value << 4 : value * 0x10000;
      if (base >= 0x10000 && base >= codeSize) {
        throw new HexError(lineNo, 'extended address is outside the code space');
      }
    } else if (type === 0x03 || type === 0x05) {
      // start addresses: ignored
    } else {
      throw new HexError(lineNo, `unknown record type ${type.toString(16).padStart(2, '0')}`);
    }
  }

  if (chunks.length === 0) return { chunks, min: 0, max: 0 };
  return { chunks, min, max };
}
