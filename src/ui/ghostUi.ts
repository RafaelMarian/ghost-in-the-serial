// "Ask the Ghost": a speech bubble that explains what just happened, using the AI proxy when it is
// configured and the offline rule-based ghost otherwise (src/ai).

import { aiAvailable, askGhost } from '../ai/index';
import type { UiController } from './controller';

export interface GhostUiDeps {
  controller: () => UiController;
  source: () => string;
  serialOut: () => string;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

export function setupGhost(deps: GhostUiDeps): void {
  const bubble = byId('ghost-bubble');
  const text = byId('ghost-text');
  const badge = byId('ghost-source');
  const openButton = byId<HTMLButtonElement>('btn-ghost');
  const stepButton = byId<HTMLButtonElement>('ghost-step');
  const programButton = byId<HTMLButtonElement>('ghost-program');
  let busy = false;

  void aiAvailable().then((on) => {
    openButton.title = on ? 'Ask the Ghost (AI)' : 'Ask the Ghost (offline mode: no AI key configured)';
  });

  const ask = async (question: 'instruction' | 'program'): Promise<void> => {
    if (busy) return;
    busy = true;
    bubble.hidden = false;
    text.textContent = 'The ghost is thinking\u2026';
    badge.textContent = '';
    stepButton.disabled = true;
    programButton.disabled = true;
    try {
      const ui = deps.controller();
      const stop = ui.lastStop;
      const answer = await askGhost({
        before: ui.previousSnapshot,
        after: ui.cpu.snapshot(),
        question,
        extra: {
          source: deps.source(),
          serialOut: deps.serialOut(),
          ...(stop !== undefined ? { stop } : {}),
        },
      });
      text.textContent = answer.text;
      badge.textContent = answer.source === 'ai' ? 'AI ghost' : 'offline ghost';
      badge.title =
        answer.source === 'ai'
          ? 'Written by an AI model from the emulator state only.'
          : 'Rule-based explanation (no AI configured or the AI did not answer).';
    } finally {
      busy = false;
      stepButton.disabled = false;
      programButton.disabled = false;
    }
  };

  openButton.addEventListener('click', () => void ask('instruction'));
  stepButton.addEventListener('click', () => void ask('instruction'));
  programButton.addEventListener('click', () => void ask('program'));
  byId('ghost-close').addEventListener('click', () => {
    bubble.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !bubble.hidden) bubble.hidden = true;
  });
}
