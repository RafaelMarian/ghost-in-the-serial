import { describe, expect, it } from 'vitest';
import { checkLesson, lessons, runLesson } from '../../src/lessons/index';

describe('lesson catalogue', () => {
  it('has 6-8 well-formed lessons with unique ids', () => {
    expect(lessons.length).toBeGreaterThanOrEqual(6);
    expect(new Set(lessons.map((l) => l.id)).size).toBe(lessons.length);
    for (const l of lessons) {
      expect(l.hints.length, l.id).toBeGreaterThanOrEqual(2);
      expect(l.hints.length, l.id).toBeLessThanOrEqual(4);
      expect(l.story.length, l.id).toBeGreaterThan(20);
    }
  });
});

describe.each(lessons)('lesson $id', (lesson) => {
  it('solution passes', () => {
    const r = checkLesson(lesson, lesson.solution);
    expect(r.message).toBeTruthy();
    expect(r, r.message).toMatchObject({ pass: true });
  });

  it('starter assembles but fails with a helpful message', () => {
    expect(runLesson(lesson.starter, lesson.run).assembled.ok).toBe(true);
    const r = checkLesson(lesson, lesson.starter);
    expect(r.pass, r.message).toBe(false);
    expect(r.message.length).toBeGreaterThan(10);
  });

  it('empty program (SJMP $) fails', () => {
    const r = checkLesson(lesson, '        ORG 0000h\n        SJMP $\n        END\n');
    expect(r.pass, r.message).toBe(false);
  });

  it('syntax error fails and names the line', () => {
    const r = checkLesson(lesson, 'THIS IS NOT ASM\n' + lesson.solution);
    expect(r.pass).toBe(false);
    expect(r.message).toMatch(/line 1/);
  });
});
