// Vite entry point. Wires the UI to the core; see .kiro/specs/retro-ui.
import './ui/theme.css';
import { assemble } from './asm/assembler';
import { UiController } from './ui/controller';
import { loadExamples } from './ui/examples';
import { SPEEDS } from './ui/format';
import type { Panel } from './ui/panel';
import { CodePanel, type ProgramSources } from './ui/panels/code';
import { ConsolePanel } from './ui/panels/console';
import {
  BanksPanel, PortsPanel, RamPanel, RegistersPanel, SfrPanel, TimersPanel,
} from './ui/panels/inspectors';
import { ChipPanel } from './ui/panels/chip';
import { NarratorPanel } from './ui/panels/narrator';
import { BoardPanel } from './ui/panels/board';
import { setupLessons } from './ui/lessonsUi';
import { setupGhost } from './ui/ghostUi';
import { setupDemoOverlay } from './ui/demoOverlay';

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

/** localStorage can throw (private mode, blocked cookies): treat it as optional. */
const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  },
};

const breakpoints = new Set<number>();
let controller: UiController | undefined;
const ctl = (): UiController => {
  if (!controller) throw new Error('controller not ready');
  return controller;
};

const code = new CodePanel(() => ctl().cpu, breakpoints, () => ctl().refresh());
const consolePanel = new ConsolePanel((bytes, label) => ctl().sendRx(bytes, label));
const ports = new PortsPanel((port, value) => ctl().applyPins(port, value));
const narrator = new NarratorPanel();

const chip = new ChipPanel(ports, (port, value) => ctl().applyPins(port, value));
const boardPanel = new BoardPanel(
  ports,
  (port, value) => ctl().applyPins(port, value),
  () => ctl().crystalHz,
  () => ctl().isRunning,
);

const mounts: [string, Panel][] = [
  ['narrator', narrator],
  ['area-code', code],
  ['area-regs', new RegistersPanel()],
  ['area-chip', chip],
  ['area-board', boardPanel],
  ['area-ports', ports],
  ['area-banks', new BanksPanel()],
  ['area-timers', new TimersPanel()],
  ['area-ram', new RamPanel()],
  ['area-sfr', new SfrPanel()],
  ['area-console', consolePanel],
];
for (const [id, panel] of mounts) panel.mount(byId(id));

const runButton = byId<HTMLButtonElement>('btn-run');
controller = new UiController(
  {
    panels: mounts.map(([, p]) => p),
    console: consolePanel,
    code,
    ports,
    status: byId('status'),
    time: byId('time'),
    runButton,
  },
  breakpoints,
);
const ui = controller;
ui.onCpu((cpu) => boardPanel.attach(cpu));

// --- examples -------------------------------------------------------------
const examples = loadExamples();
const select = byId<HTMLSelectElement>('example-select');
const blurb = byId('example-blurb');
for (const ex of examples) select.append(new Option(ex.title, ex.id));

/** Assembly source of whatever is loaded now (used by "Start from the current example"). */
let currentAsm = '';
const MINE_ID = 'mine';
const STORAGE_KEY = 'gits.mycode';

function loadExample(id: string): void {
  if (id === MINE_ID) {
    const saved = store.get(STORAGE_KEY);
    if (saved) assembleAndLoad(saved, false);
    return;
  }
  const ex = examples.find((e) => e.id === id);
  if (!ex) return;
  blurb.textContent = ex.story;
  currentAsm = ex.asm;
  const sources: ProgramSources = { asm: ex.asm, c: ex.c, listing: ex.listing };
  ui.loadProgram(ex.hex, sources);
}
select.addEventListener('change', () => loadExample(select.value));

// --- HEX upload / paste ---------------------------------------------------
const noSources: ProgramSources = { asm: null, c: null, listing: [] };
const fileInput = byId<HTMLInputElement>('file-hex');
byId('btn-upload').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  if (ui.loadProgram(await file.text(), noSources)) blurb.textContent = `Loaded ${file.name}`;
  fileInput.value = '';
});

const pasteDialog = byId<HTMLDialogElement>('paste-dialog');
const pasteText = byId<HTMLTextAreaElement>('paste-text');
byId('btn-paste').addEventListener('click', () => pasteDialog.showModal());
pasteDialog.addEventListener('close', () => {
  if (pasteDialog.returnValue === 'load' && pasteText.value.trim() !== '') {
    if (ui.loadProgram(pasteText.value, noSources)) blurb.textContent = 'Loaded pasted HEX';
  }
  pasteDialog.returnValue = '';
});

// --- "Write code": the in-browser assembler -------------------------------
const STARTER = `; My first haunting. Edit me, then press "Assemble & Load".
; Lines starting with ; are comments. Port P2 has eight pins.

        ORG   0000h
START:  MOV   A,#00h         ; A = 0
LOOP:   MOV   P2,A           ; show A on the pins of port P2
        INC   A              ; A = A + 1
        ACALL DELAY          ; wait a little
        SJMP  LOOP           ; do it again, forever

DELAY:  MOV   R7,#0FFh       ; count down from 255, twice nested
D1:     MOV   R6,#0FFh
D2:     DJNZ  R6,D2
        DJNZ  R7,D1
        RET
        END
`;

const editorDialog = byId<HTMLDialogElement>('editor-dialog');
const editorText = byId<HTMLTextAreaElement>('editor-text');
const editorErrors = byId('editor-errors');
const downloadButton = byId<HTMLButtonElement>('editor-download');
let lastHex = '';

function showErrors(errors: { line: number; message: string }[]): void {
  editorErrors.replaceChildren();
  for (const e of errors) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'editor-error';
    button.textContent = `Line ${e.line}: ${e.message}`;
    button.addEventListener('click', () => {
      const lines = editorText.value.split('\n');
      const start = lines.slice(0, e.line - 1).reduce((n, l) => n + l.length + 1, 0);
      editorText.focus();
      editorText.setSelectionRange(start, start + (lines[e.line - 1]?.length ?? 0));
    });
    item.append(button);
    editorErrors.append(item);
  }
}

/** Assemble `source`; on success load it into the CPU. Returns true when it worked. */
function assembleAndLoad(source: string, fromEditor: boolean): boolean {
  const result = assemble(source);
  if (!result.ok) {
    showErrors(result.errors);
    const first = result.errors[0];
    if (!fromEditor && first) consolePanel.curse(`Line ${first.line}: ${first.message}`);
    return false;
  }
  showErrors([]);
  lastHex = result.hex;
  downloadButton.hidden = false;
  currentAsm = source;
  const lesson = lessonsUi?.active ?? null;
  if (lesson) {
    // Lesson code is kept as the lesson draft; it does not replace "My program".
    lessonsUi?.saveDraft();
    blurb.textContent = `Lesson: ${lesson.title}. ${lesson.goal}`;
  } else {
    store.set(STORAGE_KEY, source);
    if (![...select.options].some((o) => o.value === MINE_ID)) select.append(new Option('\u2605 My program', MINE_ID));
    select.value = MINE_ID;
    blurb.textContent = 'Your own spirit: the program you wrote.';
  }
  ui.loadProgram(result.hex, {
    asm: source,
    c: null,
    listing: result.listing.filter((l) => l.bytes.length > 0).map((l) => ({ line: l.line, addr: l.addr })),
  });
  return true;
}

function openEditor(text: string): void {
  editorText.value = text;
  showErrors([]);
  if (!editorDialog.open) editorDialog.showModal();
  editorText.focus();
}

// --- lessons --------------------------------------------------------------
const lessonsUi = setupLessons({
  openEditor,
  editorText: () => editorText.value,
  assembleAndLoad: (source) => assembleAndLoad(source, true),
  announce: (text) => {
    const status = byId('status');
    status.textContent = text;
    status.dataset['kind'] = 'rest';
  },
  store,
});

byId('btn-write').addEventListener('click', () => {
  const wasLesson = lessonsUi.active !== null;
  if (wasLesson) lessonsUi.saveDraft();
  lessonsUi.exitLesson();
  openEditor(wasLesson || editorText.value === '' ? (store.get(STORAGE_KEY) ?? STARTER) : editorText.value);
});
byId('editor-close').addEventListener('click', () => {
  lessonsUi.saveDraft();
  editorDialog.close();
});
byId('editor-run').addEventListener('click', () => {
  if (assembleAndLoad(editorText.value, true)) editorDialog.close();
});
byId('editor-template').addEventListener('click', () => {
  if (currentAsm !== '') editorText.value = currentAsm;
  showErrors([]);
});
downloadButton.addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([lastHex], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'program.hex';
  link.click();
  URL.revokeObjectURL(url);
});
editorText.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  event.preventDefault();
  const { selectionStart: s, selectionEnd: e, value } = editorText;
  editorText.value = value.slice(0, s) + '        ' + value.slice(e);
  editorText.setSelectionRange(s + 8, s + 8);
});

// --- the Ghost (AI helper with offline fallback) ---------------------------
setupGhost({
  controller: () => ui,
  source: () => currentAsm,
  serialOut: () => consolePanel.recentText(),
});

// --- demo video captions (only with ?demo in the URL) ----------------------
setupDemoOverlay(window.location.search);

// --- run controls ---------------------------------------------------------
byId('btn-step').addEventListener('click', () => ui.step());
runButton.addEventListener('click', () => ui.toggleRun());
byId('btn-reset').addEventListener('click', () => ui.reset());

const speedSelect = byId<HTMLSelectElement>('speed-select');
for (const s of SPEEDS) speedSelect.append(new Option(s.label, s.id, false, s.id === 'real'));
speedSelect.addEventListener('change', () => ui.setSpeed(speedSelect.value));
byId<HTMLSelectElement>('crystal-select').addEventListener('change', (e) =>
  ui.setCrystalMhz(Number((e.target as HTMLSelectElement).value)),
);
byId<HTMLInputElement>('chk-clear').addEventListener('change', (e) => {
  ui.clearOnReset = (e.target as HTMLInputElement).checked;
});

// --- reduced motion: OS preference plus in-app toggle ---------------------
const motion = byId<HTMLInputElement>('chk-motion');
const applyMotion = (): void => {
  document.body.classList.toggle('reduce-motion', motion.checked);
};
motion.checked = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
motion.addEventListener('change', applyMotion);
applyMotion();

// --- welcome guide --------------------------------------------------------
const welcome = byId('welcome');
const WELCOME_KEY = 'gits.welcome.seen';
welcome.hidden = store.get(WELCOME_KEY) === '1';
byId('welcome-close').addEventListener('click', () => {
  welcome.hidden = true;
  store.set(WELCOME_KEY, '1');
});
byId('btn-help').addEventListener('click', () => {
  welcome.hidden = !welcome.hidden;
});

// --- keyboard -------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  if (event.key === 'F10') {
    event.preventDefault();
    ui.step();
  } else if (event.key === 'F5' && event.shiftKey) {
    event.preventDefault();
    ui.reset();
  } else if (event.key === 'F5') {
    event.preventDefault();
    ui.toggleRun();
  } else if (event.key === 'F9') {
    event.preventDefault();
    ui.toggleBreakpointAtTarget();
  }
});

if (examples[0]) {
  select.value = examples[0].id;
  loadExample(examples[0].id);
}
