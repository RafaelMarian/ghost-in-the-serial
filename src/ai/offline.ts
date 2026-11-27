// Deterministic, rule-based Ghost answer. Used when the AI proxy is off or failing.

import type { CpuSnapshot } from '../core/index';
import { collectChanges, hexByte, hexWord, isSelfLoop, type GhostExtra, type GhostQuestion } from './buildPrompt';
import { explainInstruction } from '../ui/explain';

const PORT_NAMES = new Set(['P0', 'P1', 'P2', 'P3']);

function joinList(items: string[]): string {
  return items.join('; ');
}

export function offlineExplain(
  before: CpuSnapshot | null,
  after: CpuSnapshot,
  _question: GhostQuestion = 'instruction',
  extra: GhostExtra = {},
): string {
  const parts: string[] = [];
  const stop = extra.stop ?? after.halted ?? (isSelfLoop(after) ? 'SelfLoop' : null);

  const done = before?.next ?? null;
  if (before !== null && done !== null) {
    parts.push(`I just ran ${done.text} at ${hexWord(before.pc)}. ${explainInstruction(done.text)}`);
  } else {
    parts.push('Nothing has run yet.');
  }

  const ch = collectChanges(before, after);
  const bits: string[] = [];
  for (const [name, [b, a]] of Object.entries(ch.regs)) {
    if (name === 'PC' || name === 'PSW') continue;
    bits.push(`${name} went from ${b} to ${a}`);
  }
  for (const [name, [b, a]] of Object.entries(ch.sfr)) {
    const label = PORT_NAMES.has(name) ? `port ${name} (the pins)` : name;
    bits.push(`${label} went from ${b} to ${a}`);
  }
  for (const [addr, [b, a]] of Object.entries(ch.iram)) {
    bits.push(`RAM cell ${addr} went from ${b} to ${a}`);
  }
  if (bits.length > 0) parts.push(`Changed: ${joinList(bits)}.`);
  else if (before !== null && done !== null) parts.push('No registers or memory changed.');

  const flags = Object.entries(ch.flags);
  if (flags.length > 0) {
    parts.push(
      `Flags: ${flags.map(([n, [b, a]]) => `${n} ${b}\u2192${a}`).join(', ')}.`,
    );
  } else if (before !== null) {
    parts.push('No flags changed.');
  }

  if (after.next !== null && stop === null) {
    parts.push(`Next up at ${hexWord(after.pc)}: ${after.next.text}. ${explainInstruction(after.next.text)}`);
  }

  for (const w of after.warnings.slice(0, 3)) parts.push(`Warning: ${w}`);

  if (stop === 'SelfLoop') {
    parts.push('The program has finished: it is parked on a jump-to-itself loop (SJMP $), so nothing more will change.');
  } else if (stop === 'IllegalOpcode') {
    parts.push(
      `The CPU hit an illegal opcode at ${hexWord(after.pc)} (A5h is not a real instruction), so it stopped. Check that the code was loaded and the PC points at real code.`,
    );
  } else if (stop === 'Breakpoint') {
    parts.push(`Stopped at a breakpoint at ${hexWord(after.pc)}.`);
  }

  parts.push(`(Offline ghost: A=${hexByte(after.a)}, PC=${hexWord(after.pc)}. Enable the AI proxy for richer answers.)`);
  return parts.join(' ');
}
