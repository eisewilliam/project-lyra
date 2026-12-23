// A tune the demo can play in the browser: melody and accompaniment as note
// data, with each lyric word attached to the notes it is sung on, so the
// word timings come from the music rather than the other way round.

export interface TuneNote {
  midi: number;
  start: number;
  duration: number;
}

export interface Tune {
  duration: number;
  melody: TuneNote[];
  accompaniment: TuneNote[];
  // Per lyric line, how many melody notes each word takes.
  words: number[][];
}

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function midi(name: string) {
  const match = /^([A-G])(#?)(\d)$/.exec(name);
  if (!match) throw new Error('Unknown note: ' + name);
  return 12 * (Number(match[3]) + 1) + SEMITONES[match[1]!]! + (match[2] ? 1 : 0);
}

// Chord tones: a bass root, then two upper tones picked like a lute.
const CHORDS: Record<string, [bass: string, first: string, second: string]> = {
  Em: ['E2', 'G3', 'B3'],
  D: ['D3', 'F#3', 'A3'],
  C: ['C3', 'E3', 'G3'],
  B7: ['B2', 'D#3', 'A3'],
  G: ['G2', 'B3', 'D4'],
};

interface TuneSource {
  eighth: number;
  pickup: number;
  melody: string;
  chords: string;
  words: number[][];
}

// `melody` is "pitch:eighths" tokens; bars are only for reading. `chords` has
// one chord per dotted quarter after the pickup, picked bass-tone-tone.
function tune({ eighth, pickup, melody, chords, words }: TuneSource): Tune {
  let cursor = 0;
  const notes = melody.split(/\s+/).filter(token => token && token !== '|').map(token => {
    const [name, length] = token.split(':');
    const note = { midi: midi(name!), start: cursor * eighth, duration: Number(length) * eighth };
    cursor += Number(length);
    return note;
  });
  const accompaniment = chords.split(/\s+/).filter(Boolean).flatMap((chord, index) => {
    const tones = CHORDS[chord];
    if (!tones) throw new Error('Unknown chord: ' + chord);
    const start = (pickup + index * 3) * eighth;
    return tones.map((tone, step) => ({ midi: midi(tone), start: start + step * eighth, duration: (3 - step) * eighth }));
  });
  const sung = words.flat().reduce((sum, count) => sum + count, 0);
  if (sung !== notes.length) throw new Error(`Lyrics take ${sung} notes but the melody has ${notes.length}`);
  return { duration: cursor * eighth, melody: notes, accompaniment, words };
}

// Greensleeves, traditional English, 16th century, in E minor: the verse and
// refrain, about thirty seconds. Notes follow a public-domain transcription.
export const greensleevesTune = tune({
  eighth: 0.31,
  pickup: 1,
  melody: `E4:1
    | G4:2 A4:1 | B4:1.5 C5:.5 B4:1 | A4:2 F#4:1 | D4:1.5 E4:.5 F#4:1 | G4:2 E4:1 | E4:1.5 D#4:.5 E4:1 | F#4:2 D#4:1 | B3:2 E4:1
    | G4:2 A4:1 | B4:1.5 C5:.5 B4:1 | A4:2 F#4:1 | D4:1.5 E4:.5 F#4:1 | G4:1.5 F#4:.5 E4:1 | D#4:2 D#4:1 | E4:3 | E4:3
    | D5:3 | D5:1.5 C#5:.5 B4:1 | A4:2 F#4:1 | D4:1.5 E4:.5 F#4:1 | G4:2 E4:1 | E4:1.5 D#4:.5 E4:1 | F#4:2 D#4:1 | B3:3
    | D5:3 | D5:1.5 C#5:.5 B4:1 | A4:2 F#4:1 | D4:1.5 E4:.5 F#4:1 | G4:1.5 F#4:.5 E4:1 | D#4:2 D#4:1 | E4:3 | E4:3`,
  chords: `Em Em D D C C B7 B7  Em Em D D C B7 Em Em  G G D D Em Em B7 B7  G G D D C B7 Em Em`,
  words: [
    [2, 1, 2, 1, 1, 1, 2],
    [1, 1, 1, 2, 4],
    [1, 1, 1, 2, 1, 1, 1, 2],
    [3, 1, 1, 3],
    [3, 1, 1, 1, 2],
    [2, 1, 3, 3],
    [2, 1, 1, 1, 1, 2],
    [1, 1, 1, 1, 2, 2],
  ],
});
