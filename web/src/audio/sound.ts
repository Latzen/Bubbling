// Alle Klänge werden mit der Web Audio API erzeugt, es gibt keine Audiodateien.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

/** Muss aus einer Nutzeraktion heraus aufgerufen werden, sonst bleibt der Browser stumm. */
export function unlockAudio(): void {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const limiter = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(limiter).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function setMuted(value: boolean): void {
  muted = value;
  if (master) master.gain.value = value ? 0 : 0.55;
}

export function suspendAudio(): void {
  void ctx?.suspend();
}

interface ToneOptions {
  type?: OscillatorType;
  to?: number;
  at?: number;
  duration?: number;
  volume?: number;
}

function tone(freq: number, { type = 'sine', to, at = 0, duration = 0.12, volume = 0.3 }: ToneOptions = {}): void {
  if (!ctx || !master || muted) return;
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function noise(at: number, duration: number, frequency: number, volume: number): void {
  if (!ctx || !master || muted) return;
  const start = ctx.currentTime + at;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(master);
  source.start(start);
}

// Pentatonische Tonleiter: klingt in jeder Reihenfolge harmonisch.
const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];
const note = (i: number) => SCALE[Math.min(Math.max(i, 0), SCALE.length - 1)];

export const sfx = {
  button: () => tone(520, { to: 780, duration: 0.09 }),
  /** Blubb, mit jeder Position in der Folge etwas höher. */
  tap: (order: number) => tone(note(order) * 0.6, { to: note(order), duration: 0.11, volume: 0.4 }),
  unmark: () => tone(480, { to: 260, duration: 0.1 }),
  solved(count: number, rating: 'perfect' | 'good' | 'slow', combo: number) {
    for (let i = 0; i < count; i++) {
      noise(i * 0.045 + 0.08, 0.05, 1800 + i * 250, 0.5);
      tone(300 + i * 60, { to: 900 + i * 90, at: i * 0.045 + 0.08, duration: 0.07, volume: 0.18 });
    }
    // Mit wachsender Combo steigt die Tonlage.
    const lift = 2 ** (Math.min(combo, 9) / 12);
    const chord = rating === 'perfect' ? [659, 880, 1319] : rating === 'good' ? [587, 784] : [440];
    chord.forEach((f, i) => tone(f * lift, { type: 'triangle', at: 0.1 + i * 0.07, duration: 0.3 }));
    if (combo >= 4) tone(2093 * lift, { at: 0.34, duration: 0.35, volume: 0.12 });
  },
  crack() {
    noise(0, 0.12, 4200, 0.9);
    tone(1900, { type: 'square', to: 900, duration: 0.07, volume: 0.1 });
  },
  clock: () => [1047, 1319, 1568].forEach((f, i) => tone(f, { at: 0.25 + i * 0.06, duration: 0.15 })),
  bomb() {
    noise(0, 0.45, 220, 2.4);
    tone(160, { type: 'sawtooth', to: 40, duration: 0.45, volume: 0.4 });
  },
  mistake() {
    tone(220, { type: 'sawtooth', to: 110, duration: 0.28, volume: 0.25 });
    tone(207, { type: 'square', to: 98, duration: 0.28, volume: 0.12 });
  },
  levelUp: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.09, duration: 0.25 })),
  tick: () => tone(1400, { type: 'square', duration: 0.04, volume: 0.08 }),
  gameOver: () => [523, 440, 349, 262].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.16, duration: 0.35 })),
  victory: () =>
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.11, duration: 0.3 })),
};
