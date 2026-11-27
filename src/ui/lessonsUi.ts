// Lessons UI: the lesson picker dialog and the lesson box inside the code editor.
// The checking itself is done by src/lessons (pure, tested).

import { checkLesson, lessons, type Lesson } from '../lessons/index';
import { el } from './dom';

export interface LessonsUiDeps {
  /** Open the code editor with this text. */
  openEditor(text: string): void;
  /** Current editor text. */
  editorText(): string;
  /** Load the program into the emulator so the user can watch it (returns false on assembly errors). */
  assembleAndLoad(source: string): boolean;
  /** Short message in the status line. */
  announce(text: string): void;
  store: { get(key: string): string | null; set(key: string, value: string): void };
}

const PASSED_KEY = 'gits.lessons.passed';
const draftKey = (id: string): string => `gits.lessons.draft.${id}`;

export interface LessonsUi {
  /** The lesson currently shown in the editor, or null in free-coding mode. */
  readonly active: Lesson | null;
  /** Leave lesson mode (the editor becomes a plain editor again). */
  exitLesson(): void;
  /** Save the editor text as the draft of the active lesson. */
  saveDraft(): void;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

export function setupLessons(deps: LessonsUiDeps): LessonsUi {
  const dialog = byId<HTMLDialogElement>('lessons-dialog');
  const list = byId('lessons-list');
  const progress = byId('lessons-progress');
  const box = byId('editor-lesson');
  const title = byId('lesson-title');
  const story = byId('lesson-story');
  const goal = byId('lesson-goal');
  const concept = byId('lesson-concept');
  const hints = byId('lesson-hints');
  const result = byId('lesson-result');
  const hintButton = byId<HTMLButtonElement>('lesson-hint');
  const checkButton = byId<HTMLButtonElement>('lesson-check');
  const resetButton = byId<HTMLButtonElement>('lesson-reset');
  const nextButton = byId<HTMLButtonElement>('lesson-next');
  const editorHeading = byId('editor-heading');

  let active: Lesson | null = null;
  let hintsShown = 0;

  const passed = (): Set<string> => {
    try {
      const raw = deps.store.get(PASSED_KEY);
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  };
  const markPassed = (id: string): void => {
    const set = passed();
    set.add(id);
    deps.store.set(PASSED_KEY, JSON.stringify([...set]));
  };

  const renderList = (): void => {
    const done = passed();
    list.replaceChildren();
    lessons.forEach((lesson, i) => {
      const item = el('li');
      const button = el('button', 'lesson-item');
      button.type = 'button';
      const mark = el('span', done.has(lesson.id) ? 'lesson-mark done' : 'lesson-mark', done.has(lesson.id) ? '\u2714' : String(i + 1));
      const text = el('span', 'lesson-text');
      text.append(el('strong', undefined, lesson.title), el('span', 'legend', lesson.goal));
      button.append(mark, text);
      button.setAttribute('aria-label', `Lesson ${i + 1}: ${lesson.title}${done.has(lesson.id) ? ' (done)' : ''}`);
      button.addEventListener('click', () => {
        dialog.close();
        start(lesson);
      });
      item.append(button);
      list.append(item);
    });
    progress.textContent = `${done.size} of ${lessons.length} lessons solved`;
  };

  const showResult = (kind: 'pass' | 'fail' | 'info', message: string, details?: string[]): void => {
    result.className = `lesson-result ${kind}`;
    result.replaceChildren(el('p', undefined, message));
    if (details && details.length > 0) {
      const ul = el('ul');
      for (const d of details.slice(0, 6)) ul.append(el('li', undefined, d));
      result.append(ul);
    }
  };

  const start = (lesson: Lesson): void => {
    active = lesson;
    hintsShown = 0;
    const index = lessons.indexOf(lesson);
    title.textContent = `Lesson ${index + 1} of ${lessons.length}: ${lesson.title}`;
    story.textContent = lesson.story;
    goal.textContent = lesson.goal;
    concept.textContent = lesson.concept;
    hints.replaceChildren();
    hintButton.disabled = false;
    hintButton.textContent = `Show a hint (${lesson.hints.length})`;
    nextButton.hidden = true;
    showResult('info', 'Edit the code, then press Check. You can also press Assemble & Load to watch it run.');
    box.hidden = false;
    editorHeading.textContent = 'Lesson';
    deps.openEditor(deps.store.get(draftKey(lesson.id)) ?? lesson.starter);
  };

  hintButton.addEventListener('click', () => {
    if (!active || hintsShown >= active.hints.length) return;
    hints.append(el('li', undefined, active.hints[hintsShown]!));
    hintsShown++;
    const left = active.hints.length - hintsShown;
    hintButton.textContent = left > 0 ? `Another hint (${left})` : 'No more hints';
    hintButton.disabled = left === 0;
  });

  checkButton.addEventListener('click', () => {
    if (!active) return;
    const source = deps.editorText();
    deps.store.set(draftKey(active.id), source);
    const r = checkLesson(active, source);
    if (r.pass) {
      markPassed(active.id);
      showResult('pass', `\u2714 ${r.message}`, r.details);
      deps.announce(`Lesson solved: ${active.title}`);
      const next = lessons[lessons.indexOf(active) + 1];
      nextButton.hidden = next === undefined;
      deps.assembleAndLoad(source);
    } else {
      showResult('fail', `\u2620 ${r.message}`, r.details);
    }
    renderList();
  });

  resetButton.addEventListener('click', () => {
    if (!active) return;
    deps.openEditor(active.starter);
    deps.store.set(draftKey(active.id), active.starter);
    showResult('info', 'Back to the starting code.');
  });

  nextButton.addEventListener('click', () => {
    if (!active) return;
    const next = lessons[lessons.indexOf(active) + 1];
    if (next) start(next);
  });

  byId('btn-lessons').addEventListener('click', () => {
    renderList();
    dialog.showModal();
  });
  byId('lessons-close').addEventListener('click', () => dialog.close());

  return {
    get active() {
      return active;
    },
    exitLesson() {
      active = null;
      box.hidden = true;
      editorHeading.textContent = 'Write your own code';
    },
    saveDraft() {
      if (active) deps.store.set(draftKey(active.id), deps.editorText());
    },
  };
}
