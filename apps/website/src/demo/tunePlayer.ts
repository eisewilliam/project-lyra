import type { Tune, TuneNote } from './tune.ts';

export interface TunePlayer {
  // Starts playing from `time` in the song and resolves with how long until
  // that moment is heard, so the visuals can wait for the sound.
  start: (time: number) => Promise<number>;
  stop: () => void;
  setMuted: (muted: boolean) => void;
  close: () => void;
}

interface Voice {
  level: number;
  brightness: number;
  ring: number;
}

const melodyVoice: Voice = { level: 0.2, brightness: 3400, ring: 1.7 };
const bassVoice: Voice = { level: 0.15, brightness: 900, ring: 1.9 };
const toneVoice: Voice = { level: 0.055, brightness: 2000, ring: 1.4 };

interface Event {
  note: TuneNote;
  voice: Voice;
}

const LEAD = 0.08;
const LOOKAHEAD = 0.2;

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// A soft plucked string: triangle with a quiet octave, darkening as it fades.
function pluck(context: AudioContext, output: AudioNode, { note, voice }: Event, at: number) {
  const length = Math.max(0.5, note.duration * voice.ring);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(voice.brightness, at);
  filter.frequency.exponentialRampToValueAtTime(voice.brightness * 0.35, at + length);
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(voice.level, at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
  filter.connect(envelope).connect(output);
  const octave = context.createGain();
  octave.gain.value = 0.16;
  octave.connect(filter);
  for (const [type, multiple, target] of [['triangle', 1, filter], ['sine', 2, octave]] as const) {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.value = hertz(note.midi) * multiple;
    oscillator.connect(target);
    oscillator.start(at);
    oscillator.stop(at + length + 0.05);
  }
}

// A short generated room, so the plucks don't sound dry.
function room(context: AudioContext) {
  const seconds = 2.2;
  const impulse = context.createBuffer(2, Math.round(context.sampleRate * seconds), context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2.6;
  }
  const convolver = context.createConvolver();
  convolver.buffer = impulse;
  return convolver;
}

export function createTunePlayer(tune: Tune, muted = false): TunePlayer {
  const events: Event[] = [
    ...tune.melody.map(note => ({ note, voice: melodyVoice })),
    ...tune.accompaniment.map((note, index) => ({ note, voice: index % 3 === 0 ? bassVoice : toneVoice })),
  ].sort((a, b) => a.note.start - b.note.start);
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let run: GainNode | null = null;
  let timer = 0;
  let generation = 0;
  let quiet = muted;

  // Created on the first start, which comes from a click, so browsers allow sound.
  const ready = () => {
    if (context) return context;
    if (typeof AudioContext === 'undefined') return null;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = quiet ? 0 : 1;
    const dry = context.createGain();
    dry.gain.value = 0.85;
    const wet = context.createGain();
    wet.gain.value = 0.22;
    const limiter = context.createDynamicsCompressor();
    master.connect(dry).connect(limiter);
    master.connect(room(context)).connect(wet).connect(limiter);
    limiter.connect(context.destination);
    return context;
  };

  const stop = () => {
    generation++;
    window.clearInterval(timer);
    const ending = run;
    run = null;
    if (!ending || !context) return;
    ending.gain.setTargetAtTime(0, context.currentTime, 0.02);
    window.setTimeout(() => ending.disconnect(), 300);
  };

  return {
    async start(time) {
      stop();
      const current = generation;
      const audio = ready();
      if (!audio || !master) return 0;
      if (audio.state !== 'running') await audio.resume().catch(() => undefined);
      if (current !== generation || audio.state !== 'running') return 0;
      const output = audio.createGain();
      output.connect(master);
      run = output;
      const origin = audio.currentTime + LEAD - time;
      let next = events.findIndex(event => event.note.start >= time);
      if (next < 0) next = events.length;
      const schedule = () => {
        while (next < events.length && origin + events[next]!.note.start < audio.currentTime + LOOKAHEAD) {
          pluck(audio, output, events[next]!, origin + events[next]!.note.start);
          next++;
        }
        if (next >= events.length) window.clearInterval(timer);
      };
      schedule();
      timer = window.setInterval(schedule, 25);
      return LEAD + (audio.outputLatency || audio.baseLatency || 0);
    },
    stop,
    setMuted(value) {
      quiet = value;
      if (context && master) master.gain.setTargetAtTime(value ? 0 : 1, context.currentTime, 0.03);
    },
    close() {
      stop();
      void context?.close();
      context = null;
    },
  };
}
