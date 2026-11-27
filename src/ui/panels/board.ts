// The haunted breadboard: candles (P1), a 7-segment digit (P2), a 16x2 LCD (P0 + P3.6/P3.7),
// two push buttons (P3.2 / P3.3) and a buzzer (P3.5). Device logic lives in src/devices.

import type { Cpu, CpuSnapshot } from '../../core/index';
import { attachBoard, sevenSegment, type Board, type LcdView } from '../../devices/index';
import { el, panelBody } from '../dom';
import type { Panel } from '../panel';
import type { PortsPanel } from './inspectors';

const BTN_A = 0x04; // P3.2
const BTN_B = 0x08; // P3.3

/** Seven-segment layout in a 60x100 box: [segment, x, y, w, h]. */
const SEGMENTS: [string, number, number, number, number][] = [
  ['a', 12, 4, 34, 8],
  ['b', 46, 12, 8, 34],
  ['c', 46, 54, 8, 34],
  ['d', 12, 88, 34, 8],
  ['e', 4, 54, 8, 34],
  ['f', 4, 12, 8, 34],
  ['g', 12, 46, 34, 8],
];

const SVG_NS = 'http://www.w3.org/2000/svg';

export class BoardPanel implements Panel {
  private board: Board | null = null;
  private candles: HTMLElement[] = [];
  private segs = new Map<string, SVGElement>();
  private digitLabel!: HTMLElement;
  private lcdCells: HTMLElement[][] = [];
  private lcdScreen!: HTMLElement;
  private lcdKey = '';
  private lcdWarn!: HTMLElement;
  private buzzerIcon!: HTMLElement;
  private buzzerText!: HTMLElement;
  private soundBox!: HTMLInputElement;
  private audio: { ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null = null;

  constructor(
    private readonly ports: PortsPanel,
    private readonly applyPins: (port: 0 | 1 | 2 | 3, value: number) => void,
    private readonly getCrystalHz: () => number,
    private readonly isRunning: () => boolean,
  ) {}

  /** Wire the board to a (new) CPU. */
  attach(cpu: Cpu): void {
    this.board?.detach();
    this.board = attachBoard(cpu);
    this.lcdKey = '';
  }

  mount(root: HTMLElement): void {
    const body = panelBody(
      root,
      'Haunted breadboard',
      'Real parts wired to the pins. Candles on P1, a digit on P2, an LCD on P0, buttons on P3.2/P3.3, a buzzer on P3.5.',
    );

    // --- row 1: candles + 7-segment ----------------------------------------
    const row1 = el('div', 'board-row');
    const candleBox = el('div', 'candles');
    candleBox.setAttribute('aria-label', 'Candles on P1 (lit when the pin is high)');
    for (let bit = 7; bit >= 0; bit--) {
      const c = el('div', 'candle');
      c.title = `P1.${bit}`;
      c.append(el('span', 'flame'), el('span', 'wax'), el('span', 'candle-label', String(bit)));
      this.candles[bit] = c;
      candleBox.append(c);
    }
    const segBox = el('div', 'sevenseg');
    segBox.setAttribute('aria-label', 'Seven-segment display on P2');
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 70 100');
    svg.setAttribute('class', 'seg-svg');
    for (const [name, x, y, w, h] of SEGMENTS) {
      const r = document.createElementNS(SVG_NS, 'rect');
      r.setAttribute('x', String(x));
      r.setAttribute('y', String(y));
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
      r.setAttribute('rx', '3');
      r.setAttribute('class', 'seg');
      svg.append(r);
      this.segs.set(name, r);
    }
    const dp = document.createElementNS(SVG_NS, 'circle');
    dp.setAttribute('cx', '63');
    dp.setAttribute('cy', '92');
    dp.setAttribute('r', '4');
    dp.setAttribute('class', 'seg');
    svg.append(dp);
    this.segs.set('dp', dp);
    this.digitLabel = el('span', 'legend', 'P2 = FFh');
    segBox.append(svg, this.digitLabel);
    row1.append(candleBox, segBox);

    // --- row 2: LCD ----------------------------------------------------------
    const lcd = el('div', 'lcd');
    lcd.setAttribute('aria-label', '16 by 2 character LCD');
    this.lcdScreen = el('div', 'lcd-screen');
    this.lcdScreen.setAttribute('role', 'img');
    for (let r = 0; r < 2; r++) {
      const row = el('div', 'lcd-row');
      const cells: HTMLElement[] = [];
      for (let c = 0; c < 16; c++) {
        const cell = el('span', 'lcd-cell', ' ');
        cells.push(cell);
        row.append(cell);
      }
      this.lcdCells.push(cells);
      this.lcdScreen.append(row);
    }
    this.lcdWarn = el('span', 'legend lcd-warn');
    lcd.append(this.lcdScreen, el('span', 'legend', 'data P0 · RS P3.6 · E P3.7'), this.lcdWarn);

    // --- row 3: buttons + buzzer --------------------------------------------
    const row3 = el('div', 'board-row');
    row3.append(this.makeButton('A', BTN_A, 'P3.2'), this.makeButton('B', BTN_B, 'P3.3'));
    const buzz = el('div', 'buzzer');
    this.buzzerIcon = el('span', 'buzzer-icon', '\u25C9');
    this.buzzerIcon.setAttribute('aria-hidden', 'true');
    this.buzzerText = el('span', 'legend', 'buzzer P3.5: silent');
    const soundLabel = el('label', 'check');
    this.soundBox = el('input');
    this.soundBox.type = 'checkbox';
    this.soundBox.setAttribute('aria-label', 'Play the buzzer through the speakers');
    soundLabel.append(this.soundBox, document.createTextNode(' sound'));
    this.soundBox.addEventListener('change', () => {
      if (this.soundBox.checked) this.ensureAudio();
      else this.silence();
    });
    buzz.append(this.buzzerIcon, this.buzzerText, soundLabel);
    row3.append(buzz);

    body.append(row1, lcd, row3);
  }

  private makeButton(label: string, mask: number, pin: string): HTMLElement {
    const button = el('button', 'board-button', label);
    button.type = 'button';
    button.title = `Button ${label} on ${pin}: hold to press (the pin reads 0 while pressed)`;
    button.setAttribute('aria-label', `Button ${label} (${pin}), hold to press`);
    const press = (down: boolean): void => {
      const pins = this.ports.pins[3] ?? 0xff;
      this.ports.pins[3] = down ? pins & ~mask & 0xff : pins | mask;
      button.classList.toggle('pressed', down);
      button.setAttribute('aria-pressed', String(down));
      this.applyPins(3, this.ports.pins[3]);
    };
    button.addEventListener('pointerdown', (e) => {
      button.setPointerCapture(e.pointerId);
      press(true);
    });
    button.addEventListener('pointerup', () => press(false));
    button.addEventListener('pointercancel', () => press(false));
    button.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
        e.preventDefault();
        press(true);
      }
    });
    button.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') press(false);
    });
    const wrap = el('div', 'board-button-wrap');
    wrap.append(button, el('span', 'legend', pin));
    return wrap;
  }

  render(curr: CpuSnapshot): void {
    const p1 = (curr.sfr[0x10] ?? 0xff) & (this.ports.pins[1] ?? 0xff);
    for (let bit = 0; bit < 8; bit++) this.candles[bit]?.classList.toggle('lit', ((p1 >> bit) & 1) === 1);

    const p2 = (curr.sfr[0x20] ?? 0xff) & (this.ports.pins[2] ?? 0xff);
    const seg = sevenSegment(p2);
    for (const [name, node] of this.segs) {
      node.classList.toggle('on', seg.segments[name as keyof typeof seg.segments]);
    }
    const shown = seg.glyph === '?' ? 'no digit' : seg.glyph === ' ' ? 'blank' : `"${seg.glyph}"`;
    this.digitLabel.textContent = `P2 = ${p2.toString(16).toUpperCase().padStart(2, '0')}h · ${shown}`;

    if (this.board) {
      this.renderLcd(this.board.lcd.view());
      const b = this.board.buzzer.state(curr.cycles, this.getCrystalHz());
      this.buzzerIcon.classList.toggle('on', b.on);
      this.buzzerText.textContent = b.on ? `buzzer P3.5: ${Math.round(b.hz)} Hz` : 'buzzer P3.5: silent';
      this.updateAudio(b.on && this.isRunning() ? b.hz : 0);
    }
  }

  private renderLcd(view: LcdView): void {
    const key = JSON.stringify([view.codes, view.cgram, view.displayOn, view.cursor, view.warnings]);
    if (key === this.lcdKey) return;
    this.lcdKey = key;
    this.lcdWarn.textContent = view.warnings.length > 0 ? `\u26A0 LCD: ${view.warnings.join('; ')}` : '';
    this.lcdScreen.classList.toggle('off', !view.displayOn);
    const labels: string[] = [];
    for (let r = 0; r < 2; r++) {
      let text = '';
      for (let c = 0; c < 16; c++) {
        const cell = this.lcdCells[r]![c]!;
        const code = view.codes[r]?.[c] ?? 0x20;
        cell.classList.toggle(
          'cursor',
          view.displayOn && view.cursor.visible && view.cursor.row === r && view.cursor.col === c,
        );
        if (code < 8) {
          cell.replaceChildren(this.glyph(view.cgram[code] ?? []));
          cell.classList.add('custom');
          text += '\u25A0';
        } else {
          const ch = code >= 0x20 && code < 0x7f ? String.fromCharCode(code) : '\u2592';
          cell.classList.remove('custom');
          cell.textContent = ch;
          text += ch;
        }
      }
      labels.push(text.trimEnd());
    }
    this.lcdScreen.setAttribute('aria-label', view.displayOn ? `LCD shows: ${labels.join(' / ')}` : 'LCD is off');
  }

  /** A 5x8 custom character from CGRAM drawn as dots. */
  private glyph(rows: number[]): HTMLElement {
    const g = el('span', 'lcd-glyph');
    for (let y = 0; y < 8; y++) {
      for (let x = 4; x >= 0; x--) {
        const dot = el('i');
        if ((((rows[y] ?? 0) >> x) & 1) === 1) dot.className = 'on';
        g.append(dot);
      }
    }
    return g;
  }

  // --- sound ---------------------------------------------------------------

  private ensureAudio(): void {
    if (this.audio) {
      void this.audio.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
      this.soundBox.checked = false;
      this.soundBox.disabled = true;
      return;
    }
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    this.audio = { ctx, osc, gain };
  }

  private updateAudio(hz: number): void {
    if (!this.audio || !this.soundBox.checked) return;
    const { ctx, osc, gain } = this.audio;
    const audible = hz >= 40 && hz <= 8000;
    if (audible) osc.frequency.setTargetAtTime(hz, ctx.currentTime, 0.01);
    gain.gain.setTargetAtTime(audible ? 0.04 : 0, ctx.currentTime, 0.02);
  }

  private silence(): void {
    if (!this.audio) return;
    this.audio.gain.gain.setTargetAtTime(0, this.audio.ctx.currentTime, 0.02);
  }
}
