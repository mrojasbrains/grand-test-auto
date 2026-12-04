import { ROOMS, type RoomId } from '../data/rooms';
import { AREAS, GARDEN, type Rect } from '../world/layout';

export interface MinimapState {
  player: { x: number; z: number; heading: number };
  patient?: { x: number; z: number; following: boolean };
  path?: Array<{ x: number; z: number }>;
  wrongRooms: Set<RoomId>;
  openRoom: (id: RoomId) => boolean;
  time: number;
}

const VIEW: Rect = { x0: -31, z0: -18, x1: 31, z1: 28 };

export class Minimap {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scale = 1;
  private ox = 0;
  private oy = 0;

  constructor(onPick: (x: number, z: number) => void) {
    this.el = document.createElement('canvas');
    this.el.className = 'minimap';
    this.ctx = this.el.getContext('2d')!;
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const r = this.el.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * this.el.width;
      const py = ((e.clientY - r.top) / r.height) * this.el.height;
      onPick((px - this.ox) / this.scale + VIEW.x0, (py - this.oy) / this.scale + VIEW.z0);
    });
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.el.clientWidth * dpr);
    const h = Math.round(this.el.clientHeight * dpr);
    if (w > 0 && (this.el.width !== w || this.el.height !== h)) {
      this.el.width = w;
      this.el.height = h;
    }
    const vw = VIEW.x1 - VIEW.x0;
    const vh = VIEW.z1 - VIEW.z0;
    this.scale = Math.min(this.el.width / vw, this.el.height / vh);
    this.ox = (this.el.width - vw * this.scale) / 2;
    this.oy = (this.el.height - vh * this.scale) / 2;
  }

  private px(x: number): number {
    return this.ox + (x - VIEW.x0) * this.scale;
  }

  private py(z: number): number {
    return this.oy + (z - VIEW.z0) * this.scale;
  }

  draw(s: MinimapState): void {
    this.resize();
    const c = this.ctx;
    const W = this.el.width;
    const H = this.el.height;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(14,22,30,0.88)';
    c.fillRect(0, 0, W, H);

    c.fillStyle = '#2f5d3a';
    c.fillRect(this.px(GARDEN.x0), this.py(GARDEN.z0), (GARDEN.x1 - GARDEN.x0) * this.scale, (GARDEN.z1 - GARDEN.z0) * this.scale);

    for (const a of AREAS) {
      if (a.kind === 'garden') {
        continue;
      }
      const r = a.rect;
      const x = this.px(r.x0);
      const y = this.py(r.z0);
      const w = (r.x1 - r.x0) * this.scale;
      const h = (r.z1 - r.z0) * this.scale;
      let fill = '#3a4654';
      if (a.kind === 'corridor') {
        fill = '#56636f';
      }
      if (a.roomId) {
        fill = s.openRoom(a.roomId) ? ROOMS[a.roomId].color : '#2a323b';
      }
      c.fillStyle = fill;
      c.globalAlpha = a.roomId && s.openRoom(a.roomId) ? 0.85 : 1;
      c.fillRect(x + 1, y + 1, w - 2, h - 2);
      c.globalAlpha = 1;
      const fs = Math.max(10, Math.round(this.scale * 2.7));
      c.font = `400 ${fs}px "Bebas Neue", Impact, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = a.roomId && !s.openRoom(a.roomId) ? 'rgba(255,255,255,0.3)' : '#ffffff';
      if (a.kind !== 'corridor') {
        c.fillText(a.label, x + w / 2, y + h / 2);
      }
      if (a.roomId && s.wrongRooms.has(a.roomId)) {
        c.strokeStyle = '#ff3b30';
        c.lineWidth = Math.max(2, this.scale * 0.5);
        const m = Math.min(w, h) * 0.25;
        c.beginPath();
        c.moveTo(x + w / 2 - m, y + h / 2 - m);
        c.lineTo(x + w / 2 + m, y + h / 2 + m);
        c.moveTo(x + w / 2 + m, y + h / 2 - m);
        c.lineTo(x + w / 2 - m, y + h / 2 + m);
        c.stroke();
      }
    }

    if (s.path && s.path.length > 0) {
      c.strokeStyle = 'rgba(255,214,10,0.9)';
      c.lineWidth = Math.max(2, this.scale * 0.35);
      c.setLineDash([this.scale * 0.8, this.scale * 0.6]);
      c.beginPath();
      c.moveTo(this.px(s.player.x), this.py(s.player.z));
      for (const p of s.path) {
        c.lineTo(this.px(p.x), this.py(p.z));
      }
      c.stroke();
      c.setLineDash([]);
    }

    if (s.patient && !s.patient.following) {
      const pulse = 1 + Math.sin(s.time * 5) * 0.25;
      c.fillStyle = 'rgba(255,214,10,0.35)';
      c.beginPath();
      c.arc(this.px(s.patient.x), this.py(s.patient.z), this.scale * 2.4 * pulse, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffd60a';
      c.strokeStyle = '#000';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(this.px(s.patient.x), this.py(s.patient.z), this.scale * 1.1, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    const p = s.player;
    c.save();
    c.translate(this.px(p.x), this.py(p.z));
    c.rotate(-p.heading + Math.PI);
    const k = this.scale * 1.5;
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#0b1622';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, -k * 1.2);
    c.lineTo(k * 0.85, k);
    c.lineTo(0, k * 0.5);
    c.lineTo(-k * 0.85, k);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }
}
