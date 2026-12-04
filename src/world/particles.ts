import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  max: number;
  bounce: number;
  flutter: boolean;
  // Liquid drops flatten into a puddle when they land.
  splat: boolean;
}

const paperGeo = new THREE.PlaneGeometry(0.28, 0.36);
const dropGeo = new THREE.SphereGeometry(0.045, 8, 6);
const cupGeo = new THREE.CylinderGeometry(0.06, 0.045, 0.14, 12);
const splatGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
const bottleGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.18, 8);
const boxGeo = new THREE.BoxGeometry(0.16, 0.1, 0.12);
// Bright yellow so flying notes stand out against the pale floor.
const paperMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#5a4300', side: THREE.DoubleSide, roughness: 0.8, transparent: true });
const coffeeColor = '#5b3418';

// Small throwaway physics bits: flying papers, bottles and boxes.
export class Particles {
  private items: Particle[] = [];

  constructor(private scene: THREE.Scene) {}

  private spawn(geo: THREE.BufferGeometry, material: THREE.Material, at: THREE.Vector3, vel: THREE.Vector3, flutter: boolean, life: number, splat = false): void {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.position.copy(at);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.scene.add(mesh);
    this.items.push({
      mesh,
      vel,
      spin: new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4),
      life: 0,
      max: life,
      bounce: flutter || splat ? 0 : 0.35,
      flutter,
      splat,
    });
  }

  papers(at: THREE.Vector3, n = 9): void {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2;
      this.spawn(paperGeo, paperMat.clone(), at.clone().add(new THREE.Vector3(0, 1.3, 0)), new THREE.Vector3(Math.cos(a) * sp, 3 + Math.random() * 2, Math.sin(a) * sp), true, 3.2);
    }
  }

  // A cup flies out and coffee splashes, leaving a small puddle.
  coffee(at: THREE.Vector3): void {
    const a = Math.random() * Math.PI * 2;
    const cup = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.5, transparent: true });
    this.spawn(cupGeo, cup, at.clone().add(new THREE.Vector3(0, 1.2, 0)), new THREE.Vector3(Math.cos(a) * 2, 3.5, Math.sin(a) * 2), false, 4);
    for (let k = 0; k < 12; k++) {
      const b = a + (Math.random() - 0.5) * 1.6;
      const sp = 1 + Math.random() * 2;
      const m = new THREE.MeshStandardMaterial({ color: coffeeColor, roughness: 0.15, transparent: true });
      this.spawn(dropGeo, m, at.clone().add(new THREE.Vector3(0, 1.2, 0)), new THREE.Vector3(Math.cos(b) * sp, 2 + Math.random() * 2, Math.sin(b) * sp), false, 5, true);
    }
    const puddle = new THREE.MeshStandardMaterial({ color: coffeeColor, roughness: 0.1, transparent: true, opacity: 0.9 });
    const p = new THREE.Mesh(splatGeo, puddle);
    p.position.set(at.x + Math.cos(a) * 0.7, 0.014, at.z + Math.sin(a) * 0.7);
    p.scale.setScalar(0.01);
    p.receiveShadow = true;
    this.scene.add(p);
    this.items.push({ mesh: p, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, max: 7, bounce: 0, flutter: false, splat: false });
    p.userData.puddle = true;
  }

  clutter(at: THREE.Vector3, n = 10): void {
    const colors = ['#e63946', '#f1faee', '#a8dadc', '#457b9d', '#ffb703', '#8ecae6'];
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 2.5;
      const m = new THREE.MeshStandardMaterial({ color: colors[k % colors.length], roughness: 0.4, transparent: true });
      this.spawn(k % 2 ? bottleGeo : boxGeo, m, at.clone().add(new THREE.Vector3(0, 1.0, 0)), new THREE.Vector3(Math.cos(a) * sp, 2.5 + Math.random() * 2.5, Math.sin(a) * sp), false, 4);
    }
  }

  update(dt: number): void {
    this.items = this.items.filter((p) => {
      p.life += dt;
      if (p.mesh.userData.puddle) {
        // Grows as the splash lands, then fades.
        p.mesh.scale.setScalar(0.45 * Math.min(1, Math.max(0, (p.life - 0.35) / 0.4)) + 0.01);
        (p.mesh.material as THREE.MeshStandardMaterial).opacity = 0.9 * Math.max(0, Math.min(1, (p.max - p.life) / 1.5));
        if (p.life >= p.max) {
          this.scene.remove(p.mesh);
          (p.mesh.material as THREE.Material).dispose();
          return false;
        }
        return true;
      }
      if (p.flutter) {
        p.vel.y = Math.max(p.vel.y - 6 * dt, -0.9);
        p.vel.x *= 1 - dt * 1.2;
        p.vel.z *= 1 - dt * 1.2;
        p.mesh.position.x += Math.sin(p.life * 5 + p.spin.x) * dt * 0.6;
      } else {
        p.vel.y -= 14 * dt;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03;
        if (p.splat) {
          p.vel.set(0, 0, 0);
          p.spin.set(0, 0, 0);
          p.mesh.rotation.set(0, 0, 0);
          p.mesh.scale.set(1.6, 0.15, 1.6);
        } else if (p.flutter) {
          p.vel.set(0, 0, 0);
          p.spin.set(0, 0, 0);
          p.mesh.rotation.x = -Math.PI / 2;
        } else {
          p.vel.y = -p.vel.y * p.bounce;
          p.vel.x *= 0.6;
          p.vel.z *= 0.6;
          p.spin.multiplyScalar(0.6);
        }
      }
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      const fade = Math.max(0, Math.min(1, (p.max - p.life) / 0.6));
      (p.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
      if (p.life >= p.max) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        return false;
      }
      return true;
    });
  }
}
