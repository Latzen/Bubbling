// Spielfeld und Folge, gezeichnet mit PixiJS.
import 'pixi.js/unsafe-eval';
import { Application, Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import type { Piece, Tile } from '../game/engine';
import { placeTiles } from '../game/layout';
import type { Rng } from '../game/random';
import type { ColorId, Shape } from '../game/rules';
import {
  SHAPE_FILL, bombCanvas, bubbleCanvas, clockCanvas, colorNumber, dotCanvas, iceCanvas,
  jokerCanvas, ringCanvas, shapeCanvas,
} from './textures';
import { Tweens, linear, outBack } from './tween';

interface TileView {
  tile: Tile;
  root: Container;
  body: Sprite;
  ring: Sprite;
  ice?: Sprite;
  number: Text;
  /** Position relativ zum Spielfeld (0..1), übersteht Größenänderungen. */
  u: number;
  v: number;
  wobble: number;
}

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  max: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const textStyle = (size: number, fill: string | number = '#fff') => ({
  fontFamily: 'Fredoka, system-ui, sans-serif',
  fontWeight: '700' as const,
  fontSize: size,
  fill,
  stroke: { color: 0x0b1830, width: Math.max(4, size / 6), join: 'round' as const },
});

export class Board {
  readonly app = new Application();
  private readonly tweens = new Tweens();
  private readonly ambient = new Container();
  private readonly scene = new Container();
  private readonly strip = new Container();
  private readonly tileLayer = new Container();
  private readonly fx = new Container();
  private readonly cache = new Map<string, Texture>();
  private views = new Map<number, TileView>();
  private particles: Particle[] = [];
  private bubbles: { sprite: Sprite; speed: number; phase: number }[] = [];
  private sequence: Piece[] = [];
  private marked: (Piece | null)[] = [];
  private hidden = false;
  private tileSize = 80;
  private time = 0;
  private memorize = { left: 0, total: 0 };
  private readonly memoryBar = new Graphics();
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Bereich des Spielfelds und der Folge, von der Oberfläche vorgegeben. */
  private area: Rect = { x: 0, y: 0, width: 300, height: 400 };
  private stripArea: Rect = { x: 0, y: 0, width: 300, height: 70 };

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: host,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2.5),
      preference: 'webgl',
    });
    host.appendChild(this.app.canvas);
    this.scene.addChild(this.strip, this.tileLayer, this.fx);
    this.app.stage.addChild(this.ambient, this.scene);

    for (let i = 0; i < 16; i++) {
      const sprite = new Sprite(this.texture('bubble', bubbleCanvas));
      sprite.anchor.set(0.5);
      const size = 12 + Math.random() ** 2 * 80;
      sprite.width = sprite.height = size;
      sprite.alpha = 0.25 + Math.random() * 0.4;
      sprite.position.set(Math.random() * innerWidth, Math.random() * innerHeight);
      this.bubbles.push({ sprite, speed: 8 + size * 0.25, phase: Math.random() * 6 });
      this.ambient.addChild(sprite);
    }

    this.app.ticker.add((ticker) => this.update(Math.min(ticker.deltaMS / 1000, 0.1)));
  }

  private texture(key: string, draw: () => HTMLCanvasElement): Texture {
    let t = this.cache.get(key);
    if (!t) this.cache.set(key, (t = Texture.from(draw())));
    return t;
  }

  private shapeTexture(shape: Shape, color: ColorId): Texture {
    return this.texture(`${shape}-${color}`, () => shapeCanvas(shape, color));
  }

  setAreas(strip: Rect, board: Rect): void {
    this.stripArea = strip;
    this.area = board;
    this.tileSize = Math.max(54, Math.min(112, board.height / 6.6, board.width / 4.4));
    for (const view of this.views.values()) {
      this.tweens.cancel(view.root);
      view.root.scale.set(1);
      this.sizeTile(view);
    }
    if (this.sequence.length) this.drawStrip(false);
  }

  // ------------------------------------------------------------ Runde

  startRound(sequence: Piece[], tiles: Tile[], rng: Rng): void {
    this.sequence = sequence;
    this.marked = sequence.map(() => null);
    this.hidden = false;
    this.clearTiles();

    const size = this.tileSize;
    const points = placeTiles(tiles.length, this.area.width, this.area.height, size, rng);
    tiles.forEach((tile, i) => {
      const view = this.createTile(tile);
      view.u = points[i].x / this.area.width;
      view.v = points[i].y / this.area.height;
      view.root.visible = false;
      this.views.set(tile.id, view);
      this.tileLayer.addChild(view.root);
    });
    this.drawStrip(true);
  }

  private createTile(tile: Tile): TileView {
    const root = new Container();
    const texture =
      tile.special === 'bomb'
        ? this.texture('bomb', bombCanvas)
        : tile.special === 'joker'
          ? this.texture('joker', jokerCanvas)
          : this.shapeTexture(tile.shape, tile.color);
    const shape: Shape = tile.special === 'joker' || tile.special === 'bomb' ? 'circle' : tile.shape;
    const body = new Sprite(texture);
    const ring = new Sprite(this.texture(`ring-${shape}`, () => ringCanvas(shape)));
    const number = new Text({ text: '', style: textStyle(34) });
    body.anchor.set(0.5);
    ring.anchor.set(0.5);
    number.anchor.set(0.5);
    ring.visible = number.visible = false;
    root.addChild(body, ring);

    const view: TileView = { tile, root, body, ring, number, u: 0, v: 0, wobble: Math.random() * 6 };
    if (tile.frozen) {
      view.ice = new Sprite(this.texture(`ice-${shape}`, () => iceCanvas(shape)));
      view.ice.anchor.set(0.5);
      root.addChild(view.ice);
    }
    if (tile.special === 'clock') {
      const badge = new Sprite(this.texture('clock', clockCanvas));
      badge.anchor.set(0.5);
      badge.label = 'badge';
      root.addChild(badge);
    }
    root.addChild(number);
    this.sizeTile(view);
    return view;
  }

  private sizeTile(view: TileView): void {
    const full = this.tileSize / SHAPE_FILL;
    for (const s of [view.body, view.ring, view.ice]) if (s) s.width = s.height = full;
    const badge = view.root.getChildByLabel('badge') as Sprite | null;
    if (badge) {
      badge.width = badge.height = this.tileSize * 0.46;
      badge.position.set(this.tileSize * 0.36, -this.tileSize * 0.36);
    }
    view.number.style.fontSize = this.tileSize * 0.4;
    view.number.y = view.tile.shape === 'triangle' && !view.tile.special ? this.tileSize * 0.12 : 0;
  }

  revealTiles(): void {
    this.memorize.left = 0;
    let i = 0;
    for (const view of this.views.values()) {
      view.root.alpha = 1;
      if (view.root.visible) continue;
      view.root.visible = true;
      view.root.scale.set(0);
      this.tweens.add(view.root, 0.28, (v) => view.root.scale.set(v), { delay: i++ * 0.025, ease: outBack });
    }
  }

  /** Merk-Modus: Folge verdecken. */
  hideSequence(): void {
    this.hidden = true;
    this.drawStrip(false);
  }

  /** Merk-Modus nach einem Fehler: Folge noch einmal zeigen, Formen abblenden. */
  peek(): void {
    this.hidden = false;
    for (const view of this.views.values()) view.root.alpha = 0.2;
    this.drawStrip(true);
  }

  showMemorizeTime(seconds: number): void {
    this.memorize = { left: seconds, total: seconds };
  }

  private drawStrip(animate: boolean): void {
    for (const child of this.strip.removeChildren()) {
      this.tweens.cancel(child);
      if (child !== this.memoryBar) child.destroy({ children: true });
    }
    const { x, y, width, height } = this.stripArea;
    const count = this.sequence.length;
    const slot = Math.min(height * 0.86, (width - 24) / count);
    const panelWidth = slot * count + 20;
    const panel = new Graphics()
      .roundRect(x + (width - panelWidth) / 2, y + (height - slot - 12) / 2, panelWidth, slot + 12, (slot + 12) / 2)
      .fill({ color: 0x06122a, alpha: 0.42 })
      .stroke({ color: 0xffffff, alpha: 0.18, width: 1.5 });
    this.strip.addChild(panel, this.memoryBar);

    this.sequence.forEach((piece, i) => {
      const item = new Container();
      item.position.set(x + (width - slot * count) / 2 + slot * (i + 0.5), y + height / 2);
      const chosen = this.marked[i];
      const shown = this.hidden ? chosen : piece;
      if (shown) {
        const sprite = new Sprite(this.shapeTexture(shown.shape, shown.color));
        sprite.anchor.set(0.5);
        sprite.width = sprite.height = (slot * 0.76) / SHAPE_FILL;
        item.addChild(sprite);
      } else {
        const hole = new Graphics().circle(0, 0, slot * 0.36).fill({ color: 0xffffff, alpha: 0.12 });
        const mark = new Text({ text: '?', style: textStyle(slot * 0.44) });
        mark.anchor.set(0.5);
        item.addChild(hole, mark);
      }
      // Nur den Fortschritt anzeigen, nicht ob die Wahl richtig war.
      if (chosen && !this.hidden) {
        item.addChild(
          new Graphics().roundRect(-slot * 0.2, slot * 0.4, slot * 0.4, 5, 2.5).fill(0xffffff),
        );
      }
      this.strip.addChild(item);
      if (animate) {
        item.scale.set(0);
        this.tweens.add(item, 0.25, (v) => item.scale.set(v), { delay: i * 0.035, ease: outBack });
      }
    });
  }

  // ------------------------------------------------------------ Aktionen

  /** Welche Form liegt unter dem Punkt (Canvas-Koordinaten)? */
  tileAt(x: number, y: number): number | null {
    let best: number | null = null;
    let bestDistance = this.tileSize * 0.64;
    for (const view of this.views.values()) {
      if (!view.root.visible) continue;
      const d = Math.hypot(view.root.x - x, view.root.y - y);
      if (d < bestDistance) {
        bestDistance = d;
        best = view.tile.id;
      }
    }
    return best;
  }

  private bounce(view: TileView, strength = 0.22): void {
    this.tweens.cancel(view.root);
    this.tweens.add(view.root, 0.22, (v) => view.root.scale.set(1 + Math.sin(v * Math.PI) * strength), {
      ease: linear,
    });
  }

  mark(id: number, order: number): void {
    const view = this.views.get(id);
    if (!view) return;
    view.ring.visible = view.number.visible = true;
    view.number.text = String(order + 1);
    this.marked[order] = view.tile.special === 'joker' ? this.sequence[order] : view.tile;
    this.drawStrip(false);
    this.bounce(view);
  }

  unmark(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    this.marked[Number(view.number.text) - 1] = null;
    view.ring.visible = view.number.visible = false;
    this.drawStrip(false);
    this.bounce(view, -0.14);
  }

  private clearMarks(): void {
    for (const view of this.views.values()) view.ring.visible = view.number.visible = false;
    this.marked = this.sequence.map(() => null);
    this.drawStrip(false);
  }

  crack(id: number): void {
    const view = this.views.get(id);
    if (!view?.ice) return;
    view.ice.destroy();
    view.ice = undefined;
    this.burstAt(view.root.x, view.root.y, 0xe6faff, 16, 0.8);
    this.bounce(view);
  }

  explode(id: number): void {
    const view = this.views.get(id);
    if (!view) return;
    const { x, y } = view.root;
    this.views.delete(id);
    this.tweens.cancel(view.root);
    this.tweens.cancel(view.body);
    view.root.destroy({ children: true });
    for (const color of [0xff5a2a, 0xffd24a, 0x3a3f55]) this.burstAt(x, y, color, 16, 1.6);
    this.clearMarks();
    this.shake(14);
  }

  mistake(): void {
    for (const view of this.views.values()) {
      view.body.tint = 0xff6b6b;
      this.tweens.add(view.body, 0.4, () => {}, { done: () => (view.body.tint = 0xffffff) });
    }
    this.clearMarks();
    this.shake(12);
  }

  /** Gelöste Folge: die Formen platzen in der angetippten Reihenfolge. */
  burst(ids: number[], combo: number): Rect {
    let last = { x: this.area.x + this.area.width / 2, y: this.area.y + this.area.height / 2 };
    ids.forEach((id, i) => {
      const view = this.views.get(id);
      if (!view) return;
      this.views.delete(id);
      const { x, y } = view.root;
      const color = view.tile.special === 'joker' ? 0xffffff : colorNumber(view.tile.color);
      last = { x, y };
      this.tweens.cancel(view.root);
      this.tweens.cancel(view.body);
      this.tweens.add(view.root, 0.1, (v) => view.root.scale.set(1 + v * 0.35), {
        delay: i * 0.045,
        done: () => {
          view.root.destroy({ children: true });
          this.burstAt(x, y, color, 10 + Math.min(combo, 8) * 2, 1 + Math.min(combo, 8) * 0.08);
        },
      });
    });
    return { ...last, width: 0, height: 0 };
  }

  floatText(text: string, x: number, y: number, color: string, size: number, delay = 0): void {
    const label = new Text({ text, style: textStyle(size, color) });
    label.anchor.set(0.5);
    const half = label.width / 2 + 6;
    label.position.set(Math.min(Math.max(x, half), this.app.screen.width - half), y);
    label.alpha = 0;
    this.fx.addChild(label);
    this.tweens.add(
      label,
      0.95,
      (v) => {
        label.y = y - v * 60;
        label.alpha = v < 0.7 ? 1 : (1 - v) / 0.3;
        label.scale.set(v < 0.2 ? 0.6 + v * 2 : 1);
      },
      { delay, ease: linear, done: () => label.destroy() },
    );
  }

  get center(): { x: number; y: number } {
    return { x: this.area.x + this.area.width / 2, y: this.area.y + this.area.height / 2 };
  }

  private shake(strength: number): void {
    if (this.calm) return;
    this.tweens.cancel(this.scene);
    this.tweens.add(this.scene, 0.35, (v) => (this.scene.x = Math.sin(v * 34) * strength * (1 - v)), {
      ease: linear,
    });
  }

  private burstAt(x: number, y: number, color: number, count: number, power = 1): void {
    const texture = this.texture('dot', dotCanvas);
    for (let i = 0; i < count; i++) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.tint = color;
      sprite.width = sprite.height = 5 + Math.random() * 11;
      sprite.position.set(x, y);
      const a = Math.random() * Math.PI * 2;
      const speed = (80 + Math.random() * 240) * power;
      const max = 0.35 + Math.random() * 0.35;
      this.particles.push({ sprite, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: max, max });
      this.fx.addChild(sprite);
    }
  }

  private clearTiles(): void {
    for (const view of this.views.values()) {
      this.tweens.cancel(view.root);
      this.tweens.cancel(view.body);
      view.root.destroy({ children: true });
    }
    this.views.clear();
  }

  clear(): void {
    this.clearTiles();
    this.sequence = [];
    this.marked = [];
    this.memorize.left = 0;
    this.memoryBar.clear();
    for (const child of this.strip.removeChildren()) {
      this.tweens.cancel(child);
      if (child !== this.memoryBar) child.destroy({ children: true });
    }
  }

  /** Die Merkzeit läuft nur, solange auch das Spiel läuft. */
  advanceMemorize(dt: number): void {
    this.memorize.left = Math.max(this.memorize.left - dt, 0);
  }

  private update(dt: number): void {
    this.time += dt;
    this.tweens.step(dt);

    const { width, height } = this.app.screen;
    for (const b of this.bubbles) {
      if (!this.calm) {
        b.sprite.y -= b.speed * dt;
        b.sprite.x += Math.sin(this.time + b.phase) * 6 * dt;
      }
      if (b.sprite.y < -60) b.sprite.position.set(Math.random() * width, height + 60);
    }

    for (const view of this.views.values()) {
      const bob = this.calm ? 0 : Math.sin(this.time * 2 + view.wobble) * 3;
      view.root.position.set(this.area.x + view.u * this.area.width, this.area.y + view.v * this.area.height + bob);
      if (view.ring.visible) view.ring.alpha = 0.75 + Math.sin(this.time * 8) * 0.25;
    }

    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.destroy();
        return false;
      }
      p.vy += 320 * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.alpha = p.life / p.max;
      return true;
    });

    this.memoryBar.clear();
    if (this.memorize.left > 0) {
      const w = this.stripArea.width * 0.5 * (this.memorize.left / this.memorize.total);
      this.memoryBar
        .roundRect(this.stripArea.x + (this.stripArea.width - w) / 2, this.stripArea.y + this.stripArea.height + 2, w, 5, 2.5)
        .fill(0xffe034);
    }
  }
}
