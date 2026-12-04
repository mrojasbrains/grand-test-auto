import type { Rect } from './layout';

export interface P2 {
  x: number;
  z: number;
}

const SQRT2 = Math.SQRT2;

class MinHeap {
  private items: number[] = [];
  private prio: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: number, p: number): void {
    this.items.push(item);
    this.prio.push(p);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.prio[parent] <= this.prio[i]) {
        break;
      }
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number {
    const top = this.items[0];
    const lastItem = this.items.pop()!;
    const lastPrio = this.prio.pop()!;
    if (this.items.length > 0) {
      this.items[0] = lastItem;
      this.prio[0] = lastPrio;
      let i = 0;
      const n = this.items.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.prio[l] < this.prio[m]) {
          m = l;
        }
        if (r < n && this.prio[r] < this.prio[m]) {
          m = r;
        }
        if (m === i) {
          break;
        }
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const ti = this.items[a];
    this.items[a] = this.items[b];
    this.items[b] = ti;
    const tp = this.prio[a];
    this.prio[a] = this.prio[b];
    this.prio[b] = tp;
  }
}

export class NavGrid {
  readonly w: number;
  readonly h: number;
  private walk: Uint8Array;
  private base: Uint8Array;

  constructor(readonly bounds: Rect, readonly cell: number) {
    this.w = Math.ceil((bounds.x1 - bounds.x0) / cell);
    this.h = Math.ceil((bounds.z1 - bounds.z0) / cell);
    this.walk = new Uint8Array(this.w * this.h);
    this.base = this.walk;
  }

  // Marks every cell whose centre lies inside the rect (grown by inflate).
  paint(r: Rect, walkable: boolean, inflate = 0): void {
    const x0 = Math.min(r.x0, r.x1) - inflate;
    const x1 = Math.max(r.x0, r.x1) + inflate;
    const z0 = Math.min(r.z0, r.z1) - inflate;
    const z1 = Math.max(r.z0, r.z1) + inflate;
    const i0 = Math.max(0, Math.floor((x0 - this.bounds.x0) / this.cell));
    const i1 = Math.min(this.w - 1, Math.ceil((x1 - this.bounds.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((z0 - this.bounds.z0) / this.cell));
    const j1 = Math.min(this.h - 1, Math.ceil((z1 - this.bounds.z0) / this.cell));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = this.bounds.x0 + (i + 0.5) * this.cell;
        const cz = this.bounds.z0 + (j + 0.5) * this.cell;
        if (cx >= x0 && cx <= x1 && cz >= z0 && cz <= z1) {
          this.walk[j * this.w + i] = walkable ? 1 : 0;
        }
      }
    }
  }

  // Freezes the current grid as the base layer; blockers can then be toggled on top.
  snapshotBase(): void {
    this.base = this.walk.slice();
  }

  resetToBase(): void {
    this.walk = this.base.slice();
  }

  private idx(x: number, z: number): number {
    const i = Math.floor((x - this.bounds.x0) / this.cell);
    const j = Math.floor((z - this.bounds.z0) / this.cell);
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) {
      return -1;
    }
    return j * this.w + i;
  }

  private center(k: number): P2 {
    const i = k % this.w;
    const j = Math.floor(k / this.w);
    return { x: this.bounds.x0 + (i + 0.5) * this.cell, z: this.bounds.z0 + (j + 0.5) * this.cell };
  }

  isWalkable(x: number, z: number): boolean {
    const k = this.idx(x, z);
    return k >= 0 && this.walk[k] === 1;
  }

  nearestWalkable(x: number, z: number): P2 {
    if (this.isWalkable(x, z)) {
      return { x, z };
    }
    const k0 = this.idx(x, z);
    const i0 = k0 >= 0 ? k0 % this.w : Math.floor((x - this.bounds.x0) / this.cell);
    const j0 = k0 >= 0 ? Math.floor(k0 / this.w) : Math.floor((z - this.bounds.z0) / this.cell);
    for (let rad = 1; rad < 40; rad++) {
      let best = -1;
      let bestD = Infinity;
      for (let dj = -rad; dj <= rad; dj++) {
        for (let di = -rad; di <= rad; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) {
            continue;
          }
          const i = i0 + di;
          const j = j0 + dj;
          if (i < 0 || j < 0 || i >= this.w || j >= this.h) {
            continue;
          }
          const k = j * this.w + i;
          if (this.walk[k] !== 1) {
            continue;
          }
          const c = this.center(k);
          const d = (c.x - x) ** 2 + (c.z - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        }
      }
      if (best >= 0) {
        return this.center(best);
      }
    }
    return { x, z };
  }

  lineOfSight(a: P2, b: P2): boolean {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / (this.cell * 0.3)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      if (!this.isWalkable(a.x + dx * t, a.z + dz * t)) {
        return false;
      }
    }
    return true;
  }

  findPath(from: P2, to: P2): P2[] {
    const start = this.nearestWalkable(from.x, from.z);
    const goal = this.nearestWalkable(to.x, to.z);
    const sk = this.idx(start.x, start.z);
    const gk = this.idx(goal.x, goal.z);
    if (sk < 0 || gk < 0) {
      return [];
    }
    if (this.lineOfSight(start, goal)) {
      return [goal];
    }
    const n = this.w * this.h;
    const g = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const heap = new MinHeap();
    const gi = gk % this.w;
    const gj = Math.floor(gk / this.w);
    const h = (k: number): number => {
      const di = Math.abs((k % this.w) - gi);
      const dj = Math.abs(Math.floor(k / this.w) - gj);
      return Math.max(di, dj) + (SQRT2 - 1) * Math.min(di, dj);
    };
    g[sk] = 0;
    heap.push(sk, h(sk));
    let found = false;
    while (heap.size > 0) {
      const k = heap.pop();
      if (closed[k]) {
        continue;
      }
      if (k === gk) {
        found = true;
        break;
      }
      closed[k] = 1;
      const i = k % this.w;
      const j = Math.floor(k / this.w);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) {
            continue;
          }
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= this.w || nj >= this.h) {
            continue;
          }
          const nk = nj * this.w + ni;
          if (this.walk[nk] !== 1 || closed[nk]) {
            continue;
          }
          if (di !== 0 && dj !== 0) {
            // No corner cutting.
            if (this.walk[j * this.w + ni] !== 1 || this.walk[nj * this.w + i] !== 1) {
              continue;
            }
          }
          const cost = g[k] + (di !== 0 && dj !== 0 ? SQRT2 : 1);
          if (cost < g[nk]) {
            g[nk] = cost;
            came[nk] = k;
            heap.push(nk, cost + h(nk));
          }
        }
      }
    }
    if (!found) {
      return [];
    }
    const cells: P2[] = [];
    for (let k = gk; k !== -1 && k !== sk; k = came[k]) {
      cells.push(this.center(k));
    }
    cells.reverse();
    cells[cells.length - 1] = goal;
    return this.smooth(start, cells);
  }

  private smooth(start: P2, pts: P2[]): P2[] {
    const out: P2[] = [];
    let anchor = start;
    let i = 0;
    while (i < pts.length) {
      let far = i;
      for (let k = pts.length - 1; k > i; k--) {
        if (this.lineOfSight(anchor, pts[k])) {
          far = k;
          break;
        }
      }
      out.push(pts[far]);
      anchor = pts[far];
      i = far + 1;
    }
    return out;
  }
}
