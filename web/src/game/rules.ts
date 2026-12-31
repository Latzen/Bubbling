// Spielregeln und Levelkurve, übernommen aus der Android-Version
// (LevelDesigner.java, BubblingGameMaster.java, DifficultyProperties.java).

export type Shape = 'circle' | 'triangle' | 'square';

export type ColorId = 'red' | 'green' | 'blue' | 'yellow' | 'orange' | 'mint' | 'purple' | 'pink';

export interface Stage {
  /** Liegt die Punktzahl darüber, folgt die nächste Stufe. */
  pointLimit: number;
  /** Länge der Folge. */
  length: number;
  pointsFactor: number;
  /** Zeitbonus in Sekunden für eine perfekte Folge. */
  perfectBonus: number;
  /** Wer schneller ist, bekommt "Perfekt". */
  perfectMs: number;
  colors: ColorId[];
}

export interface Level {
  shapes: Shape[];
  suddenDeath?: boolean;
  stages: Stage[];
}

export const START_TIME = 60;
export const START_LIVES = 2;
export const POINTS_PER_SEQUENCE = 300;

// Combos: jede weitere perfekte Folge erhöht den Faktor, bis COMBO_MAX_STEPS erreicht ist.
export const COMBO_STEP = 0.25;
export const COMBO_MAX_STEPS = 8;
export const MISTAKE_PENALTY = 5;
export const LEVEL_UP_BONUS = 5;
/** So lange ist die Folge zu sehen, bevor die Formen erscheinen. */
export const PREVIEW_SECONDS = 0.5;

// Buchstabenkürzel, damit die Tabelle unten lesbar bleibt.
const CODES: Record<string, ColorId> = {
  r: 'red', g: 'green', b: 'blue', y: 'yellow', o: 'orange', m: 'mint', p: 'purple', k: 'pink',
};

export const TIMING = {
  2: { pointsFactor: 1.8, perfectBonus: 0.6, perfectMs: 800 },
  3: { pointsFactor: 2.2, perfectBonus: 1.1, perfectMs: 1280 },
  4: { pointsFactor: 2.7, perfectBonus: 1.7, perfectMs: 1750 },
  5: { pointsFactor: 3.2, perfectBonus: 2.2, perfectMs: 2250 },
  6: { pointsFactor: 3.7, perfectBonus: 2.8, perfectMs: 2750 },
} as const;

export function stage(
  pointLimit: number,
  length: keyof typeof TIMING,
  colors: string,
  override: Partial<Stage> = {},
): Stage {
  return { pointLimit, length, ...TIMING[length], colors: [...colors].map((c) => CODES[c]), ...override };
}

export const LEVELS: Level[] = [
  {
    shapes: ['circle'],
    stages: [
      stage(4500, 2, 'rgb'),
      stage(15000, 3, 'rgbyom'),
      stage(20000, 3, 'rgbpyom'),
      stage(29000, 4, 'rgbpyo'),
      stage(35000, 4, 'rgbpkyo'),
      stage(44000, 5, 'rgbpkyom'),
      stage(50000, 5, 'rgbpkyo'),
      stage(60000, 6, 'rgbpkyom'),
    ],
  },
  {
    shapes: ['triangle'],
    stages: [
      stage(65000, 3, 'rgbm', { pointsFactor: 2.4 }),
      stage(72000, 3, 'rgby', { pointsFactor: 2.4 }),
      stage(82000, 4, 'rgbpyo'),
      stage(90000, 5, 'rgbpyom'),
    ],
  },
  {
    shapes: ['circle', 'triangle'],
    stages: [
      stage(95000, 3, 'rgbm', { pointsFactor: 2.4 }),
      stage(100000, 3, 'rgbyo', { pointsFactor: 2.4 }),
      stage(105000, 3, 'rgbpyo', { pointsFactor: 2.4 }),
      stage(115000, 4, 'rgbpyom', { pointsFactor: 2.9, perfectBonus: 1.8 }),
      stage(125000, 4, 'rgbpyok', { pointsFactor: 2.9, perfectBonus: 1.8 }),
      stage(138000, 5, 'rgbpyok', { pointsFactor: 3.3, perfectBonus: 2.3 }),
      stage(150000, 6, 'rgbpyokm'),
    ],
  },
  {
    shapes: ['circle', 'triangle', 'square'],
    stages: [
      stage(160000, 3, 'rgbm', { pointsFactor: 2.4 }),
      stage(166000, 3, 'rgbyo', { pointsFactor: 2.4 }),
      stage(170000, 3, 'rgbpyo', { pointsFactor: 2.4 }),
      stage(178000, 4, 'rgbpyom', { pointsFactor: 2.9, perfectBonus: 1.8 }),
      stage(185000, 4, 'rgbpyok', { pointsFactor: 2.9, perfectBonus: 1.8 }),
      stage(190000, 5, 'rgbpyokm', { pointsFactor: 3.3, perfectBonus: 2.3 }),
      stage(200000, 6, 'rgbpyok'),
    ],
  },
  {
    shapes: ['circle', 'triangle', 'square'],
    suddenDeath: true,
    stages: [stage(Infinity, 6, 'rgbpyokm', { perfectBonus: 0 })],
  },
];

// ---------------------------------------------------------------- Welten

export type Special = 'clock' | 'ice' | 'bomb' | 'joker';

export interface World {
  /** Ab dieser Stufe (über alle Level gezählt) beginnt die Welt. */
  fromStage: number;
  /** Besondere Blase, die in dieser Welt neu dazukommt. */
  adds: Special | null;
}

export const WORLDS: World[] = [
  { fromStage: 0, adds: null },
  { fromStage: 4, adds: 'clock' },
  { fromStage: 8, adds: 'ice' },
  { fromStage: 12, adds: 'bomb' },
  { fromStage: 19, adds: 'joker' },
];

/** Wahrscheinlichkeit je Runde, dass eine freigeschaltete Besonderheit auftaucht. */
export const SPECIAL_CHANCE: Record<Special, number> = { clock: 0.18, ice: 0.25, bomb: 0.25, joker: 0.15 };
export const CLOCK_BONUS = 3;
export const BOMB_PENALTY = 4;
/** Zusätzliche Zeit für "Perfekt" je Eisblase bzw. für einen Joker. */
export const ICE_ALLOWANCE_MS = 400;
export const JOKER_ALLOWANCE_MS = 300;

// ---------------------------------------------------------------- Merk-Modus

/** So lange bleibt die Folge sichtbar, bevor sie verdeckt wird. */
export const memorizeSeconds = (length: number) => 0.9 + 0.45 * length;
/** Aus dem Kopf zu spielen dauert länger, "Perfekt" ist entsprechend großzügiger. */
export const MEMORY_TIME_FACTOR = 1.5;

// ---------------------------------------------------------------- Tagesherausforderung

/** Feste Runden, damit alle am selben Tag dieselben Folgen bekommen. */
export const DAILY_LENGTHS = [2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6] as const;
export const DAILY_ROUNDS_PER_WORLD = 4;
export const DAILY_COLORS = ['rgby', 'rgbyp', 'rgbpyo', 'rgbpyok', 'rgbpyokm'];
export const DAILY_SHAPES: Shape[][] = [
  ['circle'],
  ['triangle'],
  ['circle', 'triangle'],
  ['circle', 'triangle', 'square'],
  ['circle', 'triangle', 'square'],
];
/** Punkte je übrig gebliebener Sekunde, wenn alle Runden geschafft sind. */
export const DAILY_SECOND_POINTS = 100;
