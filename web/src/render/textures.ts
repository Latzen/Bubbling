// Alle Grafiken werden zur Laufzeit gezeichnet, es gibt keine Bilddateien.
import type { ColorId, Shape, Special } from '../game/rules';

export const COLORS: Record<ColorId, string> = {
  red: '#ff4658',
  green: '#1fae4f',
  blue: '#2f7dff',
  yellow: '#ffe034',
  orange: '#ff8a1c',
  mint: '#9cf7d2',
  purple: '#9b52f2',
  pink: '#ff79cb',
};

export const colorNumber = (c: ColorId) => parseInt(COLORS[c].slice(1), 16);

/** Kantenlänge der Zeichenfläche; die Form selbst füllt davon SHAPE_FILL. */
const S = 256;
export const SHAPE_FILL = 224 / S;

function canvas(size = S): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

function path(ctx: CanvasRenderingContext2D, shape: Shape, inset = 0): void {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(128, 128, 112 - inset, 0, Math.PI * 2);
  } else if (shape === 'square') {
    ctx.roundRect(24 + inset, 24 + inset, 208 - inset * 2, 208 - inset * 2, 46 - inset / 2);
  } else {
    const top = [128, 14 + inset * 1.6];
    const right = [244 - inset * 1.4, 224 - inset];
    const left = [12 + inset * 1.4, 224 - inset];
    ctx.moveTo((left[0] + top[0]) / 2, (left[1] + top[1]) / 2);
    ctx.arcTo(top[0], top[1], right[0], right[1], 30);
    ctx.arcTo(right[0], right[1], left[0], left[1], 30);
    ctx.arcTo(left[0], left[1], top[0], top[1], 30);
  }
  ctx.closePath();
}

/** Hellt (t > 0) oder dunkelt (t < 0) eine Farbe ab. */
function shade(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v: number) => Math.round(t > 0 ? v + (255 - v) * t : v * (1 + t));
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
}

function gloss(ctx: CanvasRenderingContext2D, shape: Shape): void {
  const [x, y] = shape === 'triangle' ? [103, 112] : shape === 'square' ? [86, 70] : [88, 74];
  const angle = shape === 'triangle' ? -1.05 : -0.7;
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.ellipse(x, y, shape === 'triangle' ? 36 : 40, 20, angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.arc(x - 22, y + (shape === 'triangle' ? 50 : 36), 8, 0, Math.PI * 2);
  ctx.fill();
}

function body(ctx: CanvasRenderingContext2D, shape: Shape, fill: string | CanvasGradient): void {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 10, 30, 0.38)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 9;
  path(ctx, shape);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

export function shapeCanvas(shape: Shape, color: ColorId): HTMLCanvasElement {
  const [c, ctx] = canvas();
  const base = COLORS[color];
  const g = ctx.createRadialGradient(95, 85, 10, 128, 135, 150);
  g.addColorStop(0, shade(base, 0.45));
  g.addColorStop(0.5, base);
  g.addColorStop(1, shade(base, -0.3));
  body(ctx, shape, g);
  path(ctx, shape, 7);
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.stroke();
  gloss(ctx, shape);
  return c;
}

export function jokerCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas();
  const g = ctx.createConicGradient(0, 128, 128);
  const stops = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), COLORS[s]));
  body(ctx, 'circle', g);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 30 : 68;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(128 + Math.cos(a) * r, 132 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(30,20,60,0.45)';
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();
  gloss(ctx, 'circle');
  return c;
}

export function bombCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas();
  const g = ctx.createRadialGradient(95, 100, 10, 128, 140, 120);
  g.addColorStop(0, '#6a7088');
  g.addColorStop(0.5, '#2b2f42');
  g.addColorStop(1, '#0d0f1a');
  ctx.save();
  ctx.shadowColor = 'rgba(255, 70, 40, 0.8)';
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.arc(122, 142, 94, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#4a5068';
  ctx.beginPath();
  ctx.roundRect(150, 40, 52, 44, 10);
  ctx.fill();
  ctx.strokeStyle = '#e0b56a';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(180, 46);
  ctx.quadraticCurveTo(192, 12, 224, 26);
  ctx.stroke();
  for (const [r, color] of [[24, '#ff6a2a'], [13, '#ffe66b']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const d = i % 2 ? r * 0.45 : r;
      ctx.lineTo(226 + Math.cos(a) * d, 28 + Math.sin(a) * d);
    }
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(88, 106, 32, 18, -0.7, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

export function iceCanvas(shape: Shape): HTMLCanvasElement {
  const [c, ctx] = canvas();
  path(ctx, shape);
  const g = ctx.createLinearGradient(30, 20, 220, 240);
  g.addColorStop(0, 'rgba(240,252,255,0.85)');
  g.addColorStop(0.45, 'rgba(160,220,255,0.35)');
  g.addColorStop(1, 'rgba(215,244,255,0.75)');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#e9fbff';
  ctx.stroke();
  ctx.save();
  path(ctx, shape);
  ctx.clip();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    ctx.moveTo(128, 145);
    ctx.lineTo(128 + dx * 62, 145 + dy * 62);
    for (const s of [-1, 1]) {
      ctx.moveTo(128 + dx * 36, 145 + dy * 36);
      ctx.lineTo(128 + Math.cos(a + s * 0.45) * 56, 145 + Math.sin(a + s * 0.45) * 56);
    }
  }
  ctx.stroke();
  ctx.restore();
  return c;
}

/** Kleines Abzeichen für die Zeitblase. */
export function clockCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(128);
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#14233f';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.moveTo(64, 34);
  ctx.lineTo(64, 64);
  ctx.lineTo(86, 74);
  ctx.stroke();
  return c;
}

export function ringCanvas(shape: Shape): HTMLCanvasElement {
  const [c, ctx] = canvas();
  path(ctx, shape, -2);
  ctx.shadowColor = '#fff';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 15;
  ctx.stroke();
  return c;
}

export function dotCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(64);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** Durchsichtige Blase für den Hintergrund. */
export function bubbleCanvas(): HTMLCanvasElement {
  const [c, ctx] = canvas(128);
  const g = ctx.createRadialGradient(64, 64, 30, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,0.02)');
  g.addColorStop(1, 'rgba(255,255,255,0.3)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(42, 40, 15, 8, -0.7, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** Vorschaubild für die Anleitung. */
export function specialIcon(special: Special): string {
  if (special === 'joker') return jokerCanvas().toDataURL();
  if (special === 'bomb') return bombCanvas().toDataURL();
  const c = shapeCanvas('circle', special === 'ice' ? 'blue' : 'green');
  const ctx = c.getContext('2d')!;
  if (special === 'ice') ctx.drawImage(iceCanvas('circle'), 0, 0);
  else ctx.drawImage(clockCanvas(), 140, 8, 112, 112);
  return c.toDataURL();
}
