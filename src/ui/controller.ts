// UiController: owns the Cpu, drives it (step / run / reset / load) and renders the panels.

import { createCpu, HexError, type Cpu, type CpuSnapshot, type StopReason } from '../core/index';
import { diffSnapshots } from './diff';
import { hex4 } from './dom';
import { describeStop, formatElapsed, SPEEDS, type Speed, type StatusKind } from './format';
import type { Panel } from './panel';
import type { CodePanel, ProgramSources } from './panels/code';
import type { ConsolePanel } from './panels/console';
import type { PortsPanel } from './panels/inspectors';

export interface ControllerParts {
  panels: Panel[];
  console: ConsolePanel;
  code: CodePanel;
  ports: PortsPanel;
  status: HTMLElement;
  time: HTMLElement;
  runButton: HTMLButtonElement;
}

const SCON_REN = 0x10;
const SCON_RI = 0x01;
/** Never run more than this many cycles in one animation frame, so the tab cannot freeze. */
const MAX_CYCLES_PER_FRAME = 2_000_000;

export class UiController {
  cpu: Cpu = createCpu();
  readonly breakpoints: Set<number>;
  crystalHz = 11_059_200;
  clearOnReset = false;

  private speed: Speed = SPEEDS[2]!;
  private prev: CpuSnapshot | null = null;
  private running = false;
  private raf = 0;
  private lastFrame = 0;
  private carry = 0;
  private rxQueue: number[] = [];
  private unsubscribeTx: () => void = () => {};
  private readonly cpuListeners = new Set<(cpu: Cpu) => void>();
  /** Snapshot taken before the most recent step / run slice (for "what just happened?"). */
  private beforeLast: CpuSnapshot | null = null;
  private stopReason: StopReason | undefined;

  constructor(private readonly parts: ControllerParts, breakpoints: Set<number>) {
    this.breakpoints = breakpoints;
    this.attachCpu(this.cpu);
  }

  get isRunning(): boolean {
    return this.running;
  }

  /** Snapshot from before the last step or run slice, or null right after a load/reset. */
  get previousSnapshot(): CpuSnapshot | null {
    return this.beforeLast;
  }

  /** Why the CPU last stopped (undefined while it has not stopped since the last load/reset). */
  get lastStop(): StopReason | undefined {
    return this.stopReason;
  }

  /** Called now and whenever a new CPU is created (program load). */
  onCpu(cb: (cpu: Cpu) => void): void {
    this.cpuListeners.add(cb);
    cb(this.cpu);
  }

  setSpeed(id: string): void {
    this.speed = SPEEDS.find((s) => s.id === id) ?? this.speed;
  }

  setCrystalMhz(mhz: number): void {
    this.crystalHz = mhz * 1_000_000;
    this.refresh();
  }

  /** Load a HEX program into a fresh CPU. Returns false (and shows a curse) on error. */
  loadProgram(hexText: string, sources: ProgramSources): boolean {
    const next = createCpu();
    let min = 0;
    try {
      min = next.loadHex(hexText).min;
    } catch (error) {
      const message = error instanceof HexError || error instanceof Error ? error.message : String(error);
      this.parts.console.curse(message);
      this.setStatus('The incantation failed (HEX load error, see the console)', 'curse');
      return false;
    }
    this.pause();
    this.attachCpu(next);
    this.breakpoints.clear();
    this.parts.ports.resetPins();
    this.parts.console.clear();
    this.rxQueue = [];
    this.prev = null;
    this.beforeLast = null;
    this.stopReason = undefined;
    this.parts.code.setProgram(min, sources);
    this.refresh();
    this.setStatus(`A new spirit awakens at ${hex4(min)}h`, 'info');
    return true;
  }

  step(): void {
    this.pause();
    const result = this.cpu.step();
    this.stopReason = result.stop;
    this.refresh();
    const snap = this.prev;
    if (result.stop && snap) {
      const d = describeStop(result.stop, snap);
      this.setStatus(d.text, d.kind);
    } else if (snap) {
      this.setStatus(`Stepped to ${hex4(snap.pc)}h`, 'info');
    }
  }

  run(): void {
    if (this.running) return;
    this.running = true;
    this.carry = 0;
    this.lastFrame = performance.now();
    this.parts.runButton.textContent = 'Pause';
    this.parts.runButton.setAttribute('aria-label', 'Pause the program (F5)');
    this.setStatus('The spirit stirs...', 'info');
    this.raf = requestAnimationFrame(this.frame);
  }

  pause(): void {
    if (!this.running) return;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.parts.runButton.textContent = 'Run';
    this.parts.runButton.setAttribute('aria-label', 'Run the program (F5)');
  }

  toggleRun(): void {
    if (this.running) {
      this.pause();
      if (this.prev) this.setStatus(`Paused at ${hex4(this.prev.pc)}h`, 'info');
    } else {
      this.run();
    }
  }

  /** Reset the CPU registers; code and RAM stay. The console stays unless "clear on reset" is set. */
  reset(): void {
    this.pause();
    this.cpu.reset();
    this.rxQueue = [];
    this.prev = null;
    this.beforeLast = null;
    this.stopReason = undefined;
    // Board devices (LCD, buzzer) power-cycle with the chip.
    for (const cb of this.cpuListeners) cb(this.cpu);
    if (this.clearOnReset) this.parts.console.clear();
    this.refresh();
    this.setStatus('The spirit is exorcised: CPU reset to 0000h', 'info');
  }

  toggleBreakpointAtTarget(): void {
    this.parts.code.toggleBreakpoint(this.parts.code.targetAddress);
  }

  /** Queue bytes for the UART receiver. They are fed one at a time as the program reads them. */
  sendRx(bytes: number[], label: string): void {
    this.parts.console.echoRx(label);
    this.rxQueue.push(...bytes);
    this.refresh();
  }

  applyPins(port: 0 | 1 | 2 | 3, value: number): void {
    this.cpu.setPortPins(port, value);
    this.refresh();
  }

  /** Redraw every panel from a fresh snapshot. */
  refresh(): void {
    this.pumpRx();
    const curr = this.cpu.snapshot();
    const diff = diffSnapshots(this.prev, curr);
    for (const panel of this.parts.panels) panel.render(curr, this.prev, diff);
    this.parts.time.textContent = `cycles ${curr.cycles} · ≈ ${formatElapsed(curr.cycles, this.crystalHz)} @ ${(
      this.crystalHz / 1e6
    ).toFixed(4)} MHz`;
    if (this.prev !== null && this.prev.cycles !== curr.cycles) this.beforeLast = this.prev;
    this.prev = curr;
  }

  private attachCpu(cpu: Cpu): void {
    this.unsubscribeTx();
    this.cpu = cpu;
    this.unsubscribeTx = cpu.onSerialTx((byte) => this.parts.console.tx(byte));
    for (const cb of this.cpuListeners) cb(cpu);
  }

  private setStatus(text: string, kind: StatusKind): void {
    this.parts.status.textContent = text;
    this.parts.status.dataset['kind'] = kind;
  }

  /** Feed one queued RX byte when the receiver is ready (REN=1, RI=0). */
  private pumpRx(): void {
    if (this.rxQueue.length === 0) return;
    const scon = this.cpu.snapshot().uart.scon;
    if ((scon & SCON_REN) !== 0 && (scon & SCON_RI) === 0) {
      this.cpu.serialRx(this.rxQueue.shift()!);
    }
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min((now - this.lastFrame) / 1000, 0.1);
    this.lastFrame = now;
    const rate = this.speed.cyclesPerSecond(this.crystalHz);
    const cap = Math.min(Math.max(rate * 0.05, 4), MAX_CYCLES_PER_FRAME);
    this.carry = Math.min(this.carry + rate * dt, cap);
    const budget = Math.floor(this.carry);
    if (budget >= 1) {
      this.carry -= budget;
      const result = this.cpu.run(budget, this.breakpoints);
      this.stopReason = result.stop === 'Budget' ? undefined : result.stop;
      this.refresh();
      if (result.stop !== 'Budget') {
        this.pause();
        const snap = this.prev;
        if (snap) {
          const d = describeStop(result.stop, snap);
          this.setStatus(d.text, d.kind);
        }
        return;
      }
    }
    this.raf = requestAnimationFrame(this.frame);
  };
}
