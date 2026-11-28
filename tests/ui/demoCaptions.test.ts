import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { appCaptions, CAPTIONS, DEMO_LENGTH, parseDemoParam, toSrt } from '../../src/ui/demoCaptions';

describe('demo captions', () => {
  it('are in time order, inside the video length, and short enough to read', () => {
    CAPTIONS.forEach((c, i) => {
      if (i > 0) expect(c.at).toBeGreaterThan(CAPTIONS[i - 1]!.at);
      expect(c.at).toBeLessThan(DEMO_LENGTH);
      expect(c.text.length).toBeLessThanOrEqual(110);
    });
  });

  it('the overlay skips the captions that belong to the Kiro scene', () => {
    const app = appCaptions();
    expect(app.every((c) => c.scene === 'app')).toBe(true);
    expect(app.length).toBe(CAPTIONS.filter((c) => c.scene === 'app').length);
  });

  it('formats SubRip timestamps', () => {
    const srt = toSrt([{ at: 0, text: 'A', scene: 'app' }, { at: 61.5, text: 'B', scene: 'app' }], 3725);
    expect(srt).toBe(
      '1\r\n00:00:00,000 --> 00:01:01,500\r\nA\r\n\r\n2\r\n00:01:01,500 --> 01:02:05,000\r\nB\r\n',
    );
  });

  it('docs/demo-captions.srt is up to date (regenerate with npm run captions)', () => {
    // git may convert line endings on checkout, so compare without them
    const lf = (s: string): string => s.replace(/\r\n/g, '\n');
    expect(lf(readFileSync('docs/demo-captions.srt', 'utf8'))).toBe(lf(toSrt()));
  });

  it('reads the ?demo parameter', () => {
    expect(parseDemoParam('')).toBeNull();
    expect(parseDemoParam('?x=1')).toBeNull();
    expect(parseDemoParam('?demo')).toBe(-1);
    expect(parseDemoParam('?demo=')).toBe(-1);
    expect(parseDemoParam('?demo=5')).toBe(4);
    expect(parseDemoParam('?demo=0')).toBe(-1);
    expect(parseDemoParam('?demo=abc')).toBe(-1);
  });
});
