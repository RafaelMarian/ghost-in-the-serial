// Captions for the demo video. PURE and dependency-free (no DOM, no imports), so that both the
// in-app caption overlay (demoOverlay.ts, `?demo` in the URL) and the subtitle file generator
// (scripts/make-captions-srt.mjs -> docs/demo-captions.srt) read the same lines.
// Timings follow docs/DEMO_SCRIPT.md.

export interface Caption {
  /** Start time in seconds from the beginning of the video (used for the .srt file). */
  at: number;
  text: string;
  /**
   * 'app': shown by the in-app overlay while you record the browser.
   * 'kiro': recorded in Kiro, outside the browser; add these in the video editor or upload the .srt.
   */
  scene: 'app' | 'kiro';
}

/** Length of the whole video in seconds (end time of the last caption). */
export const DEMO_LENGTH = 180;

export const CAPTIONS: readonly Caption[] = [
  { at: 0, scene: 'app', text: '1980: Intel releases the 8051.' },
  { at: 5, scene: 'app', text: 'It taught a generation of engineers, and it still hides in remote controls and washing machines.' },
  { at: 10, scene: 'app', text: "But you can't see it think. Until now." },
  { at: 15, scene: 'app', text: 'Ghost in the Serial: a real 8051, running in your browser.' },
  { at: 25, scene: 'app', text: 'Every instruction is explained in plain English. What changes flashes like a ghostly afterimage.' },
  { at: 40, scene: 'app', text: 'Press Run, and the ghost speaks over the serial port.' },
  { at: 47, scene: 'app', text: 'The x-ray shows which parts of the chip are working, and which pins are moving.' },
  { at: 55, scene: 'app', text: 'The haunted breadboard: an LCD with a custom ghost character...' },
  { at: 65, scene: 'app', text: '...a seven-segment digit, push buttons, and a buzzer you can hear.' },
  { at: 80, scene: 'app', text: 'For beginners: eight lessons, checked by the chip itself.' },
  { at: 90, scene: 'app', text: 'A wrong answer? It tells you exactly what went wrong.' },
  { at: 100, scene: 'app', text: 'Fix one line, press Check, and the lantern lights.' },
  { at: 110, scene: 'app', text: 'Stuck? Ask the Ghost. It explains what just happened, using only the real emulator state.' },
  { at: 130, scene: 'kiro', text: 'Built with Kiro: specs pinned down all 255 opcodes and their timing.' },
  { at: 140, scene: 'kiro', text: 'Hooks run the tests on every save and guard the verified HEX images.' },
  { at: 148, scene: 'kiro', text: 'Property-based tests found a real bug the unit tests missed.' },
  { at: 156, scene: 'kiro', text: 'Through our MCP server, Kiro runs the very chip it is programming.' },
  { at: 165, scene: 'app', text: 'Ghost in the Serial. A dead chip, back from the grave.' },
  { at: 172, scene: 'app', text: 'ghostintheserial.netlify.app' },
];

/** The captions the in-app overlay steps through, in order. */
export function appCaptions(captions: readonly Caption[] = CAPTIONS): Caption[] {
  return captions.filter((c) => c.scene === 'app');
}

function srtTime(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = ms % 1000;
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${two(h)}:${two(m)}:${two(s)},${String(rest).padStart(3, '0')}`;
}

/** SubRip (.srt) text: each caption lasts until the next one starts; the last until `length`. */
export function toSrt(captions: readonly Caption[] = CAPTIONS, length: number = DEMO_LENGTH): string {
  return captions
    .map((c, i) => {
      const end = captions[i + 1]?.at ?? length;
      return `${i + 1}\r\n${srtTime(c.at)} --> ${srtTime(end)}\r\n${c.text}\r\n`;
    })
    .join('\r\n');
}

/**
 * Reads the `demo` URL parameter. Returns null when demo mode is off, otherwise the index of the
 * first caption to show: -1 for `?demo` (start blank), or n-1 for `?demo=n` (1-based for people).
 */
export function parseDemoParam(search: string): number | null {
  const params = new URLSearchParams(search);
  if (!params.has('demo')) return null;
  const raw = params.get('demo') ?? '';
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 ? n - 1 : -1;
}
