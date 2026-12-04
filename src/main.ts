import '@fontsource/bebas-neue';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import './style.css';
import { Game } from './game/game';
import { loadAssets } from './world/assets';

async function boot(): Promise<void> {
  const ui = document.getElementById('ui')!;
  const loading = document.createElement('div');
  loading.className = 'loading';
  const label = document.createElement('div');
  label.textContent = 'CLOCKING IN...';
  const bar = document.createElement('div');
  bar.className = 'bar';
  const fill = document.createElement('div');
  bar.append(fill);
  const col = document.createElement('div');
  col.style.display = 'grid';
  col.style.justifyItems = 'center';
  col.append(label, bar);
  loading.append(col);
  ui.append(loading);
  await Promise.all([
    document.fonts.load('400 92px "Bebas Neue"'),
    document.fonts.load('500 26px Inter'),
    document.fonts.load('700 20px Inter'),
  ]).catch(() => undefined);
  await loadAssets((done, total) => {
    fill.style.width = `${Math.round((done / total) * 100)}%`;
  });
  // Let the loading screen paint before the heavy scene build.
  await new Promise((r) => requestAnimationFrame(() => r(null)));
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const game = new Game(canvas, ui);
  if (import.meta.env.DEV) {
    (window as unknown as { __game: Game }).__game = game;
  }
  loading.remove();
  game.start();
}

void boot();
