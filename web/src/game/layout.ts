// Verteilt die Formen zufällig und ohne Überlappung auf dem Spielfeld.

export interface Point {
  x: number;
  y: number;
}

/** Liefert Mittelpunkte in einem Feld der Größe width × height für Formen der Größe size. */
export function placeTiles(
  count: number,
  width: number,
  height: number,
  size: number,
  rng: () => number = Math.random,
): Point[] {
  const half = size / 2;
  const gap = size * 1.12;
  const rangeX = Math.max(width - size, 0);
  const rangeY = Math.max(height - size, 0);

  for (let attempt = 0; attempt < 50; attempt++) {
    const points: Point[] = [];
    for (let tries = 0; points.length < count && tries < 200; tries++) {
      const p = { x: half + rng() * rangeX, y: half + rng() * rangeY };
      if (points.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= gap)) points.push(p);
    }
    if (points.length === count) return points;
  }

  // Sehr kleines Feld: als Raster anordnen.
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  return Array.from({ length: count }, (_, i) => ({
    x: ((i % cols) + 0.5) * (width / cols),
    y: (Math.floor(i / cols) + 0.5) * (height / rows),
  }));
}
