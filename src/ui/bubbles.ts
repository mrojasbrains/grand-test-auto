import * as THREE from 'three';

interface Bubble {
  el: HTMLDivElement;
  target: THREE.Object3D;
  height: number;
  until: number;
  // Measured once; reading layout every frame is expensive.
  width: number;
}

// Speech bubbles that float above characters' heads.
export class Bubbles {
  private items: Bubble[] = [];
  private v = new THREE.Vector3();
  private now = 0;

  constructor(private layer: HTMLElement) {}

  say(target: THREE.Object3D, text: string, seconds = 2.6, height = 2.25, kind: '' | 'shout' | 'think' = ''): void {
    this.clear(target);
    const el = document.createElement('div');
    el.className = `bubble ${kind}`;
    el.textContent = text;
    this.layer.append(el);
    this.items.push({ el, target, height, until: this.now + seconds, width: 0 });
  }

  clear(target?: THREE.Object3D): void {
    this.items = this.items.filter((b) => {
      if (!target || b.target === target) {
        b.el.remove();
        return false;
      }
      return true;
    });
  }

  isTalking(target: THREE.Object3D): boolean {
    return this.items.some((b) => b.target === target);
  }

  update(dt: number, camera: THREE.Camera, hidden: boolean): void {
    this.now += dt;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.items = this.items.filter((b) => {
      if (this.now > b.until || !b.target.parent) {
        b.el.remove();
        return false;
      }
      b.target.getWorldPosition(this.v);
      this.v.y += b.height;
      this.v.project(camera);
      const off = this.v.z > 1 || Math.abs(this.v.x) > 1.2 || Math.abs(this.v.y) > 1.2;
      b.el.style.display = hidden || off ? 'none' : '';
      // Keep the whole bubble on screen near the edges.
      if (b.width === 0 && !hidden && !off) {
        b.width = b.el.offsetWidth;
      }
      const half = b.width / 2 + 6;
      const x = Math.min(Math.max(((this.v.x + 1) / 2) * w, half), w - half);
      b.el.style.transform = `translate(-50%, -100%) translate(${x}px, ${((1 - this.v.y) / 2) * h}px)`;
      return true;
    });
  }
}
