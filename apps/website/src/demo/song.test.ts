import { expect, test } from 'vitest';
import { songById } from './song.ts';

test('Greensleeves is sung on its own melody, verse and refrain in about thirty seconds', () => {
  const song = songById('greensleeves');
  const onsets = new Set(song.tune?.melody.map(note => note.start));
  const words = song.lines.flatMap(line => line.words);
  expect(song.lines).toHaveLength(8);
  expect(words.every(word => onsets.has(word.start))).toBe(true);
  expect(song.lines.every((line, index) => line.time === line.words[0]?.start && line.end === (song.lines[index + 1]?.time ?? song.duration))).toBe(true);
  expect(song.duration).toBeGreaterThan(28);
  expect(song.duration).toBeLessThan(32);
});
