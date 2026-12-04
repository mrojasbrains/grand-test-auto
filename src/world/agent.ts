import * as THREE from 'three';
import type { Character } from './character';
import type { NavGrid, P2 } from './nav';

function wrapAngle(a: number): number {
  let x = a;
  while (x > Math.PI) {
    x -= Math.PI * 2;
  }
  while (x < -Math.PI) {
    x += Math.PI * 2;
  }
  return x;
}

export class Agent {
  path: P2[] = [];
  heading: number;
  private desiredHeading: number;

  constructor(readonly ch: Character, public maxSpeed: number) {
    this.heading = ch.root.rotation.y;
    this.desiredHeading = this.heading;
  }

  get pos(): THREE.Vector3 {
    return this.ch.root.position;
  }

  place(x: number, z: number, facing: number): void {
    this.pos.set(x, 0, z);
    this.path = [];
    this.heading = facing;
    this.desiredHeading = facing;
    this.ch.root.rotation.y = facing;
    this.ch.speed = 0;
  }

  faceTowards(x: number, z: number): void {
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    if (dx * dx + dz * dz > 1e-4) {
      this.desiredHeading = Math.atan2(dx, dz);
    }
  }

  distanceTo(x: number, z: number): number {
    return Math.hypot(x - this.pos.x, z - this.pos.z);
  }

  // Walks towards a point; returns the distance still left to it.
  stepTowards(x: number, z: number, speed: number, dt: number): number {
    const dx = x - this.pos.x;
    const dz = z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const step = Math.min(d, speed * dt);
    if (d > 1e-4) {
      this.pos.x += (dx / d) * step;
      this.pos.z += (dz / d) * step;
      this.desiredHeading = Math.atan2(dx, dz);
    }
    this.ch.speed = dt > 0 ? step / dt : 0;
    return d - step;
  }

  // Follows the current path; returns true while still moving.
  update(dt: number): boolean {
    let moving = false;
    if (this.path.length > 0) {
      let budget = this.maxSpeed * dt;
      let travelled = 0;
      while (budget > 1e-5 && this.path.length > 0) {
        const t = this.path[0];
        const dx = t.x - this.pos.x;
        const dz = t.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d <= budget) {
          this.pos.x = t.x;
          this.pos.z = t.z;
          budget -= d;
          travelled += d;
          this.path.shift();
        } else {
          this.pos.x += (dx / d) * budget;
          this.pos.z += (dz / d) * budget;
          travelled += budget;
          budget = 0;
        }
        if (d > 1e-3) {
          this.desiredHeading = Math.atan2(dx, dz);
        }
      }
      this.ch.speed = dt > 0 ? travelled / dt : 0;
      moving = true;
    }
    this.turn(dt);
    return moving;
  }

  // Direct keyboard movement with wall sliding.
  moveDirect(dx: number, dz: number, dt: number, nav: NavGrid): void {
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) {
      return;
    }
    this.path = [];
    const sx = (dx / len) * this.maxSpeed * dt;
    const sz = (dz / len) * this.maxSpeed * dt;
    let moved = 0;
    if (nav.isWalkable(this.pos.x + sx, this.pos.z)) {
      this.pos.x += sx;
      moved += Math.abs(sx);
    }
    if (nav.isWalkable(this.pos.x, this.pos.z + sz)) {
      this.pos.z += sz;
      moved += Math.abs(sz);
    }
    this.desiredHeading = Math.atan2(dx, dz);
    this.ch.speed = moved > 0 ? this.maxSpeed : 0;
    this.turn(dt);
  }

  idle(dt: number): void {
    this.ch.speed = 0;
    this.turn(dt);
  }

  private turn(dt: number): void {
    const diff = wrapAngle(this.desiredHeading - this.heading);
    this.heading = wrapAngle(this.heading + diff * Math.min(1, dt * 12));
    this.ch.root.rotation.y = this.heading;
  }
}
