export type Ease = (t: number) => number;

export const linear: Ease = (t) => t;
export const outCubic: Ease = (t) => 1 - (1 - t) ** 3;
export const outBack: Ease = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

interface Tween {
  owner: object;
  delay: number;
  time: number;
  duration: number;
  ease: Ease;
  update: (v: number) => void;
  done?: () => void;
}

/** Sehr kleine Animationssteuerung; Zeiten in Sekunden. */
export class Tweens {
  private list: Tween[] = [];

  add(
    owner: object,
    duration: number,
    update: (v: number) => void,
    { delay = 0, ease = outCubic, done }: { delay?: number; ease?: Ease; done?: () => void } = {},
  ): void {
    this.list.push({ owner, delay, time: 0, duration, ease, update, done });
  }

  /** Bricht alle Animationen eines Objekts ab, ohne done aufzurufen. */
  cancel(owner: object): void {
    this.list = this.list.filter((t) => t.owner !== owner);
  }

  step(dt: number): void {
    const running = this.list;
    this.list = [];
    const keep: Tween[] = [];
    for (const t of running) {
      if (t.delay > 0) {
        t.delay -= dt;
        keep.push(t);
        continue;
      }
      t.time += dt;
      const p = Math.min(t.time / t.duration, 1);
      t.update(t.ease(p));
      if (p < 1) keep.push(t);
      else t.done?.();
    }
    // done() kann neue Animationen angelegt haben.
    this.list = keep.concat(this.list);
  }
}
