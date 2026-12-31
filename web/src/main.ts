import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-700.css';
import './styles.css';

import { setMuted, sfx, suspendAudio, unlockAudio } from './audio/sound';
import { Game, type GameEvent, type Mode, type RunResult } from './game/engine';
import { DAILY_LENGTHS, START_TIME, memorizeSeconds, type Special } from './game/rules';
import { fill, locale, num, t } from './i18n';
import { Board } from './render/board';
import { shapeCanvas, specialIcon } from './render/textures';
import { load, record, reset, save, type SaveData } from './storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ui = {
  hud: $('hud'),
  hearts: $('hearts'),
  score: $('score'),
  combo: $('combo'),
  time: $('time'),
  timebar: $('timebar'),
  timefill: $('timebar').firstElementChild as HTMLElement,
  subline: $('subline'),
  pause: $<HTMLButtonElement>('pause'),
  toast: $('toast'),
  screen: $('screen'),
  strip: $('strip-area'),
  boardArea: $('board-area'),
  stage: $('stage'),
};

const board = new Board();
let data: SaveData = load();
let game: Game | null = null;
let mode: Mode = 'adventure';
let running = false;
let dailyKey = '';
let lastSecond = 0;
let shownScore = 0;

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------------------------------------------------------------- Bildschirme

type Action = () => void;

/** Baut einen Bildschirm; data-action im HTML verweist auf die Aktion. */
function show(html: string, actions: Record<string, Action>, backdrop: '' | 'dim' | 'solid' = ''): void {
  ui.screen.className = backdrop;
  ui.screen.innerHTML = html ? `<div class="panel">${html}</div>` : '';
  ui.screen.scrollTop = 0;
  for (const el of ui.screen.querySelectorAll<HTMLElement>('[data-action]')) {
    el.addEventListener('click', () => {
      unlockAudio();
      sfx.button();
      actions[el.dataset.action!]();
    });
  }
}

const hideScreen = () => show('', {});

const soundLabel = () => (data.muted ? t.soundOff : t.soundOn);

function toggleSound(): void {
  data.muted = !data.muted;
  setMuted(data.muted);
  save(data);
  sfx.button();
}

let logo = '';

function showMenu(): void {
  running = false;
  game = null;
  board.clear();
  ui.hud.hidden = true;
  ui.toast.hidden = true;
  document.body.dataset.world = '0';

  logo ||= ([['circle', 'pink'], ['triangle', 'yellow'], ['square', 'mint']] as const)
    .map(([s, c]) => `<img alt="" src="${shapeCanvas(s, c).toDataURL()}">`)
    .join('');

  const button = (m: Mode, title: string, sub: string, primary = false) => {
    let info = data.highscores[m] ? fill(t.best, { score: num(data.highscores[m]) }) : '';
    if (m === 'daily') info = data.daily.date === today() ? fill(t.dailyBest, { score: num(data.daily.best) }) : '';
    return `<button class="mode ${primary ? 'primary' : ''}" data-action="${m}"><b>${title}<small>${info}</small></b><span>${sub}</span></button>`;
  };

  show(
    `<div class="logo-shapes">${logo}</div>
     <h1>Bubbling</h1>
     <p class="sub">${t.tagline}</p>
     ${button('adventure', t.adventure, t.adventureSub, true)}
     ${button('memory', t.memory, t.memorySub)}
     ${button('daily', t.daily, t.dailySub)}
     ${button('classic', t.classic, t.classicSub)}
     <div class="button-row">
       <button data-action="help">${t.help}</button>
       <button data-action="stats">${t.stats}</button>
       <button data-action="sound">${soundLabel()}</button>
     </div>`,
    {
      adventure: () => startGame('adventure'),
      memory: () => startGame('memory'),
      daily: () => startGame('daily'),
      classic: () => startGame('classic'),
      help: showHelp,
      stats: () => showStats(),
      sound: () => {
        toggleSound();
        showMenu();
      },
    },
  );
}

const specialCard = (s: Special, prefix = '') =>
  `<div class="special"><img alt="" src="${specialIcon(s)}"><div><b>${prefix}${t.specials[s][0]}</b>${t.specials[s][1]}</div></div>`;

function showHelp(): void {
  show(
    `<h2>${t.help}</h2>
     <ul class="rules">${t.helpRules.map((r) => `<li>${r}</li>`).join('')}</ul>
     <h3>${t.helpSpecials}</h3>
     ${(['clock', 'ice', 'bomb', 'joker'] as const).map((s) => specialCard(s)).join('')}
     <button class="primary" data-action="back">${t.back}</button>`,
    { back: showMenu },
    'dim',
  );
}

function duration(seconds: number): string {
  const s = Math.round(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

const rows = (list: [string, string][]) =>
  `<dl>${list.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;

function showStats(confirmReset = false): void {
  const { highscores: h, stats: s } = data;
  show(
    `<h2>${t.stats}</h2>
     <h3>${t.highscores}</h3>
     ${rows([
       [t.adventure, num(h.adventure)],
       [t.memory, num(h.memory)],
       [t.daily, num(h.daily)],
       [t.classic, num(h.classic)],
     ])}
     ${rows([
       [t.games, num(s.games)],
       [t.sequences, num(s.sequences)],
       [t.perfectCount, num(s.perfect)],
       [t.bestCombo, num(s.bestCombo)],
       [t.timePlayed, duration(s.seconds)],
     ])}
     <button data-action="reset">${confirmReset ? t.resetConfirm : t.reset}</button>
     <button class="primary" data-action="back">${t.back}</button>`,
    {
      back: showMenu,
      reset: () => {
        if (!confirmReset) return showStats(true);
        data = reset(data);
        showStats();
      },
    },
    'dim',
  );
}

function showPause(): void {
  if (!running) return;
  running = false;
  // Deckend, damit man die Pause nicht zum Nachdenken nutzen kann.
  show(
    `<h2>${t.pause}</h2>
     <button class="primary" data-action="resume">${t.resume}</button>
     <button data-action="sound">${soundLabel()}</button>
     <button data-action="restart">${t.restart}</button>
     <button data-action="menu">${t.menu}</button>`,
    pauseActions,
    'solid',
  );
}

const pauseActions: Record<string, Action> = {
  resume: () => {
    hideScreen();
    running = true;
  },
  sound: () => {
    toggleSound();
    running = true;
    showPause();
  },
  restart: () => startGame(mode),
  menu: showMenu,
};

// ---------------------------------------------------------------- Spiel

function startGame(next: Mode): void {
  mode = next;
  dailyKey = today();
  game = new Game({ mode, dailyKey });
  lastSecond = START_TIME;
  shownScore = 0;
  document.body.dataset.world = '0';
  ui.hud.hidden = false;
  ui.toast.hidden = true;
  ui.combo.hidden = true;
  ui.score.textContent = '0';
  hideScreen();
  board.clear();
  layout();
  running = true;
  handle(game.start());
  updateHud();
}

function toast(title: string, text = ''): void {
  ui.toast.innerHTML = `<strong>${title}</strong>${text}`;
  ui.toast.hidden = false;
  // Animation neu starten.
  ui.toast.style.animation = 'none';
  void ui.toast.offsetWidth;
  ui.toast.style.animation = '';
}

function timeDelta(seconds: number): void {
  document.getElementById('time-delta')?.remove();
  const el = document.createElement('div');
  el.id = 'time-delta';
  el.textContent = (seconds > 0 ? '+' : '−') + num(Math.abs(seconds), 1);
  el.style.color = seconds > 0 ? '#8dffa8' : '#ff8b8b';
  ui.hud.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}

function showCombo(combo: number, multiplier: number): void {
  ui.combo.hidden = multiplier <= 1;
  if (multiplier <= 1) return;
  ui.combo.textContent = `${fill(t.combo, { n: combo })} · ×${multiplier.toLocaleString(locale)}`;
  ui.combo.classList.remove('pop');
  void ui.combo.offsetWidth;
  ui.combo.classList.add('pop');
}

/** Karte zwischen zwei Welten; die Uhr steht, bis man weiterspielt. */
function worldCard(worldIndex: number, adds: Special): void {
  running = false;
  show(
    `<h2>${fill(t.world, { n: worldIndex + 1, name: t.worlds[worldIndex] })}</h2>
     ${specialCard(adds, `${t.newSpecial}: `)}
     <button class="primary" data-action="resume">${t.resume}</button>`,
    pauseActions,
    'dim',
  );
  // Kurz sperren, damit ein hektischer Tipp die Karte nicht sofort schließt.
  const button = ui.screen.querySelector('button')!;
  button.disabled = true;
  setTimeout(() => (button.disabled = false), 700);
}

function handle(events: GameEvent[]): void {
  if (!game) return;
  for (const event of events) {
    switch (event.type) {
      case 'roundStart':
        board.startRound(event.sequence, event.tiles, game.layoutRng);
        if (game.mode === 'memory') board.showMemorizeTime(memorizeSeconds(event.sequence.length));
        break;
      case 'boardReady':
        if (game.mode === 'memory') board.hideSequence();
        board.revealTiles();
        break;
      case 'peek':
        board.peek();
        board.showMemorizeTime(memorizeSeconds(game.sequence.length));
        break;
      case 'mark':
        board.mark(event.tileId, event.order);
        sfx.tap(event.order);
        break;
      case 'unmark':
        board.unmark(event.tileId);
        sfx.unmark();
        break;
      case 'crack':
        board.crack(event.tileId);
        sfx.crack();
        break;
      case 'bomb':
        board.explode(event.tileId);
        showCombo(0, 1);
        timeDelta(-event.penalty);
        sfx.bomb();
        navigator.vibrate?.(150);
        break;
      case 'solved': {
        sfx.solved(event.tileIds.length, event.rating, event.combo);
        const last = board.burst(event.tileIds, event.combo);
        const big = Math.min(innerWidth, 560) / 11;
        board.floatText(`+${num(event.points)}`, last.x, last.y, '#ffffff', big * 0.9);
        const { x, y } = board.center;
        if (event.rating === 'perfect') board.floatText(t.perfect, x, y, '#8dff9e', big * 1.25, 0.1);
        if (event.rating === 'good') board.floatText(t.good, x, y, '#bfe9ff', big, 0.1);
        showCombo(event.combo, event.multiplier);
        const gained = event.timeGained + event.clockBonus;
        if (gained > 0) timeDelta(gained);
        if (event.clockBonus) sfx.clock();
        break;
      }
      case 'mistake':
        board.mistake();
        showCombo(0, 1);
        timeDelta(-event.penalty);
        sfx.mistake();
        navigator.vibrate?.([60, 40, 60]);
        break;
      case 'levelUp':
        toast(
          event.suddenDeath ? t.suddenDeath : fill(t.level, { n: event.levelIndex + 1 }),
          event.suddenDeath ? t.suddenDeathInfo : `+${num(event.timeGained)} s`,
        );
        sfx.levelUp();
        break;
      case 'worldUp':
        document.body.dataset.world = String(event.worldIndex);
        if (event.adds) worldCard(event.worldIndex, event.adds);
        else toast(fill(t.world, { n: event.worldIndex + 1, name: t.worlds[event.worldIndex] }));
        sfx.levelUp();
        break;
      case 'gameOver':
        endGame(event.reason, event.result);
        break;
    }
  }
  updateHud();
}

function updateHud(): void {
  if (!game) return;
  const low = game.timeLeft < 10;
  ui.hearts.textContent = '♥'.repeat(Math.max(game.lives, 0));
  ui.time.textContent = num(Math.max(game.timeLeft, 0), 1);
  ui.time.classList.toggle('low', low);
  ui.timebar.classList.toggle('low', low);
  ui.timefill.style.transform = `scaleX(${Math.min(Math.max(game.timeLeft / START_TIME, 0), 1)})`;
  let subline = fill(t.world, { n: game.worldIndex + 1, name: t.worlds[game.worldIndex] });
  if (game.mode === 'daily') subline = fill(t.round, { n: game.round + 1, total: DAILY_LENGTHS.length });
  else if (game.level.suddenDeath) subline = `${t.suddenDeath} · ${subline}`;
  else subline = `${fill(t.level, { n: game.levelIndex + 1 })} · ${subline}`;
  ui.subline.textContent = subline;
}

function shareText(result: RunResult): string {
  const date = new Date(`${dailyKey}T12:00:00`).toLocaleDateString(locale);
  const hits = '🫧'.repeat(Math.ceil(result.sequences / 4));
  return `Bubbling · ${t.daily} ${date}\n${num(result.score)} ${t.points} · ${result.sequences}/${DAILY_LENGTHS.length} ${t.sequences} · ${t.bestCombo} ${result.bestCombo}\n${hits}`;
}

async function share(text: string, button: HTMLElement): Promise<void> {
  try {
    if (navigator.share) return await navigator.share({ text });
  } catch (error) {
    if ((error as Error).name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = t.copied;
  } catch {
    const box = document.createElement('textarea');
    box.value = text;
    box.readOnly = true;
    button.replaceWith(box);
    box.select();
  }
}

function endGame(reason: 'time' | 'lives' | 'done', result: RunResult): void {
  running = false;
  const isBest = record(data, result, dailyKey);
  if (reason === 'done') sfx.victory();
  else sfx.gameOver();
  ui.score.textContent = num(result.score);
  const title = reason === 'done' ? t.done : reason === 'time' ? t.timeUp : t.noLives;

  // Erst die letzte Animation zeigen, dann das Ergebnis.
  const finished = game;
  setTimeout(() => {
    if (game !== finished) return;
    board.clear();
    show(
      `<h2>${title}</h2>
       <div class="big-score">${num(result.score)}</div>
       ${isBest ? `<div class="badge">${t.newBest}</div>` : ''}
       ${rows([
         [t.sequences, num(result.sequences)],
         [t.perfectCount, num(result.perfect)],
         [t.bestCombo, num(result.bestCombo)],
       ])}
       <button class="primary" data-action="again">${t.again}</button>
       ${result.mode === 'daily' ? `<button data-action="share">${t.share}</button>` : ''}
       <button data-action="menu">${t.menu}</button>`,
      {
        again: () => startGame(result.mode),
        share: () => void share(shareText(result), ui.screen.querySelector('[data-action="share"]')!),
        menu: showMenu,
      },
      'dim',
    );
    // Gegen versehentliches Weitertippen.
    const buttons = [...ui.screen.querySelectorAll('button')];
    for (const b of buttons) b.disabled = true;
    setTimeout(() => buttons.forEach((b) => (b.disabled = false)), 600);
  }, 900);
}

// ---------------------------------------------------------------- Schleife und Eingabe

/** Überträgt die Lage der Bereiche aus dem HTML auf das Spielfeld. */
function layout(): void {
  const origin = ui.stage.getBoundingClientRect();
  const rect = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, width: r.width, height: r.height };
  };
  board.app.resize();
  board.setAreas(rect(ui.strip), rect(ui.boardArea));
}

function frame(dt: number): void {
  if (!game) return;
  // Punktzahl zählt sichtbar hoch, auch während eine Weltkarte offen ist.
  if (shownScore !== game.score && game.phase !== 'over') {
    shownScore += Math.ceil((game.score - shownScore) * Math.min(dt * 10, 1));
    ui.score.textContent = num(shownScore);
  }
  if (!running) return;
  board.advanceMemorize(dt);
  handle(game.tick(dt));

  const second = Math.ceil(game.timeLeft);
  if (second !== lastSecond) {
    if (second < lastSecond && second <= 9 && second > 0 && game.phase !== 'over') sfx.tick();
    lastSecond = second;
  }
}

async function main(): Promise<void> {
  document.documentElement.lang = locale.slice(0, 2);
  ui.pause.textContent = '❚❚';
  ui.pause.setAttribute('aria-label', t.pause);
  setMuted(data.muted);
  await Promise.all([document.fonts.load('500 20px Fredoka'), document.fonts.load('700 20px Fredoka')]).catch(() => {});
  await board.init(ui.stage);
  layout();

  board.app.ticker.add((ticker) => frame(Math.min(ticker.deltaMS / 1000, 0.1)));

  board.app.canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!running || !game) return;
    unlockAudio();
    const r = board.app.canvas.getBoundingClientRect();
    const id = board.tileAt(e.clientX - r.left, e.clientY - r.top);
    if (id !== null) handle(game.tap(id));
  });
  ui.pause.addEventListener('click', showPause);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') showPause();
  });
  addEventListener('resize', () => requestAnimationFrame(layout));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    showPause();
    suspendAudio();
  });
  // Auf Touchgeräten erlaubt erst das Loslassen den Ton.
  addEventListener('pointerup', unlockAudio, { capture: true });

  showMenu();

  if (import.meta.env.DEV) Object.assign(window, { bubbling: { game: () => game, board } });
}

void main();
