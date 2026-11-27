// Narrator strip: says in plain English what the chip is about to do (and what it just did).

import type { CpuSnapshot } from '../../core/index';
import { el } from '../dom';
import { explainInstruction } from '../explain';
import type { Panel } from '../panel';

export class NarratorPanel implements Panel {
  private next!: HTMLElement;
  private last!: HTMLElement;

  mount(root: HTMLElement): void {
    root.classList.add('narrator');
    root.setAttribute('aria-live', 'polite');
    this.next = el('p', 'narrator-line');
    this.last = el('p', 'narrator-line narrator-last');
    root.append(this.next, this.last);
  }

  render(curr: CpuSnapshot, prev: CpuSnapshot | null): void {
    const upcoming = curr.next;
    this.next.replaceChildren();
    if (upcoming) {
      this.next.append(
        el('span', 'narrator-tag', 'NEXT'),
        el('code', 'narrator-code', upcoming.text),
        document.createTextNode(' ' + explainInstruction(upcoming.text)),
      );
    }

    // Only describe the previous instruction when stepping (a few cycles apart).
    const stepped = prev !== null && curr.cycles > prev.cycles && curr.cycles - prev.cycles <= 8;
    this.last.replaceChildren();
    if (stepped && prev?.next) {
      this.last.append(
        el('span', 'narrator-tag', 'JUST RAN'),
        el('code', 'narrator-code', prev.next.text),
        document.createTextNode(' ' + explainInstruction(prev.next.text)),
      );
    }
  }
}
