# Requirements Document: Lessons

## Introduction

Lessons are eight short programming challenges for complete beginners. The learner edits a starter program in the code editor, presses **Check**, and the emulator itself decides whether the program does what the story asks. Nothing is judged by pattern matching on the source text: each lesson assembles the learner's code, runs it in a fresh emulator with a scripted environment, and looks at what happened (ports, RAM, serial output, timing).

The feature has three parts:
- `src/lessons/` is pure TypeScript (no DOM): the lesson model (`types.ts`), the eight lessons (`lessons.ts`), and the runner and checker (`runner.ts`). It uses only `src/asm/assembler.ts` and `src/core/index.ts`.
- `src/ui/lessonsUi.ts` is the DOM side: the lesson picker dialog, the lesson box in the editor, hints, progress and drafts.
- `index.html` holds the markup (`#lessons-dialog`, `#editor-lesson`).

Glossary:
- **Run plan:** the cycle budget plus an optional script of pin changes and an optional string of serial input that the runner applies to the emulator.
- **Check:** a pure function from a `RunResult` to `{ pass, message, details? }`.
- **Draft:** the learner's last text for a lesson, saved in `localStorage`.

## Requirements

### Requirement 1: Lesson model

**User Story:** As a content author, I want every lesson to have the same parts, so that the UI and the tests can treat them alike.

#### Acceptance Criteria
1. THE SYSTEM SHALL define a `Lesson` as `{ id, title, story, goal, concept, hints, starter, solution, run, check }`, where `story` is one to three sentences, `goal` is one sentence, `concept` explains the 8051 idea in plain words, and `hints` has two to four entries ordered from vague to direct.
2. THE SYSTEM SHALL export the ordered list `lessons` and `getLesson(id)`. Ids SHALL be unique.
3. THE SYSTEM SHALL ship eight lessons, in this order, with these goals:

   | # | id | Goal |
   |---|---|---|
   | 1 | `lantern` | P1 ends as 01h |
   | 2 | `souls` | RAM cell 30h holds 13 |
   | 3 | `bones` | P2 ends as 2Ah (25 + 17) |
   | 4 | `flicker` | P1.0 toggles at least 5 times |
   | 5 | `speak` | the serial output contains `BOO` |
   | 6 | `doorbell` | P1.0 is low until button P3.2 is pressed, then high |
   | 7 | `echo` | the input `ghost` comes back as `GHOST` |
   | 8 | `heartbeat` | P1.0 toggles at least 4 times with equal spacing (within 10%) |

4. THE tone of story, hints and messages SHALL be spooky but clear. Messages SHALL name the actual value that was found (for example "P1 ended as 0Fh") and the value that was expected.

### Requirement 2: Runner

**User Story:** As a learner, I want my program to be run safely and fairly, so that a mistake can never hang the page or give a different result on a second try.

#### Acceptance Criteria
1. WHEN `runLesson(source, plan)` is called, THE SYSTEM SHALL assemble `source`, load the HEX into a fresh `createCpu()`, and run it. THE SYSTEM SHALL return `{ assembled: { ok, errors }, stop, cycles, serialOut, serialText, portWrites, finalSnapshot }`.
2. WHEN assembly fails, THE SYSTEM SHALL NOT run anything and SHALL return the assembler errors with their line numbers.
3. THE SYSTEM SHALL NOT throw. Any unexpected exception SHALL become `assembled.ok = false` with one error `{ line: 0, message }`.
4. THE SYSTEM SHALL cap the budget at `MAX_CYCLES_CAP` = 1,000,000 cycles, whatever the plan asks for. A runaway program such as `L: INC A / SJMP L` SHALL finish in well under a second.
5. THE SYSTEM SHALL record at most 20,000 port writes (with port, value and cycle, from `cpu.onPortWrite`) and at most 10,000 serial bytes.
6. WHEN the CPU stops for a reason other than the budget (`SelfLoop`, `IllegalOpcode`), THE SYSTEM SHALL end the run at once, because a parked program cannot react to anything.
7. THE run SHALL be deterministic: the same source and plan give an identical result. No `Math.random`, no wall-clock time.

### Requirement 3: Scripted environment

**User Story:** As a content author, I want to press buttons and type text at exact moments, so that I can test programs that react to the outside world.

#### Acceptance Criteria
1. WHEN the plan has a `pinScript` of `{ atCycle, port, value }` events, THE SYSTEM SHALL apply each event with `cpu.setPortPins(port, value)` at its cycle (events are sorted by `atCycle`), by running in slices that end at the next event.
2. WHEN the plan has `serialInput`, THE SYSTEM SHALL deliver the characters one at a time with `cpu.serialRx()`, and only when the program is ready: SCON.REN is 1 and SCON.RI is 0. While input is pending the runner SHALL run in slices of 100 cycles.
3. WHEN the program never reads the pending input, THE SYSTEM SHALL still stop at the cycle cap and SHALL NOT hang. (`tests/lessons/runner.test.ts`)

### Requirement 4: Checking and friendly messages

**User Story:** As a learner, I want to be told what went wrong in words I understand, so that I can fix it without help.

#### Acceptance Criteria
1. WHEN `checkLesson(lesson, source)` is called and assembly fails, THE SYSTEM SHALL return `pass: false` and a message of the form "The spirits cannot read line N: <assembler message>. Fix it and press Check again.", plus `details` with every error as `line N: message`.
2. WHEN assembly succeeds, THE SYSTEM SHALL call `lesson.check(result)` and return its `CheckResult`.
3. WHEN `lesson.check` throws, THE SYSTEM SHALL return `pass: false` with a message starting "The spirits stumbled while judging".
4. FOR each lesson, the `check` SHALL give a message that fits the common wrong attempts, including:
   - `lantern`: P1 still FFh (pins start high), P1 = 00h, or any other value;
   - `souls`: cell still empty, or wrong number;
   - `bones`: P2 untouched (FFh), only the first number (25), or any other sum;
   - `flicker`: no toggle, or fewer than 5 toggles (the count is named);
   - `speak`: no output, or a different word (shown with non-printable bytes replaced by `?`);
   - `doorbell`: lamp lit before the press, lamp inverted (lit before, dark after), or lamp not lit after the press;
   - `echo`: no output, unchanged lower case, or other text;
   - `heartbeat`: fewer than 4 toggles, toggles faster than 1000 cycles apart, or uneven spacing (the gaps are listed in `details`).
5. WHEN a check passes, THE message SHALL be a short congratulation in the story's voice.

### Requirement 5: Lesson quality gate (tested for every lesson)

**User Story:** As the maintainer, I want an automatic guarantee that each lesson can be solved, can be failed, and fails helpfully, so that I can edit lessons safely.

#### Acceptance Criteria
1. FOR each lesson, `checkLesson(lesson, lesson.solution)` SHALL pass.
2. FOR each lesson, the `starter` SHALL assemble without errors and `checkLesson(lesson, lesson.starter)` SHALL fail with a message longer than 10 characters.
3. FOR each lesson, an empty program (`ORG 0000h / SJMP $ / END`) SHALL fail.
4. FOR each lesson, a program with a syntax error on line 1 SHALL fail with a message that mentions "line 1".
5. THE catalogue SHALL have between 6 and 8 lessons, unique ids, 2 to 4 hints each, and a story longer than 20 characters.
6. These are covered by `tests/lessons/lessons.test.ts`, which runs 4 tests per lesson.

### Requirement 6: Lesson picker and progress

**User Story:** As a learner, I want to see which lessons I have solved and pick up where I left off, so that I stay motivated.

#### Acceptance Criteria
1. WHEN the user presses "Lessons", THE SYSTEM SHALL open a dialog that lists the lessons in order, each with a number or a check mark, its title and its goal, and a line "N of 8 lessons solved".
2. WHEN a lesson passes, THE SYSTEM SHALL add its id to the list stored in `localStorage` under `gits.lessons.passed` (a JSON array of ids).
3. WHEN a lesson is started, THE SYSTEM SHALL load the learner's draft from `gits.lessons.draft.<id>` if there is one, otherwise the starter code.
4. WHEN the user presses Check, closes the editor, or assembles a lesson program, THE SYSTEM SHALL save the editor text as the draft of the active lesson.
5. WHEN `localStorage` is unavailable or contains invalid JSON, THE SYSTEM SHALL behave as if no progress was saved, and SHALL NOT throw. (`store.get`/`store.set` in `src/main.ts` swallow storage errors; `passed()` catches JSON errors.)
6. THE SYSTEM SHALL list each lesson button with an `aria-label` such as "Lesson 3: Add the bones (done)".

### Requirement 7: Editor integration

**User Story:** As a learner, I want the lesson text, hints and result right next to the code, so that I do not have to switch windows.

#### Acceptance Criteria
1. WHEN a lesson starts, THE SYSTEM SHALL open the code editor with the lesson box visible: title ("Lesson N of 8: ..."), story, goal, concept, a hint button, "Start over", "Check", and a result area.
2. WHEN the user presses the hint button, THE SYSTEM SHALL reveal the next hint (one at a time), update the button label with the number left, and disable it when none are left.
3. WHEN the user presses "Check", THE SYSTEM SHALL run `checkLesson` on the editor text and show the message in the result area, styled as pass or fail, with up to six detail lines.
4. WHEN the check passes, THE SYSTEM SHALL mark the lesson as solved, announce it in the status line, show "Next lesson" unless it is the last one, and load the program into the emulator so the learner can watch it run.
5. WHEN the user presses "Start over", THE SYSTEM SHALL restore the starter code and store it as the draft.
6. WHEN the user presses "Next lesson", THE SYSTEM SHALL start the following lesson.
7. WHEN the user presses "Write code" while a lesson is active, THE SYSTEM SHALL save the draft, leave lesson mode (hide the lesson box, heading back to "Write your own code") and show the saved "My program", or the generic starter when there is none.
8. WHEN a lesson program is loaded, THE SYSTEM SHALL NOT overwrite the saved "My program" and SHALL show "Lesson: <title>. <goal>" in the example blurb.
9. WHEN an assembly error is shown in the editor, THE SYSTEM SHALL let the user click the error to select that line.

### Requirement 8: Purity

**User Story:** As the maintainer, I want the lesson engine testable in Node.

#### Acceptance Criteria
1. THE modules in `src/lessons/` SHALL import only from `src/asm/assembler.ts` and `src/core/index.ts` and SHALL NOT use the DOM, `localStorage`, timers or `fetch`.
2. THE UI module SHALL receive its storage, editor and emulator access through a `LessonsUiDeps` object, so that it can be replaced in tests.
3. Property (open, see tasks): `runLesson` is deterministic and bounded for any source text.
