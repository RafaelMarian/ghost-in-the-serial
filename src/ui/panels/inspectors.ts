// Registers, banks, internal RAM, SFRs, timers and ports panels.

import { SFR_NAMES, type CpuSnapshot } from '../../core/index';
import type { SnapshotDiff } from '../diff';
import { bin8, el, flash, hex2, hex4, panelBody, setCell } from '../dom';
import type { Panel } from '../panel';

const FLAG_NAMES = ['CY', 'AC', 'F0', 'RS1', 'RS0', 'OV', 'P'] as const;
const FLAG_KEYS = ['cy', 'ac', 'f0', 'rs1', 'rs0', 'ov', 'p'] as const;

export class RegistersPanel implements Panel {
  private readonly cells = new Map<string, HTMLElement>();
  private readonly flags = new Map<string, HTMLElement>();
  private cycles!: HTMLElement;

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Registers', 'The CPU\u2019s pocket notes: A is its main workspace, R0-R7 are quick scratch values.');
    const grid = el('div', 'reg-grid');
    for (const name of ['PC', 'A', 'B', 'SP', 'DPTR', 'PSW']) {
      grid.append(el('span', 'reg-label', name));
      const value = el('span', 'reg-value', '--');
      this.cells.set(name, value);
      grid.append(value);
    }
    body.append(grid);

    const flags = el('div', 'flags');
    flags.setAttribute('aria-label', 'PSW flags');
    for (const name of FLAG_NAMES) {
      const chip = el('span', 'flag', name);
      chip.title = `PSW flag ${name}`;
      this.flags.set(name, chip);
      flags.append(chip);
    }
    body.append(flags);

    const regs = el('div', 'rn-grid');
    for (let n = 0; n < 8; n++) {
      regs.append(el('span', 'reg-label', `R${n}`));
      const value = el('span', 'reg-value', '--');
      this.cells.set(`R${n}`, value);
      regs.append(value);
    }
    body.append(regs);

    this.cycles = el('div', 'cycles', 'cycles 0');
    body.append(this.cycles);
  }

  render(curr: CpuSnapshot, _prev: CpuSnapshot | null, diff: SnapshotDiff): void {
    const set = (name: string, text: string): void => {
      const node = this.cells.get(name);
      if (node) setCell(node, text, diff.regs.has(name));
    };
    set('PC', hex4(curr.pc));
    set('A', hex2(curr.a));
    set('B', hex2(curr.b));
    set('SP', hex2(curr.sp));
    set('DPTR', hex4(curr.dptr));
    set('PSW', hex2(curr.psw));
    const active = curr.banks[curr.bank] ?? [];
    for (let n = 0; n < 8; n++) set(`R${n}`, hex2(active[n] ?? 0));
    FLAG_NAMES.forEach((name, i) => {
      const chip = this.flags.get(name);
      const key = FLAG_KEYS[i]!;
      if (!chip) return;
      chip.classList.toggle('on', curr.flags[key]);
      chip.setAttribute('aria-pressed', String(curr.flags[key]));
      chip.classList.toggle('changed', diff.regs.has(name));
      if (diff.regs.has(name)) flash(chip);
    });
    this.cycles.textContent = `cycles ${curr.cycles}`;
  }
}

export class BanksPanel implements Panel {
  private readonly rows: HTMLElement[] = [];
  private readonly cells: HTMLElement[][] = [];

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Register banks', 'Four sets of R0-R7. The highlighted row is the one in use.');
    const table = el('div', 'banks');
    for (let b = 0; b < 4; b++) {
      const row = el('div', 'bank-row');
      row.append(el('span', 'reg-label', `BANK ${b}`));
      const cells: HTMLElement[] = [];
      for (let n = 0; n < 8; n++) {
        const c = el('span', 'cell', '00');
        cells.push(c);
        row.append(c);
      }
      this.rows.push(row);
      this.cells.push(cells);
      table.append(row);
    }
    body.append(table);
  }

  render(curr: CpuSnapshot, prev: CpuSnapshot | null): void {
    for (let b = 0; b < 4; b++) {
      this.rows[b]?.classList.toggle('active', b === curr.bank);
      for (let n = 0; n < 8; n++) {
        const value = curr.banks[b]?.[n] ?? 0;
        const before = prev?.banks[b]?.[n];
        const cell = this.cells[b]?.[n];
        if (cell) setCell(cell, hex2(value), before !== undefined && before !== value);
      }
    }
  }
}

export class RamPanel implements Panel {
  private readonly cells: HTMLElement[] = [];
  private readonly ascii: HTMLElement[] = [];

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Memory (RAM)', 'The chip\u2019s 128 bytes of working memory. Changed bytes flash red.');
    const grid = el('div', 'ram-grid');
    const head = el('div', 'ram-row ram-head');
    head.append(el('span', 'addr', '    '));
    for (let c = 0; c < 16; c++) head.append(el('span', 'cell', hex2(c)));
    grid.append(head);
    for (let r = 0; r < 8; r++) {
      const row = el('div', 'ram-row');
      row.append(el('span', 'addr', hex2(r * 16) + ':'));
      for (let c = 0; c < 16; c++) {
        const addr = r * 16 + c;
        const cell = el('span', 'cell', '00');
        cell.title = `${hex2(addr)}h` + (addr < 0x20 ? ' (register banks)' : addr < 0x30 ? ' (bit-addressable)' : '');
        if (addr >= 0x20 && addr <= 0x2f) cell.classList.add('bitarea');
        this.cells.push(cell);
        row.append(cell);
      }
      const ascii = el('span', 'ascii', '................');
      this.ascii.push(ascii);
      row.append(ascii);
      grid.append(row);
    }
    body.append(grid);
    body.append(el('p', 'legend', 'dim = register banks 00-1F, underlined = bit area 20-2F, ▒ = stack'));
  }

  render(curr: CpuSnapshot, _prev: CpuSnapshot | null, diff: SnapshotDiff): void {
    for (let i = 0; i < 128; i++) {
      const cell = this.cells[i];
      if (!cell) continue;
      setCell(cell, hex2(curr.iram[i] ?? 0), diff.iram.has(i));
      cell.classList.toggle('stack', i >= 0x08 && i <= curr.sp);
    }
    for (let r = 0; r < 8; r++) {
      let text = '';
      for (let c = 0; c < 16; c++) {
        const v = curr.iram[r * 16 + c] ?? 0;
        text += v >= 0x20 && v < 0x7f ? String.fromCharCode(v) : '.';
      }
      const node = this.ascii[r];
      if (node && node.textContent !== text) node.textContent = text;
    }
  }
}

export class SfrPanel implements Panel {
  private readonly rows = new Map<number, { hex: HTMLElement; bin: HTMLElement }>();

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Control registers (SFR)', 'Switches and dials that control the chip\u2019s ports, timers and serial line.');
    const table = el('div', 'sfr-table');
    const addrs = Object.keys(SFR_NAMES).map(Number).sort((a, b) => a - b);
    for (const addr of addrs) {
      const row = el('div', 'sfr-row');
      row.append(el('span', 'reg-label', SFR_NAMES[addr] ?? '?'));
      row.append(el('span', 'addr', hex2(addr) + 'h'));
      const hex = el('span', 'cell', '00');
      const bin = el('span', 'cell bin', '00000000');
      row.append(hex, bin);
      this.rows.set(addr, { hex, bin });
      table.append(row);
    }
    body.append(table);
  }

  render(curr: CpuSnapshot, _prev: CpuSnapshot | null, diff: SnapshotDiff): void {
    for (const [addr, cells] of this.rows) {
      const v = curr.sfr[addr - 0x80] ?? 0;
      const changed = diff.sfr.has(addr);
      setCell(cells.hex, hex2(v), changed);
      setCell(cells.bin, bin8(v), changed);
    }
  }
}

export class TimersPanel implements Panel {
  private readonly fields: Record<string, HTMLElement>[] = [];

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Timers', 'Two built-in stopwatches. TR = running, TF = time is up.');
    for (let t = 0; t < 2; t++) {
      const row = el('div', 'timer-row');
      row.append(el('span', 'reg-label', `TIMER ${t}`));
      const f: Record<string, HTMLElement> = {};
      for (const key of ['mode', 'THTL', 'TR', 'TF']) {
        const label = el('span', 'mini-label', key === 'THTL' ? 'TH:TL' : key);
        const value = el('span', 'cell', '-');
        f[key] = value;
        row.append(label, value);
      }
      this.fields.push(f);
      body.append(row);
    }
  }

  render(curr: CpuSnapshot, prev: CpuSnapshot | null): void {
    [curr.timers.t0, curr.timers.t1].forEach((t, i) => {
      const before = prev ? (i === 0 ? prev.timers.t0 : prev.timers.t1) : null;
      const f = this.fields[i];
      if (!f) return;
      setCell(f['mode']!, String(t.mode), before !== null && before.mode !== t.mode);
      setCell(f['THTL']!, `${hex2(t.th)}:${hex2(t.tl)}`, before !== null && (before.th !== t.th || before.tl !== t.tl));
      setCell(f['TR']!, t.running ? '1' : '0', before !== null && before.running !== t.running);
      setCell(f['TF']!, t.overflowFlag ? '1' : '0', before !== null && before.overflowFlag !== t.overflowFlag);
    });
  }
}

const P3_NAMES = ['RXD', 'TXD', 'INT0', 'INT1', 'T0', 'T1', 'WR', 'RD'];

export class PortsPanel implements Panel {
  /** External pin levels driven by the user (all high by default). */
  readonly pins: [number, number, number, number] = [0xff, 0xff, 0xff, 0xff];
  private readonly leds: HTMLElement[][] = [[], [], [], []];
  private readonly values: HTMLElement[] = [];

  constructor(private readonly onPinsChanged: (port: 0 | 1 | 2 | 3, value: number) => void) {}

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Ports (pins)', 'The chip\u2019s 32 pins in four groups of eight. A lit LED is a high signal.');
    for (let p = 0; p < 4; p++) {
      const row = el('div', 'port-row');
      row.append(el('span', 'reg-label', `P${p}`));
      const leds = el('span', 'leds');
      for (let bit = 7; bit >= 0; bit--) {
        let led: HTMLElement;
        if (p === 3) {
          const button = el('button', 'led');
          button.type = 'button';
          button.title = `P3.${bit} (${P3_NAMES[bit]}): click to toggle the external pin`;
          button.setAttribute('aria-label', `P3.${bit} ${P3_NAMES[bit]} pin`);
          button.addEventListener('click', () => {
            this.pins[3] ^= 1 << bit;
            this.onPinsChanged(3, this.pins[3]);
          });
          led = button;
        } else {
          led = el('span', 'led');
          led.title = `P${p}.${bit}`;
        }
        this.leds[p]!.unshift(led); // index = bit number
        leds.append(led);
      }
      row.append(leds);
      const value = el('span', 'cell', 'FF');
      this.values.push(value);
      row.append(value);
      body.append(row);
    }
    body.append(el('p', 'legend', 'lit = pin high (latch AND external pin). Click P3 LEDs to drive the pins.'));
  }

  resetPins(): void {
    this.pins.fill(0xff);
  }

  render(curr: CpuSnapshot, _prev: CpuSnapshot | null, diff: SnapshotDiff): void {
    for (let p = 0; p < 4; p++) {
      const addr = 0x80 + p * 0x10;
      const level = (curr.sfr[addr - 0x80] ?? 0xff) & this.pins[p]!;
      const changedMask = diff.bits.get(addr) ?? 0;
      for (let bit = 0; bit < 8; bit++) {
        const led = this.leds[p]![bit]!;
        const on = ((level >> bit) & 1) === 1;
        led.classList.toggle('on', on);
        if (led instanceof HTMLButtonElement) led.setAttribute('aria-pressed', String(on));
        if ((changedMask >> bit) & 1) flash(led);
      }
      const text = hex2(level);
      const node = this.values[p];
      if (node && node.textContent !== text) node.textContent = text;
    }
  }
}
