# Design Document: Chip X-Ray

## Overview

A pure mapping layer (`src/ui/chipmap.ts`) decides *what* lights up. A panel class (`src/ui/panels/chip.ts`) decides *how* it looks. The panel follows the same `Panel` contract as the other panels (`mount`, `render`), so the controller drives it without special cases.

```mermaid
flowchart LR
  CTRL["UiController.refresh()"] -- "render(curr, prev, diff)" --> CHIP["ChipPanel (src/ui/panels/chip.ts)"]
  DIFF["diffSnapshots (src/ui/diff.ts)"] --> CTRL
  CHIP -- "buildPins()" --> MAP["chipmap.ts"]
  CHIP -- "activeBlocks(curr, prev, diff)" --> MAP
  CHIP -- "blocksForInstruction(curr.next.text)" --> MAP
  CHIP -- "ports.pins[3] ^= bit; onPinsChanged(3, v)" --> PORTS["PortsPanel + cpu.setPortPins"]
  CHIP --> CSS["theme.css: .chip3d, .block-*, .pin-*, .enlarged"]
```

## Pure module: `src/ui/chipmap.ts`

```ts
export type BlockId = 'ctrl' | 'rom' | 'ram' | 'alu' | 'regs' | 'timers' | 'uart' | 'int' | 'ports';
export const BLOCKS: readonly { id: BlockId; label: string; title: string }[];

export function blocksForInstruction(text: string): Set<BlockId>;
export function activeBlocks(curr: CpuSnapshot, prev: CpuSnapshot | null, diff: SnapshotDiff): Set<BlockId>;
export function describeBlocks(blocks: Iterable<BlockId>): string;   // "ALU, REGS"

export interface PinInfo {
  n: number; name: string; title: string;
  port?: 0 | 1 | 2 | 3; bit?: number;
  kind: 'io' | 'power' | 'ground' | 'clock' | 'ctrl';
}
export function buildPins(): PinInfo[];     // 40 entries, pin order 1..40
```

### `blocksForInstruction(text)`

The text is the disassembly line, for example `MOV P1,#01h`. It is split into mnemonic and operand text. Rules (all additive, starting from `{ctrl, rom}`):

| Rule | Adds |
|---|---|
| mnemonic in `ALU_MNEMONICS` | `alu` |
| `CLR A`/`CLR ...,A`, `DA`, or an operand that is `A`, `B`, `ACC`, `DPTR`, `AB`, `C`, `R0`-`R7` | `regs` |
| operand `@R0` or `@R1` | `ram` |
| operand that is a two-digit direct address `00h`-`7Fh` | `ram` |
| mnemonic in `PUSH POP ACALL LCALL RET RETI` | `ram` |
| `RETI` | `int` |
| `MOVX` or an operand `P0`-`P3`, `Pn.b` | `ports` |
| operand names a serial SFR or bit | `uart` |
| operand names a timer SFR or bit | `timers` |
| operand names an interrupt SFR or bit | `int` |

### `activeBlocks(curr, prev, diff)`

Starts empty and returns empty when `prev === null`. Otherwise it adds blocks from `curr.cycles > prev.cycles`, from the changed register names in `diff.regs`, from `diff.iram`, from changed SFR addresses in `diff.sfr` (ports 80h/90h/A0h/B0h, timers 88h-8Dh, SCON 98h, SBUF 99h, IE A8h, IP B8h), from `curr.uart.txBusyCycles > 0`, and from a PC that just moved onto an interrupt vector. When the cycle delta is 1-8 (a step, not a long run) it also adds `blocksForInstruction(prev.next.text)`, the instruction that just ran.

### `buildPins()`

Pin table (physical pin to function):

| Pins | Function |
|---|---|
| 1-8 | P1.0-P1.7 |
| 9 | RST |
| 10-17 | P3.0-P3.7 (with alternate names RXD, TXD, INT0, INT1, T0, T1, WR, RD) |
| 18, 19 | XTAL2, XTAL1 (`clock`) |
| 20 | GND (`ground`) |
| 21-28 | P2.0-P2.7 |
| 29, 30 | PSEN, ALE (`ctrl`) |
| 31 | EA (`power`, drawn high) |
| 32-39 | P0.7-P0.0 (bit = 39 - n) |
| 40 | VCC (`power`) |

## Panel: `src/ui/panels/chip.ts`

```ts
export class ChipPanel implements Panel {
  constructor(ports: PortsPanel, onPinsChanged: (port: 0|1|2|3, value: number) => void);
  mount(root: HTMLElement): void;
  render(curr: CpuSnapshot, prev: CpuSnapshot | null, diff: SnapshotDiff): void;
}
```

DOM structure (built in `buildChip()`):

```
.chip-stage (tabindex 0, role group)
  .chip-scale            <- scale(fit)
    .chip-sway           <- slow idle sway (animation)
      .chip-rig          <- rotateX(rx) rotateZ(rz)
        .chip3d
          .chip-layer l1 l2 l3
          .chip-body (.chip-notch, .chip-die > .block.block-<id> x9, .chip-scan)
          .pin.pin-left|pin-right.pin-<kind> x40   (top = 22 px + index * 15 px)
```

- **Pins:** pin `n` at row `n-1` on the left for `n <= 20`, row `40-n` on the right for `n > 20`. Each has a metal stub and a label; `title` is `Pin n: ...`.
- **Rotation:** `rx` (tilt, 0-80, default 28) and `rz` (turn, default -12). Pointer drag changes them (0.4 degree per pixel), arrows change them by 6 degrees, "Flat view" sets both to 0, "Reset view" and double click restore the defaults. `leaveFlat()` refits when a manual rotation ends the flat view.
- **Fit:** `fit()` computes the bounding box of the 340 x 390 chip at the resting orientation, divides the stage size by it, caps the scale at `MAX_SCALE` = 3, multiplies by 0.96, and writes `transform: scale(...)` on `.chip-scale`. A `ResizeObserver` re-runs it.
- **Render:** for each pin view, set `hi` from `(sfr[portAddr - 0x80] & ports.pins[port]) >> bit`, flash when `diff.bits` has the bit, set `tx` on P3.1 and `rx` on P3.0, set `clk` on XTAL pins while the CPU ran. For each block, toggle `active` (from `activeBlocks`) and `next` (from `blocksForInstruction(curr.next.text)`). Finally write the caption.
- **Enlarge:** `setEnlarged(on)` toggles `.enlarged` on the panel root. CSS makes `.area-chip.enlarged` `position: fixed; inset: 3vh 3vw` with a `100vmax` box-shadow that dims the page, and enlarges the caption and button fonts. After toggling, `fit()` runs and focus moves to the stage. A document-level `keydown` closes it on Escape.

## Styling and motion

Everything visual lives in the chip section of `src/ui/theme.css`: `.chip3d`, `.chip-layer`, `.chip-body`, `.chip-die`, `.block`, `.block.active`, `.block.next`, `.pin`, `.pin.hi`, `.pin.tx`, `.pin.rx`, `.pin.clk`, `.chip-stage.xray`, `.area-chip.enlarged`.

Animation rules:
- The idle sway (`.chip-sway`) and the scanning highlight (`.chip-scan`) only run inside `@media (prefers-reduced-motion: no-preference)` and only when `body` does not have `.reduce-motion`.
- `body.reduce-motion .chip-scan { display: none }`.
- Dragging disables the sway and the 150 ms transition of the rig, so that the picture follows the pointer immediately.
- The in-app "reduce motion" checkbox (`#chk-motion` in `index.html`, handled in `src/main.ts`) sets `body.reduce-motion` and starts from the OS preference.

## Accessibility

- Stage: `tabindex=0`, `role="group"`, descriptive `aria-label`; arrow keys rotate; `:focus-visible` outline in amber.
- P3 pins: `tabindex=0`, `role="button"`, `aria-label`, Enter and Space toggle (the handler stops propagation so the stage does not also react).
- Buttons: Flat/3D, X-ray, Reset view, Enlarge are `<button type="button">` with `aria-label`; Enlarge has `aria-pressed`.
- The caption has `aria-live="off"`; the narrator strip carries the live text.

## Error handling

- `fit()` returns early when the stage has zero size (hidden panel).
- If `ResizeObserver` does not exist, the chip is fitted once at mount.
- A `null` `curr.next` gives an empty "needed next" set, so a missing disassembly cannot throw.

## Testing strategy

| File | Covers |
|---|---|
| `tests/ui/chipmap.test.ts` | `blocksForInstruction` (NOP, ADD, port/timer/serial/interrupt/memory operands, immediates and jump targets are not RAM); `activeBlocks` (empty without a previous snapshot, ALU and registers after ADD, ports after a port write); `buildPins` (40 pins, 32 I/O, spot checks of pins 1, 11, 20, 21, 32, 39, 40) |
| `tests/ui/diff.test.ts` | the `diffSnapshots` input that `activeBlocks` consumes |
| Property test | open task 6 |
| Browser | manual: rotate, flat, x-ray, enlarge, Esc, P3 click, reduced motion (open task 7). The DOM panel is not unit-tested because the suite runs in Node. |

## Known simplifications

- Block activity is inferred from the disassembly text and from state changes. It is a teaching picture, not a netlist: for example, `MOVC` does not light the PROGRAM block more than any other instruction, and the stack pointer update of PUSH or CALL is not shown as a separate event.
- The package is a DIP-40 even though the emulator ignores ALE, PSEN, EA and RST. They are drawn but have no behaviour.
