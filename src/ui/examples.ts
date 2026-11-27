// Bundled example programs, imported as raw strings so everything works on static hosting.
// Examples without a verified .hex file are assembled in the browser from their .asm source.

import { assemble } from '../asm/assembler';

export interface Example {
  id: string;
  title: string;
  description: string;
  /** One or two plain-language sentences for non-technical viewers. */
  story: string;
  hex: string;
  asm: string;
  c: string | null;
  /** Assembly line -> address, used to highlight the running source line. */
  listing: { line: number; addr: number }[];
}

const files = import.meta.glob('../../examples/*', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

interface IndexEntry {
  id: string;
  title: string;
  description: string;
  story?: string;
  hex?: string;
  asm: string;
  c?: string;
}

export function loadExamples(): Example[] {
  const index = JSON.parse(files['../../examples/index.json'] ?? '[]') as IndexEntry[];
  return index.map((entry) => {
    const asm = files[`../../examples/${entry.asm}`] ?? '';
    const assembled = assemble(asm);
    const hex = entry.hex ? (files[`../../examples/${entry.hex}`] ?? '') : assembled.hex;
    return {
      id: entry.id,
      title: entry.title,
      description: entry.description,
      story: entry.story ?? entry.description,
      hex,
      asm,
      c: entry.c ? (files[`../../examples/${entry.c}`] ?? null) : null,
      listing: assembled.listing.filter((l) => l.bytes.length > 0).map((l) => ({ line: l.line, addr: l.addr })),
    };
  });
}
