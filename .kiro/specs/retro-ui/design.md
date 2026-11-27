# Design Document: Retro Haunted Terminal UI

## Overview
The UI is plain TypeScript and DOM with CSS; no framework. `src/main.ts` creates one `Cpu`, one `UiController` and the panels. Each panel implements:

```ts
interface Panel {
  mount(root: HTMLElement): void;
  render(curr: CpuSnapshot, prev: CpuSnapshot | null): void;
}
```

The controller keeps `prev`/`curr` snapshots and diffs them to drive the "ghost" highlights.

```mermaid
sequenceDiagram
  participant U as User
  participant C as UiController
  participant K as core Cpu
  participant P as Panels
  U->>C: Step / Run / Reset / pick example
  C->>K: step() / run(budget, breakpoints) / reset() / loadHex()
  K-->>C: StepResult / RunResult
  C->>K: snapshot()
  C->>P: render(curr, prev)
  K-->>C: onSerialTx(byte)
  C->>P: console.append(byte)
```

## Layout (CSS grid, ≥1280 px)
```
┌──────────── header: GHOST IN THE SERIAL · example picker · controls · speed ───────────┐
│ Code / disassembly (breakpoints) │ Registers + PSW flags │ Ports P0–P3 (LEDs)          │
│                                  │ Banks 0–3             │ Timers 0/1                  │
├──────────────────────────────────┴───────────────────────┼─────────────────────────────┤
│ Internal RAM 00–7F (hex+ascii)  │ SFRs                   │ Serial console (TX/RX)      │
└─────────────────────────────────────────────────────────────────────────────────────────┘
status line: "The spirit rests at 001Fh" · cycles · est. time @ 11.0592 MHz · AI helper button (later)
```

## Visual theme
- **Palette (CSS variables):** `--bg: #050805`, `--phosphor: #33ff66`, `--phosphor-dim: #1a7f33`, `--amber: #ffb000`, `--blood: #ff3355` (errors and breakpoints), `--ghost: rgba(51,255,102,.35)`.
- **Font:** a monospace stack (`"IBM Plex Mono", "Cascadia Mono", Consolas, monospace`). If a retro webfont is added, it must have an open license and live in `public/fonts`.
- **CRT effects:**
  - `::after` overlay with `repeating-linear-gradient` scanlines;
  - `text-shadow` glow;
  - a 4 s keyframe flicker on opacity (0.97–1);
  - a radial-gradient vignette.
  - All of them sit behind `@media (prefers-reduced-motion: no-preference)` and the in-app toggle.
- **Ghost highlight:** a changed cell gets class `ghost`. It animates from `--blood` to the normal color over 800 ms, plus a faint duplicated text-shadow offset (an "afterimage").
- **Copy tone:** spooky but clear. For example:
  - Reset → "Exorcise"
  - Run → "Summon"
  - a halt on an illegal opcode → "Cursed opcode A5h at 0123h".
  - Keep the real term in a tooltip for accessibility.

## Run loop
- In `requestAnimationFrame`: `budget = speedPreset.cyclesPerFrame` (real time: 921,600 / 60 ≈ 15,360 machine cycles per frame at 11.0592 MHz). Call `cpu.run(budget, breakpoints)` and render once.
- Stop the loop on any stop reason other than `Budget`.

## Example picker
- `examples/index.json` lists `{ id, title, description, hex, asm }`. Vite imports the files as raw strings (`?raw`), so it all works on static hosting.

## Keyboard
| Key | Action |
|---|---|
| F10 | Step |
| F5 | Run / Pause |
| F9 | Toggle a breakpoint at the selected line |
| Shift+F5 | Reset |

The in-app shortcuts must not hijack browser Ctrl+R; use the button instead.

## Accessibility
- Every control is a real `<button>` with an `aria-label`.
- Panels use `<section aria-label>`.
- The ghost highlight is not the only cue: changed values also get bold for one render.
