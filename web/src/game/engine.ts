// Reine Spiellogik ohne Grafik, Ton oder DOM. Die Oberfläche ruft tick() und tap()
// auf und reagiert auf die zurückgegebenen Ereignisse.

import { seededRng, type Rng } from './random';
import {
  BOMB_PENALTY, CLOCK_BONUS, COMBO_MAX_STEPS, COMBO_STEP, DAILY_COLORS, DAILY_LENGTHS,
  DAILY_ROUNDS_PER_WORLD, DAILY_SECOND_POINTS, DAILY_SHAPES, ICE_ALLOWANCE_MS, JOKER_ALLOWANCE_MS,
  LEVELS, LEVEL_UP_BONUS, MEMORY_TIME_FACTOR, MISTAKE_PENALTY, POINTS_PER_SEQUENCE, PREVIEW_SECONDS,
  SPECIAL_CHANCE, START_LIVES, START_TIME, WORLDS, memorizeSeconds, stage as makeStage,
  type ColorId, type Level, type Shape, type Special, type Stage,
} from './rules';

export type Mode = 'adventure' | 'memory' | 'daily' | 'classic';

export interface Piece {
  shape: Shape;
  color: ColorId;
}

export interface Tile extends Piece {
  id: number;
  special: Special | null;
  /** Nur bei Eisblasen: noch nicht aufgetaut. */
  frozen: boolean;
  /** Position in der angetippten Reihenfolge, null = nicht markiert. */
  order: number | null;
}

export type Rating = 'perfect' | 'good' | 'slow';

export interface RunStats {
  sequences: number;
  perfect: number;
  combo: number;
  bestCombo: number;
  seconds: number;
}

export type EndReason = 'time' | 'lives' | 'done';

export interface RunResult extends RunStats {
  mode: Mode;
  score: number;
  levelIndex: number;
  worldIndex: number;
}

export type GameEvent =
  | { type: 'roundStart'; sequence: Piece[]; tiles: Tile[] }
  | { type: 'boardReady' }
  | { type: 'peek' }
  | { type: 'mark'; tileId: number; order: number }
  | { type: 'unmark'; tileId: number }
  | { type: 'crack'; tileId: number }
  | { type: 'bomb'; tileId: number; penalty: number }
  | {
      type: 'solved';
      rating: Rating;
      points: number;
      timeGained: number;
      clockBonus: number;
      combo: number;
      multiplier: number;
      tileIds: number[];
    }
  | { type: 'mistake'; livesLeft: number; penalty: number }
  | { type: 'levelUp'; levelIndex: number; suddenDeath: boolean; timeGained: number }
  | { type: 'worldUp'; worldIndex: number; adds: Special | null }
  | { type: 'gameOver'; reason: EndReason; result: RunResult };

export interface GameOptions {
  mode?: Mode;
  rng?: Rng;
  /** Datum der Tagesherausforderung, z. B. "2026-12-31". */
  dailyKey?: string;
  levels?: Level[];
}

export const multiplierFor = (combo: number) =>
  1 + Math.min(Math.max(combo - 1, 0), COMBO_MAX_STEPS) * COMBO_STEP;

export class Game {
  readonly mode: Mode;
  score = 0;
  lives = START_LIVES;
  timeLeft = START_TIME;
  levelIndex = 0;
  stageIndex = 0;
  worldIndex = 0;
  /** Zählt die Runden ab 0. */
  round = -1;
  phase: 'preview' | 'playing' | 'over' = 'preview';
  sequence: Piece[] = [];
  tiles: Tile[] = [];
  /** Zufall für die Anordnung der aktuellen Runde. */
  layoutRng: Rng;
  readonly stats: RunStats = { sequences: 0, perfect: 0, combo: 0, bestCombo: 0, seconds: 0 };

  private previewLeft = 0;
  private roundTime = 0;
  private nextTileId = 1;
  private readonly rng: Rng;
  private readonly dailyKey: string;
  private readonly levels: Level[];
  /** Neu freigeschaltete Besonderheit, die in der nächsten Runde sicher vorkommt. */
  private introduce: Special | null = null;

  constructor(options: GameOptions = {}) {
    this.mode = options.mode ?? 'adventure';
    this.rng = options.rng ?? Math.random;
    this.dailyKey = options.dailyKey ?? '';
    this.levels = options.levels ?? LEVELS;
    this.layoutRng = this.rng;
  }

  get level(): Level {
    return this.levels[this.levelIndex];
  }

  get stage(): Stage {
    if (this.mode !== 'daily') return this.level.stages[this.stageIndex];
    const length = DAILY_LENGTHS[this.round];
    return makeStage(Infinity, length, DAILY_COLORS[this.worldIndex]);
  }

  /** Stufe über alle Level gezählt. */
  get totalStage(): number {
    return this.levels.slice(0, this.levelIndex).reduce((n, l) => n + l.stages.length, this.stageIndex);
  }

  get multiplier(): number {
    return multiplierFor(this.stats.combo);
  }

  start(): GameEvent[] {
    return [this.newRound()];
  }

  tick(dt: number): GameEvent[] {
    if (this.phase === 'over') return [];
    const events: GameEvent[] = [];
    // Beim Einprägen im Merk-Modus steht die Uhr.
    const paused = this.mode === 'memory' && this.phase === 'preview';
    if (!paused) this.timeLeft -= dt;
    this.stats.seconds += dt;
    if (this.phase === 'preview') {
      this.previewLeft -= dt;
      if (this.previewLeft <= 1e-9) {
        this.phase = 'playing';
        events.push({ type: 'boardReady' });
      }
    } else {
      this.roundTime += dt;
    }
    if (this.timeLeft <= 0) events.push(this.finish('time'));
    return events;
  }

  tap(tileId: number): GameEvent[] {
    if (this.phase !== 'playing') return [];
    const tile = this.tiles.find((t) => t.id === tileId);
    if (!tile) return [];

    if (tile.special === 'bomb') return this.explode(tile);
    if (tile.frozen) {
      tile.frozen = false;
      return [{ type: 'crack', tileId }];
    }
    if (tile.order !== null) {
      tile.order = null;
      return [{ type: 'unmark', tileId }];
    }

    const used = new Set(this.tiles.map((t) => t.order));
    let order = 0;
    while (used.has(order)) order++;
    tile.order = order;
    const events: GameEvent[] = [{ type: 'mark', tileId, order }];

    const targets = this.tiles.filter((t) => t.special !== 'bomb');
    if (targets.some((t) => t.order === null)) return events;

    // Alle markiert: stimmt die Reihenfolge? Gleiche Form und Farbe sind austauschbar,
    // der Joker passt an jede Stelle.
    const ordered = targets.sort((a, b) => a.order! - b.order!);
    const correct = ordered.every(
      (t, i) =>
        t.special === 'joker' ||
        (t.shape === this.sequence[i].shape && t.color === this.sequence[i].color),
    );
    if (correct) events.push(...this.solve(ordered));
    else events.push(...this.mistake());
    return events;
  }

  private solve(tiles: Tile[]): GameEvent[] {
    const stage = this.stage;
    const ms = this.roundTime * 1000;
    let perfectMs = stage.perfectMs;
    for (const t of tiles) {
      if (t.special === 'ice') perfectMs += ICE_ALLOWANCE_MS;
      if (t.special === 'joker') perfectMs += JOKER_ALLOWANCE_MS;
    }
    if (this.mode === 'memory') perfectMs *= MEMORY_TIME_FACTOR;

    let points = POINTS_PER_SEQUENCE * stage.pointsFactor;
    let timeGained = 0;
    let rating: Rating;
    if (ms < perfectMs) {
      rating = 'perfect';
      points *= 1.5;
      timeGained = stage.perfectBonus;
      this.stats.perfect++;
      this.stats.combo++;
    } else if (ms < perfectMs * 1.5) {
      rating = 'good';
      timeGained = stage.perfectBonus / 2;
    } else {
      rating = 'slow';
      points /= 2;
      this.stats.combo = 0;
    }

    const multiplier = rating === 'slow' ? 1 : this.multiplier;
    this.stats.bestCombo = Math.max(this.stats.bestCombo, this.stats.combo);
    this.stats.sequences++;
    const before = this.score;
    this.score = Math.floor(this.score + points * multiplier + 1e-6);
    const clockBonus = tiles.some((t) => t.special === 'clock') ? CLOCK_BONUS : 0;
    this.timeLeft += timeGained + clockBonus;

    const events: GameEvent[] = [
      {
        type: 'solved',
        rating,
        points: this.score - before,
        timeGained,
        clockBonus,
        combo: this.stats.combo,
        multiplier,
        tileIds: tiles.map((t) => t.id),
      },
    ];

    if (this.mode === 'daily' && this.round + 1 >= DAILY_LENGTHS.length) {
      this.score += Math.floor(Math.max(this.timeLeft, 0)) * DAILY_SECOND_POINTS;
      events.push(this.finish('done'));
      return events;
    }
    events.push(...this.advance());
    events.push(this.newRound());
    return events;
  }

  private mistake(): GameEvent[] {
    this.lives--;
    this.timeLeft -= MISTAKE_PENALTY;
    this.stats.combo = 0;
    for (const t of this.tiles) t.order = null;
    const events: GameEvent[] = [{ type: 'mistake', livesLeft: Math.max(this.lives, 0), penalty: MISTAKE_PENALTY }];
    if (this.lives < 0) events.push(this.finish('lives'));
    else if (this.timeLeft <= 0) events.push(this.finish('time'));
    else if (this.mode === 'memory') {
      // Nach einem Fehler die Folge noch einmal kurz zeigen.
      this.phase = 'preview';
      this.previewLeft = memorizeSeconds(this.sequence.length);
      events.push({ type: 'peek' });
    }
    return events;
  }

  private explode(bomb: Tile): GameEvent[] {
    this.tiles = this.tiles.filter((t) => t !== bomb);
    this.timeLeft -= BOMB_PENALTY;
    this.stats.combo = 0;
    for (const t of this.tiles) t.order = null;
    const events: GameEvent[] = [{ type: 'bomb', tileId: bomb.id, penalty: BOMB_PENALTY }];
    if (this.timeLeft <= 0) events.push(this.finish('time'));
    return events;
  }

  /** Höchstens ein Schritt pro Runde: nächste Stufe oder nächstes Level, dazu ggf. eine neue Welt. */
  private advance(): GameEvent[] {
    const events: GameEvent[] = [];
    let world = this.worldIndex;

    if (this.mode === 'daily') {
      world = Math.floor((this.round + 1) / DAILY_ROUNDS_PER_WORLD);
    } else {
      if (this.score <= this.stage.pointLimit) return events;
      if (this.stageIndex + 1 < this.level.stages.length) {
        this.stageIndex++;
      } else if (this.levelIndex + 1 < this.levels.length) {
        this.levelIndex++;
        this.stageIndex = 0;
        const suddenDeath = !!this.level.suddenDeath;
        if (suddenDeath) this.lives = 0;
        this.timeLeft += LEVEL_UP_BONUS;
        events.push({ type: 'levelUp', levelIndex: this.levelIndex, suddenDeath, timeGained: LEVEL_UP_BONUS });
      }
      world = WORLDS.filter((w) => this.totalStage >= w.fromStage).length - 1;
    }

    if (world > this.worldIndex) {
      this.worldIndex = world;
      const adds = this.hasSpecials ? WORLDS[world].adds : null;
      this.introduce = adds;
      events.push({ type: 'worldUp', worldIndex: world, adds });
    }
    return events;
  }

  private get hasSpecials(): boolean {
    return this.mode === 'adventure' || this.mode === 'daily';
  }

  private newRound(): GameEvent {
    this.round++;
    let rng = this.rng;
    if (this.mode === 'daily') {
      // Jede Runde hat ihren eigenen Startwert, unabhängig davon, wie gespielt wurde.
      rng = seededRng(`${this.dailyKey}:${this.round}`);
      this.layoutRng = seededRng(`${this.dailyKey}:${this.round}:layout`);
    }
    const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)];
    const shapes = this.mode === 'daily' ? DAILY_SHAPES[this.worldIndex] : this.level.shapes;
    const { length, colors } = this.stage;

    this.sequence = Array.from({ length }, () => ({ shape: pick(shapes), color: pick(colors) }));
    this.tiles = this.sequence.map((p) => this.tile(p));
    if (this.hasSpecials) this.addSpecials(rng, () => ({ shape: pick(shapes), color: pick(colors) }));

    this.phase = 'preview';
    this.roundTime = 0;
    this.previewLeft = this.mode === 'memory' ? memorizeSeconds(length) : PREVIEW_SECONDS;
    return { type: 'roundStart', sequence: this.sequence, tiles: this.tiles };
  }

  private tile(piece: Piece, special: Special | null = null): Tile {
    return { ...piece, id: this.nextTileId++, special, frozen: special === 'ice', order: null };
  }

  private addSpecials(rng: Rng, randomPiece: () => Piece): void {
    const unlocked = WORLDS.slice(0, this.worldIndex + 1)
      .map((w) => w.adds)
      .filter((s): s is Special => s !== null);
    const chosen = unlocked.filter((s) => s === this.introduce || rng() < SPECIAL_CHANCE[s]);
    // Höchstens zwei Besonderheiten auf einmal, die neue zuerst.
    chosen.sort((a) => (a === this.introduce ? -1 : 0));
    this.introduce = null;

    for (const special of chosen.slice(0, 2)) {
      if (special === 'bomb') {
        this.tiles.push(this.tile(randomPiece(), 'bomb'));
        continue;
      }
      if (special === 'joker' && this.sequence.length < 3) continue;
      const plain = this.tiles.filter((t) => t.special === null);
      const target = plain[Math.floor(rng() * plain.length)];
      if (!target) continue;
      target.special = special;
      target.frozen = special === 'ice';
    }
  }

  private finish(reason: EndReason): GameEvent {
    this.phase = 'over';
    this.timeLeft = Math.max(this.timeLeft, 0);
    return {
      type: 'gameOver',
      reason,
      result: {
        ...this.stats,
        mode: this.mode,
        score: this.score,
        levelIndex: this.levelIndex,
        worldIndex: this.worldIndex,
      },
    };
  }
}
