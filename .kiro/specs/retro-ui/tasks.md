# Implementation Plan: Retro Haunted Terminal UI

Prerequisite: emulator-core tasks 1–10 are done (the API and snapshot exist).

Status key: `[x]` exists in the code (and in a test where the logic is pure); `[ ]` is open. Features that were added after this spec was written have their own specs: `beginner-experience`, `chip-xray`, `haunted-breadboard`, `lessons`, `ai-helper`, `assembler`.

- [x] 1. Shell layout and theme
  - `index.html` grid, `src/ui/theme.css` (palette variables, scanlines, glow, flicker, vignette), and the reduce-motion toggle (`#chk-motion`, which starts from `prefers-reduced-motion` and adds `body.reduce-motion`).
  - _Requirements: 1.1–1.4_
- [x] 2. UiController and snapshot diffing
  - [x] 2.1 Unit test (Vitest, pure function): `diffSnapshots(prev, curr)` returns the changed register names, RAM addresses, SFR addresses and bits (`tests/ui/diff.test.ts`).
  - [x] 2.2 Implement the controller with step/run/pause/reset and the rAF loop with a cycle budget (`src/ui/controller.ts`: carry-over of fractional cycles, `MAX_CYCLES_PER_FRAME` = 2,000,000, stop on any reason other than `Budget`).
  - _Requirements: 3.1–3.4, 5.1–5.2_
- [x] 3. Registers + PSW flags + banks panel (`RegistersPanel`, `BanksPanel` in `src/ui/panels/inspectors.ts`)
  - _Requirements: 4.1–4.2_
- [x] 4. Code panel: disassembly around the PC, current-line marker, breakpoint gutter, F9
  - Extended later with assembly and C source tabs (see `beginner-experience`).
  - _Requirements: 4.2–4.3_
- [x] 5. Internal RAM grid and SFR panel, with ghost highlights (`RamPanel`, `SfrPanel`)
  - The RAM panel marks the stack region; changed cells get the ghost afterimage (`flash`, `setCell` in `src/ui/dom.ts`).
  - _Requirements: 4.1–4.2_
- [x] 6. Ports panel (LEDs) and clickable P3 pins (`PortsPanel`)
  - Calls `setPortPins` through `UiController.applyPins`.
  - _Requirements: 4.2_
- [x] 7. Timers panel (`TimersPanel`)
  - _Requirements: 4.2_
- [x] 8. Serial console
  - TX typewriter output, RX input line calling `serialRx` (queued, delivered when REN=1 and RI=0), and "clear on reset". Extended later with text/hex view, line endings and counters (see `beginner-experience`).
  - _Requirements: 4.4_
- [x] 9. Example picker
  - `examples/index.json` loaded via `import.meta.glob(..., ?raw)` (`src/ui/examples.ts`), `.asm` source view, and HEX upload/paste with curse-styled errors (`#btn-upload`, `#btn-paste`, `ui.loadProgram`).
  - The picker now lists 13 examples, not the original three.
  - _Requirements: 2.1–2.3_
- [x] 10. Status line and spooky copy
  - Stop reasons (`describeStop`), cycles and estimated time at the selected crystal frequency (`formatElapsed`); the crystal selector offers 11.0592 and 12 MHz.
  - _Requirements: 3.4_
- [x] 11a. Keyboard shortcuts and aria labels
  - F10 step, F5 run/pause, Shift+F5 reset, F9 breakpoint; buttons with `aria-label`, sections with `aria-label`, `:focus-visible` outlines.
  - _Requirements: 1.3–1.4_
- [x] 11b. Responsive stack below 1280 px
  - `@media (max-width: 1279px)` switches the grid to a column; at 1280 px and up the page is `100vh` with scrolling panel bodies.
  - _Requirements: 1.3_
- [x] 11c. Palette contrast of text colours
  - Computed with the WCAG relative-luminance formula against `--bg` (#050805): phosphor 15.0:1, phosphor-dim 7.3:1, amber 11.0:1, blood 5.6:1; all above 4.5:1. The numbers in the first comment of `theme.css` (13, 7, 11, 5.7) are rounded down and are still true as lower bounds. `--border` (#1a7f33, 4.0:1) is not used for text.
  - _Requirements: 1.4_
- [x] 12a. Static build with relative base
  - `vite.config.ts` sets `base: './'`, so `dist/` works from any sub-path (GitHub Pages or Netlify) without changing the config. `netlify.toml` builds with `npm run build` and publishes `dist`.
  - _Requirements: (build)_
- [ ] 11d. Contrast audit of everything else
  - Only the four text colours were computed. Still to check: `.legend`, `.panel-hint`, placeholder text, disabled buttons and tabs, the ghost-bubble text, the lesson result boxes, the LCD and 7-segment colours, and text drawn over the scanline overlay. Record the results in the `theme.css` comment.
  - _Requirements: 1.4_
- [ ] 12b. Human verification of the static build
  - Run `npm.cmd run build` then `npm.cmd run preview` (or open the Netlify deploy) in Chrome and Firefox; load an example, press Run, Step, Reset, upload a `.hex`, and check that nothing refers to a path outside `dist/`.
  - _Requirements: (build)_
- [ ] 13. Human verification of the visual requirements (browser)
  - Check 1.1 (CRT frame, scanlines, vignette), 1.2 (OS and in-app reduced motion), 1.3 (all panels visible without page scroll at 1280 px, stacking below), and 5.1 (about 60 fps at the fast speed) in a real browser. These are visual and cannot be asserted by the Node test suite.
  - _Requirements: 1.1–1.3, 5.1_
- [x] 14. Align the requirements text with the implementation
  - Requirement 3.3 now says Shift+F5 for reset (the code and the design leave Ctrl+R to the browser); requirement 2.1 now refers to `examples/index.json` (13 examples) instead of three.
  - _Requirements: 2.1, 3.3_
