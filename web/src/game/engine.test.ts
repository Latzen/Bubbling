import { describe, expect, it } from 'vitest';
import { Game, multiplierFor, type GameEvent, type GameOptions, type Tile } from './engine';
import { placeTiles } from './layout';
import { seededRng } from './random';
import {
  DAILY_LENGTHS, LEVELS, PREVIEW_SECONDS, START_TIME, WORLDS, memorizeSeconds, type Special,
} from './rules';

function started(options: GameOptions = {}) {
  const game = new Game({ mode: 'classic', rng: seededRng('test'), ...options });
  game.start();
  ready(game);
  return game;
}

/** Lässt die Vorschau ablaufen, falls gerade eine läuft. */
function ready(game: Game) {
  if (game.phase === 'preview') game.tick(game.mode === 'memory' ? memorizeSeconds(6) : PREVIEW_SECONDS);
}

/** Tippt die Folge richtig an (Eis wird dabei aufgetaut, Bomben bleiben liegen). */
function solve(game: Game): GameEvent[] {
  ready(game);
  const free = game.tiles.filter((t) => t.special !== 'bomb');
  const joker = free.find((t) => t.special === 'joker');
  if (joker) free.splice(free.indexOf(joker), 1);
  const order: Tile[] = [];
  let jokerUsed = !joker;
  for (const piece of game.sequence) {
    const i = free.findIndex((t) => t.shape === piece.shape && t.color === piece.color);
    if (i >= 0) order.push(free.splice(i, 1)[0]);
    else if (!jokerUsed) {
      order.push(joker!);
      jokerUsed = true;
    }
  }
  if (!jokerUsed) order.push(joker!);
  return order.flatMap((t) => (t.frozen ? [...game.tap(t.id), ...game.tap(t.id)] : game.tap(t.id)));
}

/** Tippt alle Formen in einer sicher falschen Reihenfolge an. */
function fail(game: Game): GameEvent[] {
  const key = (p: { shape: string; color: string }) => p.shape + p.color;
  while (new Set(game.sequence.map(key)).size === 1) solve(game);
  ready(game);
  const first = game.tiles.find((t) => key(t) !== key(game.sequence[0]))!;
  return [first, ...game.tiles.filter((t) => t !== first)].flatMap((t) => game.tap(t.id));
}

const solved = (events: GameEvent[]) => events.find((e) => e.type === 'solved');

describe('Kernspiel', () => {
  it('ignoriert Taps, solange nur die Folge zu sehen ist', () => {
    const game = new Game();
    game.start();
    expect(game.tap(game.tiles[0].id)).toEqual([]);
  });

  it('nummeriert Markierungen und füllt nach dem Abwählen die Lücke', () => {
    const game = started();
    const [a, b] = game.tiles;
    game.tap(a.id);
    game.tap(a.id);
    expect(a.order).toBeNull();
    game.tap(b.id);
    expect(b.order).toBe(0);
  });

  it('wertet eine schnelle Folge als Perfekt mit Zeitbonus', () => {
    const game = started();
    expect(solved(solve(game))).toMatchObject({ rating: 'perfect', points: 810, timeGained: 0.6, combo: 1 });
    expect(game.score).toBe(810);
  });

  it('wertet langsamer als Gut und noch langsamer ohne Bonus', () => {
    const good = started();
    good.tick(1);
    expect(solved(solve(good))).toMatchObject({ rating: 'good', points: 540, timeGained: 0.3 });
    const slow = started();
    slow.tick(2);
    expect(solved(solve(slow))).toMatchObject({ rating: 'slow', points: 270, timeGained: 0 });
  });

  it('zieht bei einem Fehler Herz und Zeit ab, der dritte beendet das Spiel', () => {
    const game = started();
    const before = game.timeLeft;
    expect(fail(game)).toContainEqual({ type: 'mistake', livesLeft: 1, penalty: 5 });
    expect(game.timeLeft).toBeCloseTo(before - 5);
    expect(game.tiles.every((t) => t.order === null)).toBe(true);
    fail(game);
    expect(game.phase).toBe('playing');
    expect(fail(game).at(-1)).toMatchObject({ type: 'gameOver', reason: 'lives' });
  });

  it('endet, wenn die Zeit abläuft', () => {
    const game = started();
    expect(game.tick(START_TIME).at(-1)).toMatchObject({ type: 'gameOver', reason: 'time' });
    expect(game.timeLeft).toBe(0);
    expect(game.tick(1)).toEqual([]);
  });

  it('durchläuft alle Level bis Sudden Death, dort beendet der nächste Fehler das Spiel', () => {
    const game = started();
    const levels: number[] = [];
    for (let i = 0; i < 500 && !game.level.suddenDeath; i++) {
      for (const e of solve(game)) if (e.type === 'levelUp') levels.push(e.levelIndex);
    }
    expect(levels).toEqual([1, 2, 3, 4]);
    expect(game.lives).toBe(0);
    expect(fail(game).at(-1)).toMatchObject({ type: 'gameOver', reason: 'lives' });
  });

  it('nutzt je Stufe nur unterschiedliche Farben', () => {
    for (const stage of LEVELS.flatMap((l) => l.stages)) {
      expect(new Set(stage.colors).size).toBe(stage.colors.length);
    }
  });
});

describe('Combos', () => {
  it('erhöhen den Faktor bis höchstens 3', () => {
    expect([0, 1, 2, 5, 9, 20].map(multiplierFor)).toEqual([1, 1, 1.25, 2, 3, 3]);
  });

  it('wachsen bei Perfekt, halten bei Gut und reißen bei Fehlern', () => {
    const game = started();
    solve(game);
    expect(solved(solve(game))).toMatchObject({ combo: 2, multiplier: 1.25 });
    ready(game);
    game.tick(game.stage.perfectMs / 1000);
    expect(solved(solve(game))).toMatchObject({ rating: 'good', combo: 2 });
    fail(game);
    expect(game.stats.combo).toBe(0);
    expect(game.stats.bestCombo).toBeGreaterThanOrEqual(2);
  });
});

describe('Merk-Modus', () => {
  it('hält die Uhr an, solange die Folge zu sehen ist, und zeigt sie nach einem Fehler erneut', () => {
    const game = new Game({ mode: 'memory', rng: seededRng('m') });
    game.start();
    game.tick(1);
    expect(game.timeLeft).toBe(START_TIME);
    ready(game);
    const events = fail(game);
    expect(events.at(-1)).toEqual({ type: 'peek' });
    expect(game.phase).toBe('preview');
    expect(game.tap(game.tiles[0].id)).toEqual([]);
  });
});

describe('Welten und besondere Blasen', () => {
  it('schaltet die Welten nacheinander frei und führt jede neue Blase sofort ein', () => {
    const game = started({ mode: 'adventure' });
    const added: (Special | null)[] = [];
    for (let i = 0; i < 600 && added.length < WORLDS.length - 1; i++) {
      for (const e of solve(game)) {
        if (e.type === 'worldUp') {
          added.push(e.adds);
          expect(game.tiles.some((t) => t.special === e.adds)).toBe(true);
        }
      }
      expect(game.phase).not.toBe('over');
    }
    expect(added).toEqual(['clock', 'ice', 'bomb', 'joker']);
  });

  it('gibt in Klassisch keine besonderen Blasen', () => {
    const game = started();
    for (let i = 0; i < 80; i++) {
      solve(game);
      expect(game.tiles.every((t) => t.special === null)).toBe(true);
    }
  });

  function withSpecial(special: Special) {
    const game = started({ mode: 'adventure' });
    for (let i = 0; i < 600 && !game.tiles.some((t) => t.special === special); i++) solve(game);
    ready(game);
    return { game, tile: game.tiles.find((t) => t.special === special)! };
  }

  it('Eis muss erst aufgetaut werden', () => {
    const { game, tile } = withSpecial('ice');
    expect(game.tap(tile.id)).toEqual([{ type: 'crack', tileId: tile.id }]);
    expect(tile.order).toBeNull();
    expect(game.tap(tile.id)[0]).toMatchObject({ type: 'mark' });
  });

  it('eine Bombe kostet Zeit, aber kein Herz, und verschwindet', () => {
    const { game, tile } = withSpecial('bomb');
    const { lives, timeLeft } = game;
    expect(game.tap(tile.id)).toEqual([{ type: 'bomb', tileId: tile.id, penalty: 4 }]);
    expect(game.lives).toBe(lives);
    expect(game.timeLeft).toBeCloseTo(timeLeft - 4);
    expect(game.tiles).not.toContain(tile);
    expect(solved(solve(game))).toBeTruthy();
  });

  it('die Zeitblase bringt Zusatzzeit', () => {
    const { game } = withSpecial('clock');
    expect(solved(solve(game))).toMatchObject({ clockBonus: 3 });
  });

  it('der Joker passt, egal welche Form er ersetzt', () => {
    const { game, tile } = withSpecial('joker');
    tile.color = 'keine' as Tile['color'];
    expect(solved(solve(game))).toBeTruthy();
  });
});

describe('Tagesherausforderung', () => {
  const play = (dailyKey: string, delay: number) => {
    const game = started({ mode: 'daily', dailyKey });
    const rounds: string[] = [];
    let events: GameEvent[] = [];
    while (game.phase !== 'over') {
      rounds.push(game.tiles.map((t) => `${t.shape}-${t.color}-${t.special}`).join());
      ready(game);
      game.tick(delay);
      events = solve(game);
    }
    return { rounds, end: events.at(-1), game };
  };

  it('ist für alle gleich, egal wie schnell gespielt wird, und wechselt mit dem Datum', () => {
    const fast = play('2026-12-31', 0);
    expect(play('2026-12-31', 1).rounds).toEqual(fast.rounds);
    expect(play('2027-01-01', 0).rounds).not.toEqual(fast.rounds);
  });

  it('endet nach allen Runden und belohnt Restzeit', () => {
    const { rounds, end, game } = play('2026-12-31', 0);
    expect(rounds).toHaveLength(DAILY_LENGTHS.length);
    expect(end).toMatchObject({ type: 'gameOver', reason: 'done' });
    expect(game.stats.sequences).toBe(DAILY_LENGTHS.length);
    expect(game.score).toBeGreaterThan(Math.floor(game.timeLeft) * 100);
  });
});

describe('placeTiles', () => {
  it('hält die Formen im Feld und ohne Überlappung', () => {
    const rng = seededRng('layout');
    for (let i = 0; i < 200; i++) {
      const points = placeTiles(7, 360, 540, 77, rng);
      for (const [n, p] of points.entries()) {
        expect(p.x).toBeGreaterThanOrEqual(38);
        expect(p.x).toBeLessThanOrEqual(322);
        expect(p.y).toBeLessThanOrEqual(502);
        for (const q of points.slice(n + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(77);
      }
    }
  });
});
