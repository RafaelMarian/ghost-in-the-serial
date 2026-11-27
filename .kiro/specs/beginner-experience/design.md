# Design Document: Beginner Experience

## Overview

Every feature here is a thin view over data that already exists: the disassembly text in `CpuSnapshot.next`, the assembler's listing, `examples/index.json`, and the UART callbacks. The logic that can be wrong (words, byte formatting, hex parsing) is in pure functions; the DOM code only places the results.

```mermaid
flowchart TB
  SNAP["CpuSnapshot (curr, prev)"] --> NARR["NarratorPanel.render"]
  NARR --> EXPL["explainInstruction(text) (src/ui/explain.ts)"]
  EXPL --> OPD["describeOperand(op)"]
  EXPL -. "same words" .-> GHOST["AI ghost prompt + offline answer (src/ai)"]
  IDX["examples/index.json + .asm + .c (?raw)"] --> LOAD["loadExamples() (src/ui/examples.ts)"]
  LOAD -->|"asm, c, listing, story"| CODE["CodePanel.setProgram"]
  LOAD -->|"story"| BLURB["#example-blurb"]
  SNAP -->|"pc"| CODE
  CODE -->|"lineByAddr.get(pc)"| HL["current source line"]
  UART["cpu.onSerialTx"] --> CON["ConsolePanel.tx"]
  CON --> FMT["formatTxByte"]
  FORM["console form"] --> PARSE["parseRxInput"] --> CTRL["UiController.sendRx -> rxQueue -> cpu.serialRx"]
```

## Explanations (`src/ui/explain.ts`)

```ts
export function describeOperand(op: string): string;
export function explainInstruction(text: string): string;   // never empty, never throws
```

- `split(text)` separates the mnemonic from comma-separated operands.
- `describeOperand` checks, in order: `#value`, `A`, `B`, `C`, `AB`, `DPTR`, `@A+DPTR`/`@A+PC`, `@DPTR`, `Rn`, `@Rn`, `/bit` (recursive), `Pn.b`, `Pn`, an SFR name from `SFR_NAMES`, a bit name from `BIT`, a short hex address, a long hex address; otherwise the text itself.
- `explainInstruction` is a `switch` on the mnemonic with a template per mnemonic and `default: "<MNEMONIC> instruction."`. Operand placeholders that are missing become an empty string, which the property test (open task 13) checks for.
- The wording rules: say what changes ("Copy X into Y", "Add 1 to X"), name no flags unless the instruction is about them, and always say what happens when a conditional jump is not taken.

## Narrator (`src/ui/panels/narrator.ts`)

`NarratorPanel implements Panel`. `mount(root)` adds the class `narrator`, `aria-live="polite"` and two paragraphs. `render(curr, prev)`:
- line 1: tag `NEXT`, `<code>` with `curr.next.text`, the explanation;
- line 2: only if `prev !== null`, `curr.cycles > prev.cycles`, `curr.cycles - prev.cycles <= 8` and `prev.next` exists: tag `JUST RAN`, `prev.next.text`, its explanation.

It is mounted into `#narrator` in `src/main.ts` like any other panel.

## Hints

`panelBody(root, title, hint?)` in `src/ui/dom.ts` adds `<h2 class="panel-title">`, an optional `<p class="panel-hint">` and `<div class="panel-body">`. The hint text is passed by each panel (`CodePanel`, `ChipPanel`, `BoardPanel`, `ConsolePanel`).

## Welcome guide

`index.html` contains `<aside id="welcome" hidden>` with a heading, two paragraphs, a three-step list and `#welcome-close`. `src/main.ts`:

```ts
welcome.hidden = store.get('gits.welcome.seen') === '1';
#welcome-close  -> welcome.hidden = true; store.set('gits.welcome.seen', '1')
#btn-help       -> welcome.hidden = !welcome.hidden
```

`store` wraps `localStorage` with try/catch (private mode, blocked storage).

## Example stories and sources

- `examples/index.json`: array of `{ id, title, description, story?, hex?, asm, c? }`.
- `src/ui/examples.ts` `loadExamples()` imports every file in `examples/` with `import.meta.glob(..., { query: '?raw', eager: true })` so it works on static hosting, assembles each `.asm` (`assemble()`), uses the committed `.hex` when present and otherwise the assembled HEX, and returns `{ id, title, description, story, hex, asm, c, listing }` where `listing` is `{ line, addr }` for lines that produced bytes.
- `src/main.ts` `loadExample(id)` shows `story` in `#example-blurb` and calls `ui.loadProgram(hex, { asm, c, listing })`.
- User programs and lessons use the same `ProgramSources` shape with `c: null`.

## Source tabs (`src/ui/panels/code.ts`)

```ts
export interface ProgramSources { asm: string | null; c: string | null; listing: { line: number; addr: number }[] }
export class CodePanel implements Panel {
  constructor(getCpu: () => Cpu, breakpoints: Set<number>, onBreakpointsChanged: () => void);
  setProgram(start: number, sources: ProgramSources): void;
  render(curr: CpuSnapshot): void;
  toggleBreakpoint(addr: number): void;
  get targetAddress(): number;
}
```

- Tabs: `dis`, `asm`, `c`, `both`. `showTab()` shows one view, sets the note text for C tabs, and re-applies the highlight.
- `setProgram()` fills four `<pre>` views (`asmView`, `cView`, `bothAsm`, `bothC`) through `fill()`, which creates one `span.src-line[data-line]` per source line with a line-number span. It builds `lineByAddr` from the listing, and disables tabs that have no content.
- `highlightSource()` looks up `lineByAddr.get(pc)`, moves the `current` class between lines in both assembly views, and calls `scrollIntoView({ block: 'nearest' })` for the visible one. It does nothing when the line did not change.
- The Machine tab (`redraw`/`window`) scans forward from the program start to align instruction boundaries, shows 6 lines before PC and 14 after, and handles gutter clicks as breakpoints.

## Serial terminal (`src/ui/panels/console.ts`)

```ts
export function formatTxByte(byte: number, lastWasCr: boolean): { text: string; cr: boolean };
export function parseRxInput(text: string, options: { hex: boolean; ending: 'none'|'cr'|'crlf'|'lf' }): { bytes: number[] } | { error: string };
export class ConsolePanel implements Panel {
  constructor(onSend: (bytes: number[], label: string) => void);
  tx(byte: number): void; echoRx(label: string): void; curse(message: string): void;
  clear(): void; recentText(max?: number): string;
}
```

- `formatTxByte`: CR gives `"\n"` and sets `cr`; LF gives `"\n"` unless the last byte was CR (then `""`); 20h-7Eh gives the character; anything else gives `<xx>`.
- `parseRxInput`: hex mode splits on whitespace and commas and validates `^(0x)?[0-9a-fA-F]{1,2}$`; text mode maps `charCode & 0xFF`; the ending bytes are appended (`cr` = 0Dh, `crlf` = 0Dh 0Ah, `lf` = 0Ah, `none` = nothing).
- `tx(byte)`: increments the TX counter, stores the byte for the hex view (last 4,000), pushes the formatted characters to a queue, and starts a `requestAnimationFrame` pump that appends `ceil(queue / 20)` characters per frame, so a long output never lags far behind.
- The text view is a `<pre role="log">` with one `span.tx` run per stretch of TX text, so `rx` echo lines and `curse` lines sit between runs. The hex view is a second `<pre>`; the select toggles which is hidden.
- `echoRx` first flushes the queue (so the order on screen is the order of events), then appends `» label`.
- `UiController.sendRx(bytes, label)` echoes, queues, and calls `refresh()`; `refresh()` calls `pumpRx()`, which delivers one byte when `SCON.REN = 1` and `SCON.RI = 0`.

## Error handling

- Narrator: if `curr.next` is null nothing is shown; unknown mnemonics fall back to `<MNEMONIC> instruction.`
- Welcome: storage failures are swallowed; the guide then shows each time.
- Sources: missing `.asm` or `.c` disables the tab and shows a note instead of throwing.
- Console: bad hex input shows a curse and sends nothing; output buffers are capped (20,000 characters, 4,000 hex bytes).

## Testing strategy

| File | Covers |
|---|---|
| `tests/ui/explain.test.ts` | exact sentences for NOP, `MOV TMOD,#20h`, `MOV A,R0`, `CPL P1.0`, `SETB TR1`; phrases for DJNZ and JNB; non-empty fallback for unknown text and `DB` |
| `tests/asm/examples.test.ts` | every example has `.asm` and `.c` files and assembles cleanly; golden runs for `echo`, `shout`, `hello_name` (serial) and `chase_p2`, `switch_lamp`, `timer_irq` |
| `tests/devices/devices.test.ts` | golden runs for the four board examples |
| Open | unit tests for `formatTxByte` and `parseRxInput` (task 11), property tests (tasks 12 and 13), browser smoke test (task 14) |

## Known simplifications

- The C tab is display only. The emulator runs the assembly. There is no C compiler in the browser, and no map from C lines to addresses, so the C view has no current-line marker.
- Instruction explanations are short and do not describe flags in detail or the exact byte effects; the Ask the Ghost helper and the register panels carry those details.
- The narrator is English only.
