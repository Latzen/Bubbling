// Bestwerte und Statistik bleiben im Browser (localStorage).
import type { Mode, RunResult } from './game/engine';

export interface SaveData {
  muted: boolean;
  highscores: Record<Mode, number>;
  daily: { date: string; best: number };
  stats: { games: number; sequences: number; perfect: number; bestCombo: number; seconds: number };
}

const KEY = 'bubbling.v2';

const empty = (): SaveData => ({
  muted: false,
  highscores: { adventure: 0, memory: 0, daily: 0, classic: 0 },
  daily: { date: '', best: 0 },
  stats: { games: 0, sequences: 0, perfect: 0, bestCombo: 0, seconds: 0 },
});

export function load(): SaveData {
  const base = empty();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SaveData>;
    return {
      muted: saved.muted ?? base.muted,
      highscores: { ...base.highscores, ...saved.highscores },
      daily: { ...base.daily, ...saved.daily },
      stats: { ...base.stats, ...saved.stats },
    };
  } catch {
    return base;
  }
}

export function save(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Privater Modus oder gesperrter Speicher: dann eben ohne Speichern.
  }
}

/** Löscht Bestwerte und Statistik, die Toneinstellung bleibt. */
export function reset(data: SaveData): SaveData {
  const fresh = { ...empty(), muted: data.muted };
  save(fresh);
  return fresh;
}

/** Verbucht einen Spieldurchgang und meldet, ob es ein neuer Bestwert war. */
export function record(data: SaveData, result: RunResult, dailyKey: string): boolean {
  const s = data.stats;
  s.games++;
  s.sequences += result.sequences;
  s.perfect += result.perfect;
  s.bestCombo = Math.max(s.bestCombo, result.bestCombo);
  s.seconds += result.seconds;

  if (result.mode === 'daily') {
    if (data.daily.date !== dailyKey) data.daily = { date: dailyKey, best: 0 };
    data.daily.best = Math.max(data.daily.best, result.score);
  }
  const isBest = result.score > data.highscores[result.mode];
  if (isBest) data.highscores[result.mode] = result.score;
  save(data);
  return isBest;
}
