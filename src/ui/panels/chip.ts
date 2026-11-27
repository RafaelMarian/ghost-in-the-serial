// The chip: a CSS-3D x-ray of the 8051 (DIP-40). Pins show the real port levels, blocks glow
// when the running code uses them, and amber outlines show what the next instruction needs.
// No WebGL and no extra dependencies: plain DOM + CSS transforms.

import type { CpuSnapshot } from '../../core/index';
import { activeBlocks, BLOCKS, blocksForInstruction, buildPins, describeBlocks, type BlockId } from '../chipmap';
import type { SnapshotDiff } from '../diff';
import { el, flash, panelBody } from '../dom';
import type { Panel } from '../panel';
import type { PortsPanel } from './inspectors';

const PITCH = 15;
const FIRST_PIN_Y = 22;
const DEFAULT_RX = 28;
const DEFAULT_RZ = -12;
const STAGE_W = 340;
const STAGE_H = 390;
/** The chip may grow this much beyond its natural size (it is drawn at 1x). */
const MAX_SCALE = 3;

interface PinView {
  wrap: HTMLElement;
  port?: 0 | 1 | 2 | 3;
  bit?: number;
  name: string;
}

export class ChipPanel implements Panel {
  private stage!: HTMLElement;
  private scaleEl!: HTMLElement;
  private rig!: HTMLElement;
  private caption!: HTMLElement;
  private flatButton!: HTMLButtonElement;
  private readonly blocks = new Map<BlockId, HTMLElement>();
  private readonly pinViews: PinView[] = [];
  private rx = DEFAULT_RX;
  private rz = DEFAULT_RZ;
  private flat = false;
  private root!: HTMLElement;
  private enlargeButton!: HTMLButtonElement;
  private fit: () => void = () => {};

  constructor(
    private readonly ports: PortsPanel,
    private readonly onPinsChanged: (port: 0 | 1 | 2 | 3, value: number) => void,
  ) {}

  mount(root: HTMLElement): void {
    this.root = root;
    const body = panelBody(
      root,
      'The chip',
      'An x-ray of the 8051. Drag to turn it. Lit pins are high; green blocks are busy; amber blocks are needed next.',
    );

    const bar = el('div', 'chip-bar');
    this.flatButton = el('button', undefined, 'Flat view');
    const xray = el('button', undefined, 'X-ray');
    const reset = el('button', undefined, 'Reset view');
    this.enlargeButton = el('button', 'enlarge', '\u2922 Enlarge');
    for (const b of [this.flatButton, xray, reset, this.enlargeButton]) b.type = 'button';
    this.flatButton.setAttribute('aria-label', 'Switch between 3D and flat view');
    xray.setAttribute('aria-label', 'Toggle the see-through x-ray look');
    reset.setAttribute('aria-label', 'Reset the chip view');
    this.enlargeButton.setAttribute('aria-label', 'Show the chip in a large view');
    this.enlargeButton.setAttribute('aria-pressed', 'false');
    bar.append(this.flatButton, xray, reset, this.enlargeButton);

    this.stage = el('div', 'chip-stage');
    this.stage.tabIndex = 0;
    this.stage.setAttribute('role', 'group');
    this.stage.setAttribute(
      'aria-label',
      '3D x-ray picture of the 8051 chip. Drag or use the arrow keys to rotate it. Click the P3 pins to drive them.',
    );
    this.scaleEl = el('div', 'chip-scale');
    const sway = el('div', 'chip-sway');
    this.rig = el('div', 'chip-rig');
    sway.append(this.rig);
    this.scaleEl.append(sway);
    this.stage.append(this.scaleEl);
    this.buildChip();

    this.caption = el('p', 'chip-caption', 'Press Run or Step and watch the chip work.');
    this.caption.setAttribute('aria-live', 'off');
    body.append(bar, this.stage, this.caption);

    this.applyView();
    this.bindInteraction(xray, reset);
    this.bindResize();
  }

  // --- building the picture ------------------------------------------------

  private buildChip(): void {
    const chip = el('div', 'chip3d');
    chip.append(el('div', 'chip-layer l1'), el('div', 'chip-layer l2'), el('div', 'chip-layer l3'));

    const body = el('div', 'chip-body');
    body.append(el('div', 'chip-notch'));
    const die = el('div', 'chip-die');
    for (const b of BLOCKS) {
      const block = el('div', `block block-${b.id}`);
      block.title = b.title;
      block.append(el('span', 'block-label', b.id === 'ctrl' ? 'CONTROL \u00b7 8051' : b.label));
      this.blocks.set(b.id, block);
      die.append(block);
    }
    body.append(die, el('div', 'chip-scan'));
    chip.append(body);

    for (const pin of buildPins()) {
      const left = pin.n <= 20;
      const index = left ? pin.n - 1 : 40 - pin.n;
      const wrap = el('div', `pin ${left ? 'pin-left' : 'pin-right'} pin-${pin.kind}`);
      wrap.style.top = `${FIRST_PIN_Y + index * PITCH}px`;
      wrap.title = `Pin ${pin.n}: ${pin.title}`;
      wrap.append(el('span', 'pin-metal'), el('span', 'pin-label', pin.name));
      if (pin.kind === 'power') wrap.classList.add('hi');

      const view: PinView = { wrap, name: pin.name };
      if (pin.port !== undefined && pin.bit !== undefined) {
        view.port = pin.port;
        view.bit = pin.bit;
      }
      if (pin.port === 3 && pin.bit !== undefined) {
        const bit = pin.bit;
        wrap.classList.add('clickable');
        wrap.tabIndex = 0;
        wrap.setAttribute('role', 'button');
        wrap.setAttribute('aria-label', `P3.${bit} ${pin.name}: toggle the external pin level`);
        const toggle = (): void => {
          this.ports.pins[3] ^= 1 << bit;
          this.onPinsChanged(3, this.ports.pins[3]);
        };
        wrap.addEventListener('click', toggle);
        wrap.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            toggle();
          }
        });
      }
      this.pinViews.push(view);
      chip.append(wrap);
    }
    this.rig.append(chip);
  }

  // --- interaction -----------------------------------------------------------

  private applyView(): void {
    this.rig.style.transform = `rotateX(${this.rx}deg) rotateZ(${this.rz}deg)`;
    this.flatButton.textContent = this.flat ? '3D view' : 'Flat view';
  }

  /** Big view: the panel floats over the page. The chip keeps updating while the program runs. */
  private setEnlarged(on: boolean): void {
    this.root.classList.toggle('enlarged', on);
    this.enlargeButton.textContent = on ? '\u2715 Close' : '\u2922 Enlarge';
    this.enlargeButton.setAttribute('aria-pressed', String(on));
    this.enlargeButton.setAttribute('aria-label', on ? 'Close the large chip view (Esc)' : 'Show the chip in a large view');
    this.fit();
    if (on) this.stage.focus();
  }

  private bindInteraction(xray: HTMLButtonElement, reset: HTMLButtonElement): void {
    let drag: { x: number; y: number; rx: number; rz: number } | null = null;

    this.stage.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.clickable')) return; // let pin clicks through
      drag = { x: e.clientX, y: e.clientY, rx: this.rx, rz: this.rz };
      this.stage.setPointerCapture(e.pointerId);
      this.stage.classList.add('dragging');
    });
    this.stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.leaveFlat();
      this.rz = drag.rz + (e.clientX - drag.x) * 0.4;
      this.rx = Math.min(80, Math.max(0, drag.rx - (e.clientY - drag.y) * 0.4));
      this.applyView();
    });
    const stop = (): void => {
      drag = null;
      this.stage.classList.remove('dragging');
    };
    this.stage.addEventListener('pointerup', stop);
    this.stage.addEventListener('pointercancel', stop);
    this.stage.addEventListener('dblclick', () => this.resetView());
    this.stage.addEventListener('keydown', (e) => {
      const step = 6;
      if (e.key === 'ArrowLeft') this.rz -= step;
      else if (e.key === 'ArrowRight') this.rz += step;
      else if (e.key === 'ArrowUp') this.rx = Math.min(80, this.rx + step);
      else if (e.key === 'ArrowDown') this.rx = Math.max(0, this.rx - step);
      else return;
      e.preventDefault();
      this.leaveFlat();
      this.applyView();
    });

    this.flatButton.addEventListener('click', () => {
      this.flat = !this.flat;
      if (this.flat) {
        this.rx = 0;
        this.rz = 0;
      } else {
        this.rx = DEFAULT_RX;
        this.rz = DEFAULT_RZ;
      }
      this.applyView();
      this.fit();
    });
    xray.addEventListener('click', () => this.stage.classList.toggle('xray'));
    reset.addEventListener('click', () => this.resetView());
    this.enlargeButton.addEventListener('click', () => this.setEnlarged(!this.root.classList.contains('enlarged')));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.root.classList.contains('enlarged')) this.setEnlarged(false);
    });
  }

  private resetView(): void {
    this.flat = false;
    this.rx = DEFAULT_RX;
    this.rz = DEFAULT_RZ;
    this.applyView();
    this.fit();
  }

  /** Turning the chip by hand ends the flat view; re-fit once so the tilted chip is not clipped. */
  private leaveFlat(): void {
    if (!this.flat) return;
    this.flat = false;
    this.fit();
  }

  /**
   * Scale the fixed-size chip to fill the panel. The fit uses the resting orientation (3D or flat),
   * not the live drag angle, so the chip does not zoom in and out while you turn it.
   */
  private bindResize(): void {
    this.fit = (): void => {
      const w = this.stage.clientWidth;
      const h = this.stage.clientHeight;
      if (w === 0 || h === 0) return;
      const rz = ((this.flat ? 0 : DEFAULT_RZ) * Math.PI) / 180;
      const rx = ((this.flat ? 0 : DEFAULT_RX) * Math.PI) / 180;
      const cos = Math.abs(Math.cos(rz));
      const sin = Math.abs(Math.sin(rz));
      const boxW = STAGE_W * cos + STAGE_H * sin;
      const boxH = (STAGE_W * sin + STAGE_H * cos) * Math.cos(rx) + 30; // + room for perspective
      const scale = Math.min(w / boxW, h / boxH, MAX_SCALE) * 0.96;
      this.scaleEl.style.transform = `scale(${scale.toFixed(3)})`;
    };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.fit()).observe(this.stage);
    this.fit();
  }

  // --- rendering -------------------------------------------------------------

  render(curr: CpuSnapshot, prev: CpuSnapshot | null, diff: SnapshotDiff): void {
    const running = prev !== null && curr.cycles > prev.cycles;
    const txBusy = curr.uart.txBusyCycles > 0;
    const rxFull = (curr.uart.scon & 0x01) !== 0;

    for (const view of this.pinViews) {
      if (view.port !== undefined && view.bit !== undefined) {
        const addr = 0x80 + view.port * 0x10;
        const level = (curr.sfr[addr - 0x80] ?? 0xff) & (this.ports.pins[view.port] ?? 0xff);
        const high = ((level >> view.bit) & 1) === 1;
        view.wrap.classList.toggle('hi', high);
        if ((((diff.bits.get(addr) ?? 0) >> view.bit) & 1) === 1) flash(view.wrap);
        if (view.port === 3 && view.bit === 1) view.wrap.classList.toggle('tx', txBusy);
        if (view.port === 3 && view.bit === 0) view.wrap.classList.toggle('rx', rxFull);
      } else if (view.name.startsWith('XTAL')) {
        view.wrap.classList.toggle('clk', running);
      }
    }

    const active = activeBlocks(curr, prev, diff);
    const needed = curr.next ? blocksForInstruction(curr.next.text) : new Set<BlockId>();
    for (const [id, node] of this.blocks) {
      node.classList.toggle('active', active.has(id));
      node.classList.toggle('next', needed.has(id));
    }

    const busy = [...active].filter((b) => b !== 'ctrl' && b !== 'rom');
    const soon = [...needed].filter((b) => b !== 'ctrl' && b !== 'rom');
    const busyText = busy.length > 0 ? describeBlocks(busy) : active.size > 0 ? 'fetching and decoding' : 'resting';
    this.caption.textContent = `Busy now: ${busyText}. Needed next: ${soon.length > 0 ? describeBlocks(soon) : 'just fetching'}.`;
  }
}
