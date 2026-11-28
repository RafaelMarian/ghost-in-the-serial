// Demo caption overlay for recording the video. Off unless the URL contains `?demo`.
//   PageDown / PageUp           next / previous caption (when no text field has focus; presenter clickers send these)
//   Ctrl+Alt+Right / Left       next / previous caption, also while typing in a field
//   Ctrl+Alt+H                  hide / show the caption bar
// Captions come from demoCaptions.ts, the same source as docs/demo-captions.srt.

import { appCaptions, parseDemoParam } from './demoCaptions';
import { el } from './dom';

function inTextField(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  return node.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName);
}

export function setupDemoOverlay(search: string): void {
  const start = parseDemoParam(search);
  if (start === null) return;
  const lines = appCaptions();

  const bar = el('div', 'demo-caption');
  bar.setAttribute('aria-hidden', 'true'); // visual aid for the recording only
  const text = el('p', 'demo-caption-text');
  bar.append(text);
  document.body.append(bar);

  let index = Math.min(start, lines.length - 1);
  let hidden = false;

  const show = (): void => {
    const caption = index >= 0 ? lines[index] : undefined;
    bar.classList.toggle('empty', caption === undefined || hidden);
    text.classList.remove('in');
    void text.offsetWidth; // restart the fade-in
    text.textContent = caption?.text ?? '';
    text.classList.add('in');
    console.info(`[demo] caption ${index + 1}/${lines.length}${caption ? `: ${caption.text}` : ' (blank)'}`);
  };
  const move = (delta: number): void => {
    index = Math.max(-1, Math.min(lines.length - 1, index + delta));
    show();
  };

  // Capture phase, so the caption keys win over the app's own shortcuts.
  window.addEventListener(
    'keydown',
    (e) => {
      const ctrlAlt = e.ctrlKey && e.altKey;
      let delta = 0;
      if (ctrlAlt && e.key === 'ArrowRight') delta = 1;
      else if (ctrlAlt && e.key === 'ArrowLeft') delta = -1;
      else if (!inTextField(e.target) && e.key === 'PageDown') delta = 1;
      else if (!inTextField(e.target) && e.key === 'PageUp') delta = -1;
      else if (ctrlAlt && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        e.stopPropagation();
        hidden = !hidden;
        show();
        return;
      } else return;
      e.preventDefault();
      e.stopPropagation();
      move(delta);
    },
    true,
  );

  console.info('[demo] caption mode: PageDown = next, PageUp = previous, Ctrl+Alt+Right/Left in text fields, Ctrl+Alt+H = hide');
  show();
}
