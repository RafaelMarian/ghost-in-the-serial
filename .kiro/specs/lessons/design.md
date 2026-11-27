# Design Document: Lessons

## Overview

The lesson engine judges behaviour, not text. The checker sees only what the emulator did.

```mermaid
sequenceDiagram
  participant L as Learner
  participant UI as lessonsUi.ts
  participant R as runner.ts (checkLesson)
  participant A as asm/assembler.ts
  participant E as core Cpu (fresh per run)
  L->>UI: Check
  UI->>R: checkLesson(lesson, editor text)
  R->>A: assemble(source)
  A-->>R: hex or errors
  alt assembly errors
    R-->>UI: pass=false, "The spirits cannot read line N: ..."
  else ok
    R->>E: loadHex, onSerialTx, onPortWrite
    loop until cap or parked
      R->>E: setPortPins (pin script), serialRx (input), run(slice)
    end
    R->>R: lesson.check(RunResult)
    R-->>UI: { pass, message, details? }
  end
  UI->>L: result box (pass or fail), progress saved on pass
```

## Module sketch

```ts
// src/lessons/types.ts
export interface PinEvent { atCycle: number; port: 0|1|2|3; value: number }
export interface RunPlan { maxCycles: number; serialInput?: string; pinScript?: PinEvent[] }
export interface PortWrite { port: 0|1|2|3; value: number; cycle: number }
export interface RunResult {
  assembled: { ok: boolean; errors: AsmError[] };
  stop: StopReason; cycles: number;
  serialOut: number[]; serialText: string;
  portWrites: PortWrite[]; finalSnapshot: CpuSnapshot;
}
export interface CheckResult { pass: boolean; message: string; details?: string[] }
export interface Lesson {
  id: string; title: string; story: string; goal: string; concept: string; hints: string[];
  starter: string; solution: string; run: RunPlan; check(result: RunResult): CheckResult;
}

// src/lessons/runner.ts
export const MAX_CYCLES_CAP = 1_000_000;
export function runLesson(source: string, plan: RunPlan): RunResult;     // never throws
export function checkLesson(lesson: Lesson, source: string): CheckResult; // never throws

// src/lessons/lessons.ts
export const lessons: Lesson[];                    // 8 lessons
export function getLesson(id: string): Lesson | undefined;

// src/lessons/index.ts re-exports all of the above.

// src/ui/lessonsUi.ts
export interface LessonsUiDeps {
  openEditor(text: string): void; editorText(): string;
  assembleAndLoad(source: string): boolean; announce(text: string): void;
  store: { get(key: string): string | null; set(key: string, value: string): void };
}
export interface LessonsUi { readonly active: Lesson | null; exitLesson(): void; saveDraft(): void }
export function setupLessons(deps: LessonsUiDeps): LessonsUi;
```

## Runner algorithm

1. `cap = clamp(plan.maxCycles, 0, MAX_CYCLES_CAP)`; pin events sorted by `atCycle`; `now = 0`.
2. Loop while `now < cap`:
   - apply every pin event with `atCycle <= now`;
   - if input remains and `SCON.REN = 1` and `SCON.RI = 0`, call `serialRx` with the next character;
   - `boundary = min(cap, next pin event, now + 100 while input is pending)`;
   - `r = cpu.run(max(1, boundary - now))`; `now += r.cycles`;
   - if `r.stop !== 'Budget'`, remember it and break.
3. Return the result with `finalSnapshot = cpu.snapshot()`.

Using slices instead of one long run is what lets pin events and serial characters arrive at the right moment while keeping the run deterministic.

## Checks

Each `check` is a small pure function of `RunResult`. Helpers in `lessons.ts`: `p1(r)`, `p2(r)` (final port latch from `finalSnapshot.sfr`), `p1Toggles(r)` (cycles at which P1.0 changed, starting from latch FFh), `hx(n)` (formats a byte like `0Fh`).

| Lesson | Run plan | What is inspected |
|---|---|---|
| `lantern` | 2,000 cycles | final P1 = 01h |
| `souls` | 2,000 | `finalSnapshot.iram[0x30]` = 13 |
| `bones` | 2,000 | final P2 = 42 |
| `flicker` | 20,000 | number of P1.0 toggles >= 5 |
| `speak` | 30,000 | `serialText` contains `BOO` |
| `doorbell` | 6,000, pin script `{ atCycle: 2000, port: 3, value: 0xFB }` | P1.0 at cycle 2000 (last write before the press) must be 0, final P1.0 must be 1 |
| `echo` | 40,000, `serialInput: 'ghost'` | `serialText` = `GHOST` |
| `heartbeat` | 300,000 | at least 4 toggles of P1.0, minimum gap >= 1000 cycles, every gap (and the first interval from cycle 0) within 10% of the mean |

## UI behaviour (`src/ui/lessonsUi.ts`)

- `setupLessons(deps)` looks up its elements by id (`lessons-dialog`, `lessons-list`, `lessons-progress`, `editor-lesson`, `lesson-title`, `lesson-story`, `lesson-goal`, `lesson-concept`, `lesson-hints`, `lesson-result`, `lesson-hint`, `lesson-check`, `lesson-reset`, `lesson-next`, `editor-heading`) and throws a clear error if one is missing.
- `renderList()` rebuilds the picker from `lessons` and the passed set.
- `start(lesson)` sets the texts, clears hints, hides "Next", shows the lesson box, switches the heading to "Lesson", and calls `deps.openEditor(draft ?? starter)`.
- `src/main.ts` wires `setupLessons`, passes `assembleAndLoad`, `openEditor`, `announce` (status line) and `store`, saves the draft when a lesson program is assembled, and calls `exitLesson()` from the "Write code" button.

## Data formats (localStorage)

| Key | Value |
|---|---|
| `gits.lessons.passed` | JSON array of lesson ids, for example `["lantern","souls"]` |
| `gits.lessons.draft.<id>` | the editor text as a string |
| `gits.welcome.seen` | `"1"` once the welcome guide was dismissed (separate feature) |

## Error handling

- Assembly errors: message with the first error's line plus `details` for all errors; no emulator run.
- Runner exceptions: caught, reported as `assembled.ok = false` with line 0; `checkLesson` shows "your spell" instead of a line number.
- Check exceptions: caught in `checkLesson`.
- Storage: all access is through `deps.store`, which ignores storage exceptions; the passed list ignores bad JSON.

## Testing strategy

| File | Covers |
|---|---|
| `tests/lessons/lessons.test.ts` | catalogue shape (6-8 lessons, unique ids, 2-4 hints, story length) and, for every lesson: solution passes; starter assembles and fails with a helpful message; empty program fails; a syntax error on line 1 fails and names "line 1" |
| `tests/lessons/runner.test.ts` | assembly errors do not throw; port writes carry cycles and the run stops on `SJMP $`; pin script timing; serial input is fed one byte at a time; determinism (`toEqual` on two runs); runaway program ends within a second and under the cap; pending input never read still terminates |
| `.kiro/hooks/lessons-on-save.json` | re-runs `tests/lessons` when a file in `src/lessons` or `tests/lessons` is saved |

The DOM module has no automated test. It is thin and its logic is in the tested runner.
