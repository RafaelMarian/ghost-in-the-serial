// Code panel: disassembly window around the PC with a breakpoint gutter, plus the assembly and C
// source views (the running assembly line is highlighted).

import type { Cpu, CpuSnapshot, DisasmLine } from '../../core/index';
import { el, hex2, hex4, panelBody } from '../dom';
import type { Panel } from '../panel';

const LINES_BEFORE = 6;
const LINES_AFTER = 14;
const MAX_SCAN = 4096;

export interface ProgramSources {
  asm: string | null;
  c: string | null;
  /** Assembly line numbers (1-based) that produced code, with their address. */
  listing: { line: number; addr: number }[];
}

type Tab = 'dis' | 'asm' | 'c' | 'both';

export class CodePanel implements Panel {
  private list!: HTMLElement;
  private asmView!: HTMLElement;
  private cView!: HTMLElement;
  private bothView!: HTMLElement;
  private bothAsm!: HTMLElement;
  private bothC!: HTMLElement;
  private note!: HTMLElement;
  private readonly tabButtons = new Map<Tab, HTMLButtonElement>();
  private listStart = 0;
  private selected: number | null = null;
  private last: CpuSnapshot | null = null;
  private sources: ProgramSources = { asm: null, c: null, listing: [] };
  private lineByAddr = new Map<number, number>();
  private highlighted: number | null = null;

  constructor(
    private readonly getCpu: () => Cpu,
    private readonly breakpoints: Set<number>,
    private readonly onBreakpointsChanged: () => void,
  ) {}

  mount(root: HTMLElement): void {
    const body = panelBody(root, 'Code', 'The program the chip is running. Click a dot to pause there.');
    const bar = el('div', 'tabs');
    const tabs: [Tab, string, string][] = [
      ['dis', 'Machine', 'Disassembly: the instructions as the chip sees them'],
      ['asm', 'Assembly', 'The assembly source'],
      ['c', 'C', 'The same program written in C (for reading)'],
      ['both', 'Assembly + C', 'Assembly and C side by side'],
    ];
    for (const [id, label, title] of tabs) {
      const button = el('button', 'tab', label);
      button.type = 'button';
      button.title = title;
      button.setAttribute('aria-label', title);
      button.addEventListener('click', () => this.showTab(id));
      this.tabButtons.set(id, button);
      bar.append(button);
    }

    this.list = el('div', 'code-list');
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', 'Disassembly (click the gutter to toggle a breakpoint)');
    this.asmView = el('pre', 'source');
    this.cView = el('pre', 'source');
    this.bothAsm = el('pre', 'source');
    this.bothC = el('pre', 'source');
    this.bothView = el('div', 'source-both');
    this.bothView.append(this.bothAsm, this.bothC);
    this.note = el('p', 'legend', '');
    body.append(bar, this.list, this.asmView, this.cView, this.bothView, this.note);

    this.list.addEventListener('click', (event) => {
      const row = (event.target as HTMLElement).closest<HTMLElement>('[data-addr]');
      if (!row) return;
      const addr = Number(row.dataset['addr']);
      this.selected = addr;
      if ((event.target as HTMLElement).closest('.gutter')) this.toggleBreakpoint(addr);
      else this.redraw();
    });
    this.showTab('dis');
  }

  private showTab(tab: Tab): void {
    this.list.hidden = tab !== 'dis';
    this.asmView.hidden = tab !== 'asm';
    this.cView.hidden = tab !== 'c';
    this.bothView.hidden = tab !== 'both';
    for (const [id, button] of this.tabButtons) button.classList.toggle('active', id === tab);
    this.note.textContent =
      tab === 'c' || tab === 'both'
        ? 'The C version is for reading: the emulator runs the assembly. Compile C with SDCC to get a HEX file you can load.'
        : '';
    this.highlighted = null;
    this.highlightSource();
    this.redraw();
  }

  /** New program: where the listing starts, plus the sources to display. */
  setProgram(start: number, sources: ProgramSources): void {
    this.listStart = start;
    this.selected = null;
    this.sources = sources;
    this.lineByAddr = new Map(sources.listing.map((l) => [l.addr, l.line]));
    const none = 'No source: this program was loaded from a bare HEX file.';
    const noC = 'No C version for this program.';
    this.fill(this.asmView, sources.asm ?? none);
    this.fill(this.bothAsm, sources.asm ?? none);
    this.fill(this.cView, sources.c ?? noC);
    this.fill(this.bothC, sources.c ?? noC);
    for (const id of ['asm', 'c', 'both'] as const) {
      this.tabButtons.get(id)!.disabled = id === 'asm' ? !sources.asm : id === 'c' ? !sources.c : !sources.asm && !sources.c;
    }
    this.highlighted = null;
    this.highlightSource();
  }

  /** Render source text with one element per line so a line can be highlighted. */
  private fill(target: HTMLElement, text: string): void {
    const frag = document.createDocumentFragment();
    text.replace(/\r\n/g, '\n').split('\n').forEach((line, i) => {
      const row = el('span', 'src-line');
      row.dataset['line'] = String(i + 1);
      row.append(el('span', 'src-no', String(i + 1).padStart(3, ' ')), document.createTextNode(' ' + line + '\n'));
      frag.append(row);
    });
    target.replaceChildren(frag);
  }

  private highlightSource(): void {
    const pc = this.last?.pc;
    const line = pc === undefined ? undefined : this.lineByAddr.get(pc);
    if (line === this.highlighted) return;
    this.highlighted = line ?? null;
    for (const view of [this.asmView, this.bothAsm]) {
      view.querySelector('.src-line.current')?.classList.remove('current');
      if (line === undefined) continue;
      const row = view.querySelector<HTMLElement>(`.src-line[data-line="${line}"]`);
      if (!row) continue;
      row.classList.add('current');
      if (!view.hidden) row.scrollIntoView({ block: 'nearest' });
    }
  }

  toggleBreakpoint(addr: number): void {
    if (this.breakpoints.has(addr)) this.breakpoints.delete(addr);
    else this.breakpoints.add(addr);
    this.onBreakpointsChanged();
    this.redraw();
  }

  /** Address F9 acts on: the clicked line, else the current PC. */
  get targetAddress(): number {
    return this.selected ?? this.last?.pc ?? 0;
  }

  render(curr: CpuSnapshot): void {
    this.last = curr;
    this.redraw();
    this.highlightSource();
  }

  private redraw(): void {
    const snap = this.last;
    if (!snap || this.list.hidden) return;
    const cpu = this.getCpu();
    const lines = this.window(cpu, snap.pc);
    const frag = document.createDocumentFragment();
    for (const line of lines) {
      const row = el('div', 'code-row');
      row.dataset['addr'] = String(line.addr);
      row.setAttribute('role', 'option');
      if (line.addr === snap.pc) {
        row.classList.add('current');
        row.setAttribute('aria-selected', 'true');
      }
      if (line.addr === this.selected) row.classList.add('selected');
      const gutter = el('span', 'gutter', this.breakpoints.has(line.addr) ? '●' : '·');
      gutter.title = 'Toggle breakpoint';
      gutter.setAttribute('aria-label', `Breakpoint at ${hex4(line.addr)}h`);
      if (this.breakpoints.has(line.addr)) row.classList.add('breakpoint');
      row.append(
        gutter,
        el('span', 'addr', hex4(line.addr)),
        el('span', 'bytes', line.bytes.map(hex2).join(' ')),
        el('span', 'asm', line.text),
      );
      frag.append(row);
    }
    this.list.replaceChildren(frag);
  }

  /** Lines around the PC. Scans forward from the program start so instruction boundaries line up. */
  private window(cpu: Cpu, pc: number): DisasmLine[] {
    const before: DisasmLine[] = [];
    let addr = this.listStart;
    let aligned = false;
    if (addr <= pc) {
      for (let i = 0; i < MAX_SCAN && addr <= pc; i++) {
        if (addr === pc) {
          aligned = true;
          break;
        }
        const line = cpu.disassemble(addr);
        before.push(line);
        addr += line.length;
      }
    }
    const lines = aligned ? before.slice(-LINES_BEFORE) : [];
    addr = pc;
    for (let i = 0; i < LINES_AFTER + 1 && addr <= 0xffff; i++) {
      const line = cpu.disassemble(addr);
      lines.push(line);
      addr += line.length;
    }
    return lines;
  }
}
