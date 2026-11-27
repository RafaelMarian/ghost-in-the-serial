// Serial console: a small terminal for the chip's UART.
// TX output (text or hex view, typewriter effect), curse messages, and an RX sender with
// line endings and hex input so you can play with the serial line.

import { el, hex2, panelBody } from '../dom';
import type { Panel } from '../panel';

const MAX_CHARS = 20_000;
const MAX_HEX_BYTES = 4_000;

/** Turn a received byte into display text; `lastWasCr` handles CR+LF pairs. */
export function formatTxByte(byte: number, lastWasCr: boolean): { text: string; cr: boolean } {
  if (byte === 0x0d) return { text: '\n', cr: true };
  if (byte === 0x0a) return { text: lastWasCr ? '' : '\n', cr: false };
  if (byte >= 0x20 && byte < 0x7f) return { text: String.fromCharCode(byte), cr: false };
  return { text: `<${hex2(byte)}>`, cr: false };
}

const ENDINGS: Record<string, number[]> = { none: [], cr: [0x0d], crlf: [0x0d, 0x0a], lf: [0x0a] };

/** Turn what the user typed into bytes. Returns an error message for bad hex input. */
export function parseRxInput(
  text: string,
  options: { hex: boolean; ending: 'none' | 'cr' | 'crlf' | 'lf' },
): { bytes: number[] } | { error: string } {
  const bytes: number[] = [];
  if (options.hex) {
    const tokens = text.trim().split(/[\s,]+/).filter(Boolean);
    for (const token of tokens) {
      if (!/^(0x)?[0-9a-fA-F]{1,2}$/.test(token)) return { error: `"${token}" is not a hex byte (use 00-FF)` };
      bytes.push(parseInt(token.replace(/^0x/, ''), 16));
    }
  } else {
    for (const ch of text) bytes.push(ch.charCodeAt(0) & 0xff);
  }
  bytes.push(...(ENDINGS[options.ending] ?? []));
  return { bytes };
}

export class ConsolePanel implements Panel {
  private out!: HTMLElement;
  private hexOut!: HTMLElement;
  private counters!: HTMLElement;
  private text = '';
  private readonly queue: string[] = [];
  private lastWasCr = false;
  private pumping = false;
  private txCount = 0;
  private rxCount = 0;
  private hexBytes: number[] = [];
  private textNode: HTMLElement | null = null;

  constructor(private readonly onSend: (bytes: number[], label: string) => void) {}

  mount(root: HTMLElement): void {
    const body = panelBody(
      root,
      'Serial console',
      'The chip\u2019s serial port (9600 baud). Its output appears here; type below to talk to it.',
    );

    const bar = el('div', 'console-bar');
    const view = el('select');
    view.setAttribute('aria-label', 'Output view');
    view.append(new Option('Text', 'text'), new Option('Hex bytes', 'hex'));
    const clear = el('button', undefined, 'Clear');
    clear.type = 'button';
    clear.setAttribute('aria-label', 'Clear the console');
    this.counters = el('span', 'legend', 'TX 0 · RX 0 bytes');
    bar.append(view, clear, this.counters);

    this.out = el('pre', 'console-out');
    this.out.setAttribute('role', 'log');
    this.out.setAttribute('aria-live', 'polite');
    this.out.setAttribute('aria-label', 'Serial output (TX)');
    this.hexOut = el('pre', 'console-out');
    this.hexOut.hidden = true;
    this.hexOut.setAttribute('aria-label', 'Serial output as hex bytes');

    const form = el('form', 'console-in');
    const input = el('input');
    input.type = 'text';
    input.placeholder = 'speak to the ghost (RX)...';
    input.setAttribute('aria-label', 'Serial input (RX)');
    input.autocomplete = 'off';
    const ending = el('select');
    ending.setAttribute('aria-label', 'Line ending to add');
    ending.append(
      new Option('+ Enter (CR)', 'cr'),
      new Option('+ CR LF', 'crlf'),
      new Option('+ LF', 'lf'),
      new Option('no ending', 'none'),
    );
    const hexLabel = el('label', 'check');
    const hexBox = el('input');
    hexBox.type = 'checkbox';
    hexLabel.append(hexBox, document.createTextNode(' hex'));
    hexLabel.title = 'Send raw bytes, for example: 41 42 0D';
    const send = el('button', undefined, 'Send');
    send.type = 'submit';
    send.setAttribute('aria-label', 'Send to the serial port');
    form.append(input, ending, hexLabel, send);

    view.addEventListener('change', () => {
      const hexView = view.value === 'hex';
      this.out.hidden = hexView;
      this.hexOut.hidden = !hexView;
    });
    clear.addEventListener('click', () => this.clear());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const parsed = parseRxInput(input.value, {
        hex: hexBox.checked,
        ending: ending.value as 'none' | 'cr' | 'crlf' | 'lf',
      });
      if ('error' in parsed) {
        this.curse(parsed.error);
        return;
      }
      if (parsed.bytes.length === 0) return;
      this.rxCount += parsed.bytes.length;
      this.updateCounters();
      this.onSend(parsed.bytes, hexBox.checked ? parsed.bytes.map(hex2).join(' ') : input.value);
      input.value = '';
    });

    body.append(bar, this.out, this.hexOut, form);
  }

  /** A byte came out of the UART (typewriter effect). */
  tx(byte: number): void {
    this.txCount++;
    this.updateCounters();
    this.hexBytes.push(byte);
    if (this.hexBytes.length > MAX_HEX_BYTES) this.hexBytes.splice(0, this.hexBytes.length - MAX_HEX_BYTES);
    this.renderHex();
    const { text, cr } = formatTxByte(byte, this.lastWasCr);
    this.lastWasCr = cr;
    for (const ch of text) this.queue.push(ch);
    this.startPump();
  }

  /** The last `max` transmitted bytes as text (non-printable bytes as <xx>), for the Ghost. */
  recentText(max = 400): string {
    return this.hexBytes
      .slice(-max)
      .map((b) => (b === 0x0d ? '\r' : b === 0x0a ? '\n' : b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : `<${hex2(b)}>`))
      .join('');
  }

  /** Echo of what the user sent on RX. */
  echoRx(label: string): void {
    this.flushQueue();
    this.append(`\n» ${label}\n`, 'rx');
  }

  /** Error message styled as a curse. */
  curse(message: string): void {
    this.flushQueue();
    this.out.append(el('span', 'curse', `\n☠ ${message}\n`));
    this.out.scrollTop = this.out.scrollHeight;
  }

  clear(): void {
    this.queue.length = 0;
    this.text = '';
    this.lastWasCr = false;
    this.hexBytes = [];
    this.txCount = 0;
    this.rxCount = 0;
    this.textNode = null;
    this.out.replaceChildren();
    this.hexOut.textContent = '';
    this.updateCounters();
  }

  render(): void {
    /* output is event-driven */
  }

  private updateCounters(): void {
    this.counters.textContent = `TX ${this.txCount} · RX ${this.rxCount} bytes`;
  }

  private renderHex(): void {
    const rows: string[] = [];
    for (let i = 0; i < this.hexBytes.length; i += 8) {
      const chunk = this.hexBytes.slice(i, i + 8);
      const ascii = chunk.map((b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.')).join('');
      rows.push(`${chunk.map(hex2).join(' ').padEnd(23, ' ')}  ${ascii}`);
    }
    this.hexOut.textContent = rows.join('\n');
    this.hexOut.scrollTop = this.hexOut.scrollHeight;
  }

  private append(text: string, className?: string): void {
    if (className) {
      this.out.append(el('span', className, text));
    } else {
      const node = this.ensureTextNode();
      this.text += text;
      if (this.text.length > MAX_CHARS) this.text = this.text.slice(-MAX_CHARS);
      node.textContent = this.text;
    }
    this.out.scrollTop = this.out.scrollHeight;
  }

  /** TX text lives in one span so that curse/RX lines can sit between runs. */
  private ensureTextNode(): HTMLElement {
    const last = this.out.lastElementChild;
    if (this.textNode && last === this.textNode) return this.textNode;
    this.textNode = el('span', 'tx');
    this.text = '';
    this.out.append(this.textNode);
    return this.textNode;
  }

  private flushQueue(): void {
    if (this.queue.length === 0) return;
    this.append(this.queue.join(''));
    this.queue.length = 0;
  }

  private startPump(): void {
    if (this.pumping) return;
    this.pumping = true;
    const tick = (): void => {
      if (this.queue.length === 0) {
        this.pumping = false;
        return;
      }
      // Type faster when a lot of text is waiting, so the console never lags far behind.
      const n = Math.max(1, Math.ceil(this.queue.length / 20));
      this.append(this.queue.splice(0, n).join(''));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
