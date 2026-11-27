// Plain-English explanations of 8051 instructions for non-technical viewers. Pure, no DOM.

import { BIT, SFR_NAMES } from '../core/index';

const SFR_SET = new Set(Object.values(SFR_NAMES));
const BIT_SET = new Set(Object.keys(BIT));

/** Describe one operand in everyday words. */
export function describeOperand(op: string): string {
  let m: RegExpMatchArray | null;
  if ((m = op.match(/^#(.+)$/))) return `the number ${m[1]}`;
  if (op === 'A') return 'A (the CPU\u2019s main workspace)';
  if (op === 'B') return 'register B';
  if (op === 'C') return 'the carry flag';
  if (op === 'AB') return 'A and B';
  if (op === 'DPTR') return 'the 16-bit pointer DPTR';
  if (op === '@A+DPTR' || op === '@A+PC') return 'a lookup table in program memory';
  if (op === '@DPTR') return 'external memory at DPTR';
  if (/^R\d$/.test(op)) return `register ${op}`;
  if (/^@R\d$/.test(op)) return `the memory cell that ${op.slice(1)} points to`;
  if ((m = op.match(/^\/(.+)$/))) return `the opposite of ${describeOperand(m[1]!)}`;
  if (/^P[0-3]\.\d$/.test(op)) return `pin ${op}`;
  if (/^P[0-3]$/.test(op)) return `port ${op} (8 pins)`;
  if (SFR_SET.has(op)) return `the ${op} control register`;
  if (BIT_SET.has(op)) return `the ${op} bit`;
  if (/^[0-9][0-9A-F]?h$/.test(op)) return `memory cell ${op}`;
  if (/^[0-9A-F]{3,5}h$/.test(op)) return `address ${op}`;
  return op;
}

function split(text: string): { mnemonic: string; operands: string[] } {
  const space = text.indexOf(' ');
  if (space < 0) return { mnemonic: text, operands: [] };
  return { mnemonic: text.slice(0, space), operands: text.slice(space + 1).split(',') };
}

/** One sentence that says what an instruction does. */
export function explainInstruction(text: string): string {
  const { mnemonic, operands } = split(text);
  const [a, b, c] = operands;
  const d = (op: string | undefined): string => (op === undefined ? '' : describeOperand(op));

  switch (mnemonic) {
    case 'NOP':
      return 'Do nothing for one tick.';
    case 'MOV':
      return `Copy ${d(b)} into ${d(a)}.`;
    case 'MOVC':
      return 'Read one byte from a lookup table in program memory into A.';
    case 'MOVX':
      return a === 'A' ? 'Read one byte from external memory into A.' : 'Write A to external memory.';
    case 'XCH':
      return `Swap A with ${d(b)}.`;
    case 'XCHD':
      return 'Swap the low half-bytes of A and a memory cell.';
    case 'PUSH':
      return `Save ${d(a)} on the stack (a pile of notes the CPU can come back to).`;
    case 'POP':
      return `Take the top item off the stack and put it in ${d(a)}.`;
    case 'ADD':
      return `Add ${d(b)} to A.`;
    case 'ADDC':
      return `Add ${d(b)} and the carry flag to A.`;
    case 'SUBB':
      return `Subtract ${d(b)} (and any borrow) from A.`;
    case 'INC':
      return `Add 1 to ${d(a)}.`;
    case 'DEC':
      return `Subtract 1 from ${d(a)}.`;
    case 'MUL':
      return 'Multiply A by B.';
    case 'DIV':
      return 'Divide A by B (quotient in A, remainder in B).';
    case 'DA':
      return 'Fix A after adding decimal (BCD) digits.';
    case 'ANL':
      return `Keep only the bits that are 1 in both ${d(a)} and ${d(b)} (AND).`;
    case 'ORL':
      return `Turn on every bit of ${d(a)} that is on in ${d(b)} (OR).`;
    case 'XRL':
      return `Flip the bits of ${d(a)} wherever ${d(b)} has a 1 (XOR).`;
    case 'CLR':
      return a === 'A' || a === 'C' ? `Set ${d(a)} to 0.` : `Switch ${d(a)} off (0).`;
    case 'SETB':
      return `Switch ${d(a)} on (1).`;
    case 'CPL':
      return `Flip ${d(a)} (0 becomes 1, 1 becomes 0).`;
    case 'SWAP':
      return 'Swap the two halves of A.';
    case 'RL':
    case 'RLC':
      return 'Shift the bits of A one place to the left.';
    case 'RR':
    case 'RRC':
      return 'Shift the bits of A one place to the right.';
    case 'SJMP':
    case 'AJMP':
    case 'LJMP':
      return `Jump to address ${a}.`;
    case 'JMP':
      return 'Jump to an address worked out from A and DPTR.';
    case 'ACALL':
    case 'LCALL':
      return `Call the routine at ${a}, remembering where to come back to.`;
    case 'RET':
      return 'Return from the routine to where it was called.';
    case 'RETI':
      return 'Return from an interrupt to what the program was doing.';
    case 'JZ':
      return `If A is 0, jump to ${a}; otherwise carry on.`;
    case 'JNZ':
      return `If A is not 0, jump to ${a}; otherwise carry on.`;
    case 'JC':
      return `If the carry flag is on, jump to ${a}; otherwise carry on.`;
    case 'JNC':
      return `If the carry flag is off, jump to ${a}; otherwise carry on.`;
    case 'JB':
      return `If ${d(a)} is on, jump to ${b}; otherwise carry on.`;
    case 'JNB':
      return `If ${d(a)} is off, jump to ${b} (this is how the chip waits for something).`;
    case 'JBC':
      return `If ${d(a)} is on, switch it off and jump to ${b}.`;
    case 'DJNZ':
      return `Subtract 1 from ${d(a)}; if it is not 0 yet, jump to ${b} (a countdown loop).`;
    case 'CJNE':
      return `Compare ${d(a)} with ${d(b)}; if they differ, jump to ${c}.`;
    default:
      return `${mnemonic} instruction.`;
  }
}
