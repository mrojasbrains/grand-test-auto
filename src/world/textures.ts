import * as THREE from 'three';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finish(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) {
    t.colorSpace = THREE.SRGBColorSpace;
  }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export function tileTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 512);
  const n = 4;
  const s = 512 / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = 246 + Math.floor(Math.random() * 9);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.10)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    ctx.moveTo(i * s, 0);
    ctx.lineTo(i * s, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * s);
    ctx.lineTo(512, i * s);
    ctx.stroke();
  }
  const t = finish(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function grassTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 9000; k++) {
    const v = 200 + Math.floor(Math.random() * 55);
    ctx.fillStyle = `rgba(${v - 30},${v},${v - 50},0.35)`;
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillRect(x, y, 2, 4 + Math.random() * 4);
  }
  const t = finish(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function woodTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 512);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 512);
  const plank = 64;
  for (let j = 0; j < 512 / plank; j++) {
    const v = 225 + Math.floor(Math.random() * 30);
    ctx.fillStyle = `rgb(${v},${v - 8},${v - 18})`;
    ctx.fillRect(0, j * plank + 1, 512, plank - 2);
    for (let k = 0; k < 14; k++) {
      ctx.strokeStyle = `rgba(120,80,40,${0.04 + Math.random() * 0.06})`;
      ctx.beginPath();
      const y = j * plank + Math.random() * plank;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + 4, 340, y - 4, 512, y + 2);
      ctx.stroke();
    }
  }
  const t = finish(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function labelTexture(title: string, subtitle: string, color: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 192);
  const r = 36;
  ctx.fillStyle = 'rgba(16,24,32,0.92)';
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 180, r);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(6, 6, 22, 180, [r, 0, 0, r]);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '400 92px "Bebas Neue", Impact, sans-serif';
  ctx.fillText(title, 268, subtitle ? 78 : 98);
  if (subtitle) {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '500 26px Inter, sans-serif';
    ctx.fillText(subtitle, 268, 146);
  }
  return finish(c);
}

export function floorDecalTexture(text: string, color: string): THREE.CanvasTexture {
  const [c, ctx] = canvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.85;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '400 150px "Bebas Neue", Impact, sans-serif';
  ctx.fillText(text, 256, 140);
  return finish(c);
}

export type ScreenKind = 'eeg' | 'erp' | 'brain-heat' | 'brain-gray' | 'skull' | 'slices' | 'vitals';

function drawBrain(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, fill: string): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(cx, cy, s, s * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 7; k++) {
    ctx.beginPath();
    const y = cy - s * 0.55 + k * s * 0.18;
    ctx.moveTo(cx - s * 0.8, y);
    for (let x = -0.8; x <= 0.8; x += 0.1) {
      ctx.lineTo(cx + x * s, y + Math.sin(x * 9 + k) * s * 0.06);
    }
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(cx, cy - s * 0.78);
  ctx.lineTo(cx, cy + s * 0.78);
  ctx.stroke();
  ctx.restore();
}

export class Screen {
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private t = 0;
  private acc = 0;

  constructor(readonly kind: ScreenKind, private accent: string) {
    const [c, ctx] = canvas(384, 256);
    this.ctx = ctx;
    this.texture = finish(c);
    this.draw();
  }

  update(dt: number): void {
    this.t += dt;
    this.acc += dt;
    const animated = this.kind === 'eeg' || this.kind === 'vitals' || this.kind === 'brain-heat';
    if (animated && this.acc > 0.08) {
      this.acc = 0;
      this.draw();
      this.texture.needsUpdate = true;
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    const W = 384;
    const H = 256;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0b1622');
    g.addColorStop(1, '#122436');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = this.accent;
    ctx.fillRect(0, 0, W, 6);
    ctx.lineWidth = 2;
    switch (this.kind) {
      case 'eeg': {
        const colors = ['#5ef2b5', '#7cc6ff', '#ffd166', '#ff8fab', '#b8f2e6', '#c3a6ff'];
        for (let ch = 0; ch < 6; ch++) {
          ctx.strokeStyle = colors[ch];
          ctx.beginPath();
          const y0 = 30 + ch * 38;
          for (let x = 0; x < W; x += 3) {
            const p = x * 0.08 + this.t * 6 + ch * 2;
            const y = y0 + Math.sin(p) * 7 + Math.sin(p * 2.7 + ch) * 4 + Math.sin(p * 0.6) * 3;
            if (x === 0) {
              ctx.moveTo(x, y);
            } else {
              ctx.lineTo(x, y);
            }
          }
          ctx.stroke();
        }
        break;
      }
      case 'erp': {
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.beginPath();
        ctx.moveTo(20, 140);
        ctx.lineTo(W - 20, 140);
        ctx.moveTo(70, 30);
        ctx.lineTo(70, 230);
        ctx.stroke();
        ctx.strokeStyle = '#5ef2b5';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let x = 0; x <= 300; x += 2) {
          const t = x / 300;
          const y =
            140 - 50 * Math.exp(-(((t - 0.18) / 0.05) ** 2)) + 70 * Math.exp(-(((t - 0.35) / 0.07) ** 2)) -
            90 * Math.exp(-(((t - 0.6) / 0.1) ** 2));
          if (x === 0) {
            ctx.moveTo(70 + x, y);
          } else {
            ctx.lineTo(70 + x, y);
          }
        }
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '600 20px Inter, sans-serif';
        ctx.fillText('P300', 238, 54);
        break;
      }
      case 'brain-heat': {
        drawBrain(ctx, W / 2, H / 2 + 6, 92, '#5b6b7a');
        const blobs = [
          [-30, -20, '#ff3b30'],
          [40, 10, '#ffcc00'],
          [-10, 35, '#ff9500'],
        ] as const;
        for (const [dx, dy, col] of blobs) {
          const pulse = 22 + Math.sin(this.t * 3 + dx) * 6;
          const rg = ctx.createRadialGradient(W / 2 + dx, H / 2 + dy, 2, W / 2 + dx, H / 2 + dy, pulse);
          rg.addColorStop(0, col);
          rg.addColorStop(1, 'rgba(255,0,0,0)');
          ctx.fillStyle = rg;
          ctx.fillRect(0, 0, W, H);
        }
        break;
      }
      case 'brain-gray': {
        drawBrain(ctx, W / 2, H / 2 + 6, 96, '#b9c2cc');
        break;
      }
      case 'skull': {
        ctx.fillStyle = '#d7e3ee';
        ctx.beginPath();
        ctx.ellipse(W / 2, H / 2 - 10, 80, 92, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#122436';
        ctx.beginPath();
        ctx.ellipse(W / 2 - 30, H / 2 + 5, 20, 16, 0, 0, Math.PI * 2);
        ctx.ellipse(W / 2 + 30, H / 2 + 5, 20, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d7e3ee';
        ctx.fillRect(W / 2 - 40, H / 2 + 60, 80, 30);
        break;
      }
      case 'slices': {
        for (let k = 0; k < 6; k++) {
          const x = 40 + (k % 3) * 110;
          const y = 50 + Math.floor(k / 3) * 110;
          ctx.fillStyle = '#c7d2dc';
          ctx.beginPath();
          ctx.ellipse(x + 30, y + 20, 40 - k * 2, 46 - k * 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#7d8b99';
          ctx.beginPath();
          ctx.ellipse(x + 30, y + 20, 30 - k * 2, 36 - k * 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'vitals': {
        ctx.strokeStyle = '#5ef2b5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let x = 0; x < W; x += 2) {
          const p = (x / W + this.t * 0.6) % 1;
          let y = 110;
          if (p > 0.42 && p < 0.45) {
            y = 40;
          } else if (p > 0.45 && p < 0.48) {
            y = 150;
          }
          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.fillStyle = '#5ef2b5';
        ctx.font = '700 44px Inter, sans-serif';
        ctx.fillText('72', 24, 220);
        ctx.fillStyle = '#7cc6ff';
        ctx.fillText('98%', 150, 220);
        break;
      }
    }
  }
}
