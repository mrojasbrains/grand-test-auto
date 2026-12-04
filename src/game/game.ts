import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CASES, PRACTICE_CASE, casesFor, type CaseDef } from '../data/cases';
import { ROOMS, isRoomOpen, type Difficulty, type RoomId } from '../data/rooms';
import { Agent } from '../world/agent';
import { BOSS_LOOK, Character, INTERN_LOOK } from '../world/character';
import { BUMP_REACTIONS, Crowd, resolveCollisions, type Body, type BumpReaction } from '../world/crowd';
import { Gags, VENDING_SPOTS } from '../world/gags';
import { buildHospital, type Hospital } from '../world/hospital';
import { BOSS_SPOT, PATIENT_SPOTS, PLAYER_START, insideRoom, type Spot } from '../world/layout';
import type { P2 } from '../world/nav';
import { Particles } from '../world/particles';
import { Bubbles } from '../ui/bubbles';
import { Hud, type CaseOutcome, type DialogueLine } from '../ui/hud';
import { portraitFor } from '../ui/portrait';
import { sfx } from '../ui/sfx';
import { TIER_NAMES, initialTier, saveTier, settingsFor, type Tier } from './quality';

type Phase = 'menu' | 'briefing' | 'seek' | 'escort' | 'scanning' | 'result' | 'leaving';
type RunMode = Difficulty | 'practice';

const CASE_SECONDS = 100;
const CASES_PER_RUN = 3;
const BASE_POINTS = 10;
const CLUE_COSTS = [4, 3];
const WRONG_ROOM_COST = 4;
const MAX_STRIKES = 3;

interface RunState {
  mode: RunMode;
  cases: CaseDef[];
  index: number;
  total: number;
  strikes: number;
  outcomes: CaseOutcome[];
}

interface CaseState {
  def: CaseDef;
  timeLeft: number;
  cluesUsed: number;
  wrong: Set<RoomId>;
  promptedRoom: RoomId | null;
  scanRoom: RoomId | null;
  scanT: number;
  // Whether this patient will wander off to the vending machine once.
  snacky: boolean;
  calledOut: boolean;
}

interface Slip {
  saved: P2[];
  t: number;
}

// A metal-carrying patient being pulled onto an MRI magnet.
interface Yank {
  t: number;
  roomId: RoomId;
  from: THREE.Vector3;
  to: THREE.Vector3;
  facing: number;
  impact: boolean;
  dropped: boolean;
}

interface Detour {
  stage: 'go' | 'snack';
  t: number;
  machine: P2;
}

const FIRED_REASONS = [
  'Three patients waited so long in the lobby that they started a book club. They have now finished two books and are voting on a third.',
  'You took the full five minutes to do three simple jobs. A ficus in the lobby has applied for your position and is, frankly, the stronger candidate.',
  'Security footage shows you walking past the vending machine eleven times. The vending machine has filed a complaint.',
  'Your patients are still in the corridor. One of them has started a podcast about you. It is doing very well.',
];

const CALL_OUT: Record<string, string> = {
  skateboard: 'Yo! Over here!',
  forgetful: 'Are you... my nephew?',
  levitate: 'I have been expecting you.',
  fidget: 'Is it time? Is it time?',
  mannequin: '...',
};

const FORGET_LINES = ['Wait... why am I here?', 'Did I leave the stove on?', 'Where are my glasses?', 'Who are you again?', 'What year is it?'];
const SNACK_LINES = ['Crisps. Very important.', 'One sec, it ate my coin.', 'Pre-scan snack!', 'Do they have the spicy ones?'];
const METAL_LINE = 'That magnet nearly pulled the metal right out of my leg! Can we try a machine that ISN\'T a giant magnet?';

const WRONG_ROOM_LINES = [
  'Hmm. I don\'t think this is what your boss asked for.',
  'Are you sure? This doesn\'t sound like what Dr. Mehra said.',
  'Is this the right machine? You look nervous.',
  'Wait, this isn\'t the test they told me about.',
];

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class Game {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(42, 1, 0.5, 400);
  private composer: EffectComposer | null = null;
  private hospital: Hospital;
  private hud: Hud;
  private player: Agent;
  private boss: Agent;
  private crowd: Crowd;
  private gags: Gags;
  private particles: Particles;
  private bubbles: Bubbles;
  private playerBody: Body;
  private bossBody: Body;
  private janitorBody: Body;
  private patientBody: Body | null = null;
  private patient: Agent | null = null;
  private slip: Slip | null = null;
  private slipCooldown = 0;
  private yank: Yank | null = null;
  private detour: Detour | null = null;
  private stallT = 0;
  private quirkT = 3;
  private board: THREE.Group | null = null;
  private flipT = -1;
  private quips = new Set<string>();
  private lastQuip = -99;
  private bumps = 0;
  private janitorBumpT = 0;
  private shake = 0;
  private following = false;
  private onMachine = false;
  private trail: P2[] = [];
  private marker = new THREE.Group();
  private pathDots: THREE.InstancedMesh;
  private pathLine: P2[] = [];
  private pathRefresh = 0;
  private clickRing: THREE.Mesh;
  private clickRingT = 1;
  private box: THREE.Mesh;
  private phase: Phase = 'menu';
  private run: RunState | null = null;
  private cs: CaseState | null = null;
  private paused = false;
  private keys = new Set<string>();
  private zoom = 1;
  private time = 0;
  private menuAngle = 0.6;
  private camTarget = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private tier: Tier;
  private tierLocked: boolean;
  private sun!: THREE.DirectionalLight;
  private perfT = 0;
  private perfN = 0;
  // Skip the first measurement window: shaders compile then.
  private perfWarmup = 1;
  private frameNo = 0;
  private minimapT = 0;
  private lastSpot = '';

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    const choice = initialTier();
    this.tier = choice.tier;
    this.tierLocked = choice.locked;

    // Multisampling is the one setting that cannot change later, so the weakest tier skips it.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.tier > 0, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.setupLights();

    this.hospital = buildHospital();
    this.scene.add(this.hospital.root);

    this.player = new Agent(new Character(INTERN_LOOK), 5.4);
    this.player.place(PLAYER_START.x, PLAYER_START.z, PLAYER_START.facing);
    this.scene.add(this.player.ch.root);

    this.boss = new Agent(new Character(BOSS_LOOK), 2);
    this.boss.place(BOSS_SPOT.x, BOSS_SPOT.z, BOSS_SPOT.facing);
    this.scene.add(this.boss.ch.root);

    this.particles = new Particles(this.scene);
    this.crowd = new Crowd(this.scene, this.hospital.nav);
    this.gags = new Gags(this.scene, this.hospital.nav, this.particles);
    this.playerBody = { agent: this.player, radius: 0.38, mass: 3, isPlayer: true };
    this.bossBody = { agent: this.boss, radius: 0.4, mass: Infinity };
    this.janitorBody = { agent: this.gags.janitor, radius: 0.4, mass: 1.5 };

    const layer = document.createElement('div');
    layer.className = 'bubble-layer';
    ui.prepend(layer);
    this.bubbles = new Bubbles(layer);

    // Patient marker: a bobbing diamond plus a ground ring.
    const diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd60a', emissive: '#ffb703', emissiveIntensity: 0.9, roughness: 0.3 }),
    );
    diamond.scale.y = 1.4;
    diamond.name = 'diamond';
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.95, 40),
      new THREE.MeshBasicMaterial({ color: '#ffd60a', transparent: true, opacity: 0.8, side: THREE.DoubleSide, toneMapped: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    ring.name = 'ring';
    this.marker.add(diamond, ring);
    this.marker.visible = false;
    this.scene.add(this.marker);

    this.pathDots = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.16, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffd60a', toneMapped: false, transparent: true, opacity: 0.9 }),
      160,
    );
    this.pathDots.count = 0;
    this.pathDots.frustumCulled = false;
    this.scene.add(this.pathDots);

    this.clickRing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.42, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, toneMapped: false }),
    );
    this.clickRing.position.y = 0.03;
    this.scene.add(this.clickRing);

    this.box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.4), new THREE.MeshStandardMaterial({ color: '#c8a46e', roughness: 0.9 }));
    this.box.castShadow = true;
    this.box.visible = false;
    this.scene.add(this.box);

    this.hud = new Hud(
      ui,
      (x, z) => this.walkTo(x, z),
      () => this.openPause(),
    );

    this.bindInput(canvas);
    window.addEventListener('resize', () => this.resize());
    this.applyTier(this.tier);
  }

  private applyTier(t: Tier): void {
    this.tier = t;
    const s = settingsFor(t);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, s.pixelRatio));
    if (s.ambientOcclusion && !this.composer) {
      this.setupComposer();
    }
    if (!s.ambientOcclusion && this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    const shadow = this.sun.shadow;
    if (shadow.mapSize.x !== s.shadowSize) {
      shadow.mapSize.set(s.shadowSize, s.shadowSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.radius = t === 0 ? 1 : 3;
    this.renderer.shadowMap.autoUpdate = !s.shadowEveryOtherFrame;
    this.renderer.shadowMap.needsUpdate = true;
    this.crowd.setDensity(s.walkers, s.seated);
    this.resize();
  }

  // Watches real frame times and steps quality down while the game runs below ~45 fps.
  // It never steps back up, so it cannot oscillate; the result is remembered for next time.
  private watchPerf(raw: number): void {
    if (this.tierLocked || raw > 0.25 || document.hidden) {
      return;
    }
    this.perfT += raw;
    this.perfN++;
    if (this.perfT < 2) {
      return;
    }
    const avg = this.perfT / this.perfN;
    this.perfT = 0;
    this.perfN = 0;
    if (this.perfWarmup > 0) {
      this.perfWarmup--;
      return;
    }
    if (avg <= 1 / 45) {
      return;
    }
    if (this.tier > 0) {
      this.applyTier((this.tier - 1) as Tier);
      saveTier(this.tier);
      return;
    }
    // Already at the lowest tier: render fewer pixels, down to a floor.
    const pr = this.renderer.getPixelRatio();
    if (avg > 1 / 30 && pr > 0.7) {
      this.renderer.setPixelRatio(Math.max(0.7, pr - 0.15));
      this.resize();
    }
  }

  // ---------------------------------------------------------------- setup

  private setupLights(): void {
    this.scene.background = new THREE.Color('#bfe0ee');
    this.scene.fog = new THREE.Fog('#bfe0ee', 90, 190);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    const hemi = new THREE.HemisphereLight('#e4f4ff', '#7d8a70', 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#ffeed6', 3.0);
    this.sun = sun;
    sun.position.set(-22, 42, 26);
    sun.target.position.set(0, 0, 4);
    sun.castShadow = true;
    const cam = sun.shadow.camera;
    cam.left = -44;
    cam.right = 44;
    cam.top = 36;
    cam.bottom = -36;
    cam.near = 1;
    cam.far = 120;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;
    this.scene.add(sun, sun.target);
  }

  private setupComposer(): void {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, type: THREE.HalfFloatType });
    const composer = new EffectComposer(this.renderer, rt);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
    gtao.blendIntensity = 0.85;
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 16 });
    composer.addPass(gtao);
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Portrait phones need a wider view.
    this.camera.fov = w < h ? 58 : 42;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    let downX = 0;
    let downY = 0;
    let downT = 0;
    canvas.addEventListener('pointerdown', (e) => {
      downX = e.clientX;
      downY = e.clientY;
      downT = performance.now();
    });
    canvas.addEventListener('pointerup', (e) => {
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved < 14 && performance.now() - downT < 600) {
        this.onTap(e.clientX, e.clientY);
      }
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom = THREE.MathUtils.clamp(this.zoom * (e.deltaY > 0 ? 1.08 : 0.92), 0.55, 1.5);
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.key.toLowerCase());
      if (e.key === 'Escape' && this.canAct()) {
        this.openPause();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // ---------------------------------------------------------------- flow

  start(): void {
    this.openMenu();
    let last = performance.now();
    const loop = (now: number): void => {
      const raw = (now - last) / 1000;
      const dt = Math.min(0.05, raw);
      last = now;
      this.watchPerf(raw);
      this.update(dt);
      this.render(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private openMenu(): void {
    this.phase = 'menu';
    this.run = null;
    this.cs = null;
    this.clearPatient();
    this.hud.closeOverlay();
    this.hud.showHud(false);
    this.hud.showMenu(
      (d) => this.startRun(d),
      () => this.startRun('practice'),
    );
  }

  private startRun(mode: RunMode): void {
    this.hud.hideMenu();
    this.hud.closeOverlay();
    const difficulty: Difficulty = mode === 'practice' ? 'easy' : mode;
    this.hospital.setOpenRooms((id) => isRoomOpen(id, difficulty));
    const cases = mode === 'practice' ? [PRACTICE_CASE] : shuffle(casesFor(mode)).slice(0, CASES_PER_RUN);
    this.run = { mode, cases, index: 0, total: 0, strikes: 0, outcomes: [] };
    this.quips.clear();
    this.bumps = 0;
    this.slip = null;
    this.player.place(PLAYER_START.x, PLAYER_START.z, PLAYER_START.facing);
    this.player.ch.setPose('stand');
    this.box.visible = false;
    this.zoom = 1;
    this.snapCamera();
    this.hud.showHud(true);
    this.beginCase();
  }

  private beginCase(): void {
    const run = this.run!;
    const def = run.cases[run.index];
    this.clearPatient();
    this.cs = {
      def,
      timeLeft: CASE_SECONDS,
      cluesUsed: 0,
      wrong: new Set(),
      promptedRoom: null,
      scanRoom: null,
      scanT: 0,
      snacky: Math.random() < 0.5,
      calledOut: false,
    };
    this.spawnPatient(def);
    this.hud.setCase(run.index, run.cases.length, run.mode === 'practice', def.title, def.topic);
    this.hud.setStrikes(run.strikes, run.mode !== 'practice');
    this.hud.setClues([]);
    this.hud.setScanHere(null, () => {});
    this.hud.setBriefing(() => this.showBriefing(() => {}));
    this.refreshHint();
    this.refreshScore();
    this.hud.setObjective('');
    this.phase = 'briefing';
    this.showBriefing(() => {
      this.phase = 'seek';
      this.hud.setObjective(
        run.mode === 'practice'
          ? `Tap the floor to walk. Follow the yellow dots to ${def.patientName}.`
          : `Find ${def.patientName}. Follow the yellow dots.`,
      );
    });
  }

  private bossLines(texts: string[]): DialogueLine[] {
    const portrait = portraitFor('boss', BOSS_LOOK, '#2c4a63');
    return texts.map((text) => ({ speaker: 'Dr. Mehra', role: 'your boss', portrait, text, phone: true }));
  }

  private patientLine(def: CaseDef, text: string): DialogueLine {
    return { speaker: def.patientName, role: 'patient', portrait: portraitFor(def.id, def.look, '#3a3350'), text };
  }

  private showBriefing(onDone: () => void): void {
    const def = this.cs!.def;
    this.hud.dialogue(this.bossLines(def.boss), onDone);
  }

  // Places where a patient can be waiting: public areas, Dr. Mehra's office, and any open scan room
  // except the one they actually need.
  private patientSpots(def: CaseDef): Spot[] {
    const spots: Spot[] = [...PATIENT_SPOTS, { x: -12.5, z: 11, facing: -Math.PI / 2 }];
    const difficulty = this.difficulty();
    for (const [id, rig] of this.hospital.rooms) {
      const door = rig.area.door;
      if (id === def.answer || !door || !isRoomOpen(id, difficulty)) {
        continue;
      }
      spots.push({ x: door.x - 2.5, z: door.z + door.inward * 3.5, facing: door.inward < 0 ? 0 : Math.PI });
    }
    return spots;
  }

  private spawnPatient(def: CaseDef): void {
    const spots = this.patientSpots(def);
    const key = (s: Spot): string => `${s.x},${s.z}`;
    const far = spots.filter((s) => key(s) !== this.lastSpot && Math.hypot(s.x - this.player.pos.x, s.z - this.player.pos.z) > 12);
    const spot = pick(far.length > 0 ? far : spots);
    this.lastSpot = key(spot);
    const a = new Agent(new Character(def.look), 3.8);
    const at = this.hospital.nav.nearestWalkable(spot.x, spot.z);
    a.place(at.x, at.z, spot.facing);
    this.scene.add(a.ch.root);
    this.patient = a;
    this.patientBody = { agent: a, radius: 0.36, mass: 0.6 };
    this.following = false;
    this.trail = [];
    this.marker.visible = true;
    this.quirkT = 2 + Math.random() * 2;
    if (def.quirk === 'levitate') {
      a.ch.setPose('float');
    }
    if (def.quirk === 'skateboard') {
      this.board = skateboard();
      a.ch.root.add(this.board);
      a.ch.lift = 0.13;
    }
  }

  private difficulty(): Difficulty {
    const mode = this.run?.mode ?? 'easy';
    return mode === 'practice' ? 'easy' : mode;
  }

  private clearPatient(): void {
    if (this.patient) {
      const root = this.patient.ch.root;
      this.bubbles.clear(root);
      root.parent?.remove(root);
      this.patient = null;
    }
    this.patientBody = null;
    this.yank = null;
    this.detour = null;
    this.stallT = 0;
    this.board = null;
    this.flipT = -1;
    for (const rig of this.hospital.rooms.values()) {
      rig.machine.bed.position.z = 0;
      for (const g of rig.machine.glow) {
        g.emissiveIntensity = 0.6;
      }
      rig.machine.headgear?.parent?.remove(rig.machine.headgear);
    }
    this.following = false;
    this.onMachine = false;
    this.trail = [];
    this.marker.visible = false;
    this.pathDots.count = 0;
    this.pathLine = [];
  }

  private meetPatient(): void {
    const def = this.cs!.def;
    const p = this.patient!;
    p.faceTowards(this.player.pos.x, this.player.pos.z);
    this.player.path = [];
    this.following = true;
    // Meeting someone inside a scan room should not count as choosing that room.
    this.cs!.promptedRoom = this.roomUnderPlayer();
    this.quirkT = 3 + Math.random() * 2;
    this.trail = [{ x: this.player.pos.x, z: this.player.pos.z }];
    this.marker.visible = false;
    this.pathDots.count = 0;
    this.pathLine = [];
    sfx.pickup();
    this.phase = 'escort';
    const objective =
      this.run!.mode === 'practice'
        ? `${def.patientName} is following you. Try the Hint button, then walk into the right room.`
        : `${def.patientName} is following you. Walk them into the right scan room.`;
    const lines: DialogueLine[] = def.patientLine ? [this.patientLine(def, def.patientLine)] : [];
    if (lines.length === 0) {
      this.hud.setObjective(objective);
      return;
    }
    this.hud.dialogue(lines, () => this.hud.setObjective(objective));
  }

  private caseWorth(): number {
    const cs = this.cs!;
    const clueCost = CLUE_COSTS.slice(0, cs.cluesUsed).reduce((a, b) => a + b, 0);
    return Math.max(0, BASE_POINTS - clueCost - cs.wrong.size * WRONG_ROOM_COST);
  }

  private refreshScore(): void {
    this.hud.setScore(this.run?.total ?? 0, this.cs ? this.caseWorth() : 0);
  }

  private refreshHint(): void {
    const cs = this.cs!;
    const next = cs.cluesUsed < CLUE_COSTS.length ? CLUE_COSTS[cs.cluesUsed] : null;
    this.hud.setHint(next, () => this.useHint());
  }

  private useHint(): void {
    if (!this.canAct()) {
      return;
    }
    const cs = this.cs!;
    if (cs.cluesUsed >= CLUE_COSTS.length) {
      return;
    }
    const cost = CLUE_COSTS[cs.cluesUsed];
    cs.cluesUsed++;
    sfx.hint();
    this.hud.setClues(cs.def.clues.slice(0, cs.cluesUsed));
    this.refreshHint();
    this.refreshScore();
    this.hud.popup(`-${cost}`, '#ffd60a', window.innerWidth - 140, window.innerHeight - 220);
  }

  private promptRoom(roomId: RoomId): void {
    const cs = this.cs!;
    cs.promptedRoom = roomId;
    this.player.path = [];
    this.hud.confirmRoom(
      roomId,
      cs.def.patientName,
      () => this.chooseRoom(roomId),
      () => {},
    );
  }

  private chooseRoom(roomId: RoomId): void {
    const cs = this.cs!;
    if (roomId === cs.def.answer) {
      this.startScan(roomId);
      return;
    }
    cs.wrong.add(roomId);
    sfx.wrong();
    this.refreshScore();
    this.hud.popup(`-${WRONG_ROOM_COST}`, '#ff4d4f', window.innerWidth / 2 - 30, window.innerHeight / 2 - 40);
    if (cs.wrong.size === 2) {
      this.quip('hint', 'Reminder: the Hint button exists. It does not bite. Much.');
    }
    if (cs.def.metal && (roomId === 'mri' || roomId === 'fmri')) {
      this.startYank(roomId);
      return;
    }
    this.wrongRoomTalk(roomId, pick(WRONG_ROOM_LINES));
  }

  private wrongRoomTalk(roomId: RoomId, line: string): void {
    const cs = this.cs!;
    this.hud.dialogue([this.patientLine(cs.def, line)], () => {
      this.hud.toast(`${ROOMS[roomId].short} was the wrong room. Try another one.`, 'bad');
    });
  }

  private startScan(roomId: RoomId): void {
    const cs = this.cs!;
    const rig = this.hospital.rooms.get(roomId)!.machine;
    const p = this.patient!;
    cs.scanRoom = roomId;
    cs.scanT = 0;
    this.phase = 'scanning';
    this.player.path = [];
    this.hud.setScanHere(null, () => {});
    this.hud.setObjective(`Scanning ${cs.def.patientName}...`);
    sfx.success();
    sfx.scan();
    p.path = [];
    p.ch.speed = 0;
    p.ch.lift = 0;
    this.board?.removeFromParent();
    this.board = null;
    this.detour = null;
    this.stallT = 0;
    this.bubbles.clear(p.ch.root);
    this.onMachine = true;
    this.following = false;
    this.player.ch.playOnce('Jump');
    rig.bed.add(p.ch.root);
    p.ch.root.position.copy(rig.patientLocal);
    p.ch.root.rotation.set(0, rig.patientFacing, 0);
    p.ch.setPose(rig.patientPose);
    if (rig.headgear) {
      // The Head bone sits at the neck and carries the model's import scale; undo both.
      const head = p.ch.headObject();
      p.ch.root.updateMatrixWorld(true);
      const ws = head.getWorldScale(new THREE.Vector3()).x;
      const s = p.ch.look.scale;
      head.add(rig.headgear);
      rig.headgear.scale.setScalar((1.5 * s) / ws);
      rig.headgear.position.set(0, (0.4 * s) / ws, 0);
    }
    const world = new THREE.Vector3();
    rig.group.getWorldPosition(world);
    this.player.faceTowards(world.x, world.z);
  }

  private finishCase(timedOut: boolean): void {
    const run = this.run!;
    const cs = this.cs!;
    const points = timedOut ? 0 : this.caseWorth();
    run.total += points;
    if (timedOut && run.mode !== 'practice') {
      run.strikes++;
    }
    const outcome: CaseOutcome = {
      title: cs.def.title,
      patientName: cs.def.patientName,
      answer: cs.def.answer,
      why: cs.def.why,
      correct: !timedOut,
      timedOut,
      points,
      cluesUsed: cs.cluesUsed,
      wrongRooms: cs.wrong.size,
    };
    run.outcomes.push(outcome);
    this.phase = 'result';
    this.hud.setScore(run.total, points);
    this.hud.setStrikes(run.strikes, run.mode !== 'practice');
    const isLast = run.index >= run.cases.length - 1;
    this.hud.caseResult(outcome, isLast || run.strikes >= MAX_STRIKES, () => {
      if (run.strikes >= MAX_STRIKES) {
        this.fire();
        return;
      }
      if (isLast) {
        this.endRun();
        return;
      }
      run.index++;
      this.beginCase();
    });
  }

  private timeOut(): void {
    const cs = this.cs!;
    this.phase = 'result';
    this.player.path = [];
    this.hud.setScanHere(null, () => {});
    this.hud.setObjective('');
    const room = ROOMS[cs.def.answer].short;
    this.player.ch.playOnce('Defeat');
    const lines = this.bossLines([`Where have you BEEN? I took ${cs.def.patientName} to ${room} myself. That's a written warning.`]);
    this.hud.dialogue(lines, () => {
      this.clearPatient();
      this.finishCase(true);
    });
  }

  private endRun(): void {
    const run = this.run!;
    this.clearPatient();
    this.phase = 'result';
    this.hud.setObjective('');
    const max = run.mode === 'practice' ? BASE_POINTS : BASE_POINTS * run.cases.length;
    this.hud.runEnd(
      { difficulty: run.mode, outcomes: run.outcomes, total: run.total, max, strikes: run.strikes },
      () => this.startRun(run.mode === 'practice' ? 'easy' : run.mode),
      () => this.openMenu(),
    );
  }

  private fire(): void {
    const run = this.run!;
    this.clearPatient();
    this.phase = 'leaving';
    this.hud.setObjective('');
    this.hud.showHud(false);
    // The intern carries a box of belongings out through the lobby into the garden.
    this.player.ch.setPose('carry');
    this.box.visible = true;
    const exit = { x: 0, z: 26 };
    this.player.path = this.hospital.nav.findPath(this.player.pos, exit);
    this.player.maxSpeed = 3.2;
    window.setTimeout(() => {
      this.hud.fired(
        pick(FIRED_REASONS),
        () => {
          this.player.maxSpeed = 5.4;
          this.startRun(run.mode);
        },
        () => {
          this.player.maxSpeed = 5.4;
          this.player.ch.setPose('stand');
          this.box.visible = false;
          this.openMenu();
        },
      );
    }, 3200);
  }

  private openPause(): void {
    if (!this.run || this.phase === 'menu') {
      return;
    }
    this.paused = true;
    this.hud.pauseMenu(
      () => {
        this.paused = false;
      },
      () => {
        this.paused = false;
        this.openMenu();
      },
    );
  }

  // ---------------------------------------------------------------- input

  private canAct(): boolean {
    return (this.phase === 'seek' || this.phase === 'escort') && !this.paused && !this.yank && !this.hud.isBlocking();
  }

  // Slapstick moments stop the clock: gags never cost points, strikes, or time.
  private gagRunning(): boolean {
    return this.slip !== null || this.yank !== null || this.detour !== null || this.stallT > 0;
  }

  // Dr. Mehra texts about something you did, at most once per kind per run.
  private quip(key: string, text: string): void {
    if (!this.run || this.run.mode === 'practice' || this.quips.has(key) || this.time - this.lastQuip < 8) {
      return;
    }
    this.quips.add(key);
    this.lastQuip = this.time;
    this.hud.text('Dr. Mehra', text);
  }

  private walkTo(x: number, z: number): void {
    if (!this.canAct()) {
      return;
    }
    const nav = this.hospital.nav;
    const target = nav.nearestWalkable(x, z);
    const path = nav.findPath(this.player.pos, target);
    if (path.length === 0) {
      return;
    }
    this.player.path = path;
    this.clickRing.position.x = target.x;
    this.clickRing.position.z = target.z;
    this.clickRingT = 0;
  }

  private onTap(cx: number, cy: number): void {
    if (!this.canAct()) {
      return;
    }
    const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    if (this.patient && !this.following) {
      const hits = this.raycaster.intersectObject(this.patient.ch.root, true);
      if (hits.length > 0) {
        this.walkTo(this.patient.pos.x, this.patient.pos.z);
        return;
      }
    }
    const ray = this.raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-4) {
      return;
    }
    const t = -ray.origin.y / ray.direction.y;
    if (t <= 0) {
      return;
    }
    this.walkTo(ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t);
  }

  // ---------------------------------------------------------------- update

  private update(dt: number): void {
    this.time += dt;
    const frozen = this.paused;
    const blocking = this.hud.isBlocking();

    for (const s of this.hospital.screens) {
      s.update(dt);
    }

    if (!frozen) {
      this.crowd.update(dt, () => null);
      this.gags.update(dt, this.player.pos);
      this.particles.update(dt);
    }

    if (!frozen && this.phase !== 'menu') {
      this.updatePlayer(dt, blocking);
      this.updatePatient(dt, blocking);
      this.updateYank(dt);
      this.updateCase(dt, blocking);
      this.updateCollisions(dt);
      if ((this.phase === 'seek' || this.phase === 'escort') && !blocking) {
        this.crowd.chatter(dt, this.player.pos, (t, text) => {
          // Small talk never talks over someone who was just bumped.
          if (!this.bubbles.isTalking(t)) {
            this.bubbles.say(t, text, 3.2);
          }
        });
      }
    }

    if (!frozen) {
      this.boss.idle(dt);
      this.boss.ch.update(dt);
      this.player.ch.update(dt);
      this.patient?.ch.update(dt);
      this.updateBoard(dt);
    }

    this.updateMarkers(dt);
    this.updateCamera(dt);
    this.updateWallFade(dt);
    this.drawMinimap(dt);
    this.bubbles.update(dt, this.camera, this.phase === 'menu' || this.paused);
  }

  // The bumped person's line and what goes flying always match.
  private react(a: Agent, reaction: BumpReaction): void {
    this.bubbles.say(a.ch.root, reaction.line, 2.2, a.ch.height + 0.5, 'shout');
    sfx.bump();
    if (reaction.effect === 'papers') {
      this.particles.papers(a.pos.clone(), 8);
    }
    if (reaction.effect === 'coffee') {
      this.particles.coffee(a.pos.clone());
    }
  }

  private updateCollisions(dt: number): void {
    const bodies: Body[] = [this.playerBody, this.bossBody, this.janitorBody, ...this.crowd.bodies()];
    if (this.patientBody && !this.onMachine && !this.yank) {
      bodies.push(this.patientBody);
    }
    const hits = resolveCollisions(bodies, this.hospital.nav);
    this.janitorBumpT = Math.max(0, this.janitorBumpT - dt);
    if (!this.canAct() || this.player.ch.speed < 2.5) {
      return;
    }
    for (const b of hits) {
      this.bumpInto(b);
    }
  }

  // Running into people knocks them back a step and sends their paperwork flying.
  private bumpInto(b: Body): void {
    const a = b.agent;
    if (a === this.gags.janitor) {
      if (this.janitorBumpT > 0) {
        return;
      }
      this.janitorBumpT = 4;
      a.ch.playOnce('RecieveHit');
      this.bubbles.say(a.ch.root, 'Mind the mop!', 2, a.ch.height + 0.5, 'shout');
      sfx.bump();
      return;
    }
    const w = this.crowd.walker(a);
    if (!w || w.bumpCooldown > 0) {
      return;
    }
    w.bumpCooldown = 5;
    a.faceTowards(this.player.pos.x, this.player.pos.z);
    a.ch.playOnce('RecieveHit');
    this.react(a, pick(BUMP_REACTIONS));
    this.bumps++;
    if (this.bumps === 4) {
      this.quip('bump', 'Security says you keep body-checking the staff. This is a hospital, not rugby.');
    }
  }

  private updatePlayer(dt: number, blocking: boolean): void {
    if (this.slip) {
      this.slip.t += dt;
      this.player.idle(dt);
      if (this.slip.t > 5) {
        this.endSlip();
      }
      return;
    }
    let dx = 0;
    let dz = 0;
    if (this.canAct()) {
      if (this.keys.has('w') || this.keys.has('arrowup')) {
        dz -= 1;
      }
      if (this.keys.has('s') || this.keys.has('arrowdown')) {
        dz += 1;
      }
      if (this.keys.has('a') || this.keys.has('arrowleft')) {
        dx -= 1;
      }
      if (this.keys.has('d') || this.keys.has('arrowright')) {
        dx += 1;
      }
    }
    if (dx !== 0 || dz !== 0) {
      this.player.moveDirect(dx, dz, dt, this.hospital.nav);
    } else if (!blocking || this.phase === 'leaving') {
      if (!this.player.update(dt)) {
        this.player.idle(dt);
      }
    } else {
      this.player.idle(dt);
    }
    if (this.phase === 'seek' || this.phase === 'escort') {
      this.checkPropGags(dt);
    }
    if (this.box.visible) {
      const fwd = new THREE.Vector3(Math.sin(this.player.heading), 0, Math.cos(this.player.heading));
      this.box.position.copy(this.player.pos).addScaledVector(fwd, 0.45);
      this.box.position.y = 1.12;
      this.box.rotation.y = this.player.heading;
    }
  }

  private checkPropGags(dt: number): void {
    const speed = this.player.ch.speed;
    if (this.gags.bumpCarts(this.player.pos, speed)) {
      sfx.crash();
      this.quip('cart', 'Facilities just emailed me about a medicine cart on the floor. Was that you?');
    }
    if (this.following && this.patient && this.gags.bumpCarts(this.patient.pos, this.patient.ch.speed)) {
      sfx.crash();
    }
    this.slipCooldown -= dt;
    if (this.slipCooldown > 0 || speed < 1 || !this.gags.isOnPuddle(this.player.pos.x, this.player.pos.z)) {
      return;
    }
    if (Math.random() < 0.6) {
      this.startSlip();
      return;
    }
    this.slipCooldown = 1.5;
    this.bubbles.say(this.player.ch.root, 'Whoa! Close one.', 1.6, 2.3);
  }

  private startSlip(): void {
    this.slip = { saved: this.player.path, t: 0 };
    this.player.path = [];
    this.slipCooldown = 8;
    sfx.slip();
    this.bubbles.say(this.player.ch.root, 'Waaah!', 1.2, 2.3, 'shout');
    window.setTimeout(() => this.bubbles.say(this.gags.janitor.ch.root, 'I JUST mopped that!', 2.8, 2.3, 'shout'), 500);
    this.player.ch.playOnce('Death', () => this.player.ch.playOnce('StandUp', () => this.endSlip(), 1.4), 1.3);
    this.quip('slip', 'Saw that on CCTV. Are you okay? Asking for insurance reasons.');
  }

  private endSlip(): void {
    const s = this.slip;
    this.slip = null;
    if (s && (this.phase === 'seek' || this.phase === 'escort')) {
      this.player.path = s.saved;
    }
  }

  // Each patient has a little habit: kickflips, hopping, forgetting where they are, floating.
  private updateQuirk(dt: number): void {
    const p = this.patient!;
    const quirk = this.cs?.def.quirk;
    this.quirkT -= dt;
    if (!quirk || this.quirkT > 0 || p.ch.busy() || this.detour) {
      return;
    }
    const talk = (text: string, kind: '' | 'shout' | 'think'): void => this.bubbles.say(p.ch.root, text, 2.4, p.ch.height + 0.5, kind);
    switch (quirk) {
      case 'skateboard':
        this.kickflip();
        this.quirkT = 3.5 + Math.random() * 2.5;
        break;
      case 'fidget':
        p.ch.playOnce(this.following ? 'Jump' : pick(['RecieveHit', 'Jump']));
        this.quirkT = this.following ? 4 + Math.random() * 3 : 2.2 + Math.random() * 2;
        break;
      case 'forgetful':
        if (this.following && this.phase === 'escort') {
          this.stallT = 2.2;
          p.path = [];
        }
        talk(pick(FORGET_LINES), 'think');
        this.quirkT = 9 + Math.random() * 4;
        break;
      case 'levitate':
        if (!this.following) {
          talk('Ommmmm...', 'think');
        }
        this.quirkT = 7 + Math.random() * 3;
        break;
      case 'mannequin':
        this.quirkT = 99;
        break;
    }
  }

  private kickflip(): void {
    const p = this.patient;
    if (!p || !this.board) {
      return;
    }
    this.flipT = 0;
    p.ch.playOnce('Jump', undefined, 1.2);
    if (this.player.distanceTo(p.pos.x, p.pos.z) < 16) {
      sfx.boing();
    }
  }

  private updateBoard(dt: number): void {
    const b = this.board;
    if (!b || this.flipT < 0) {
      return;
    }
    this.flipT += dt;
    const k = Math.min(1, this.flipT / 0.6);
    b.rotation.z = k * Math.PI * 2;
    b.position.y = Math.sin(k * Math.PI) * 0.4;
    if (k >= 1) {
      this.flipT = -1;
      b.rotation.z = 0;
      b.position.y = 0;
    }
  }

  private startDetour(v: P2): void {
    const p = this.patient!;
    const cs = this.cs!;
    cs.snacky = false;
    const stand = this.hospital.nav.nearestWalkable(v.x, v.z);
    p.path = this.hospital.nav.findPath(p.pos, stand);
    this.detour = { stage: 'go', t: 0, machine: { x: v.x + (v.x > 0 ? 1.2 : -1.2), z: v.z } };
    this.marker.visible = true;
    this.bubbles.say(p.ch.root, 'Ooh! Snacks!', 2.2, p.ch.height + 0.5, 'shout');
    this.quip('snack', 'Patients love that vending machine. Nobody knows why. Keep an eye on them.');
  }

  private updateDetour(dt: number): void {
    const p = this.patient!;
    const d = this.detour!;
    d.t += dt;
    if (d.stage === 'go') {
      const moving = p.update(dt);
      this.glideIfQuirky(p);
      const last = p.path[p.path.length - 1];
      const near = !last || Math.hypot(last.x - p.pos.x, last.z - p.pos.z) < 1.0;
      if (!moving || near || d.t > 7) {
        d.stage = 'snack';
        d.t = 0;
        p.path = [];
        p.faceTowards(d.machine.x, d.machine.z);
        p.ch.playOnce('PickUp');
        this.bubbles.say(p.ch.root, pick(SNACK_LINES), 2.6, p.ch.height + 0.5);
      }
      return;
    }
    p.idle(dt);
    if (d.t < 2.8) {
      return;
    }
    this.detour = null;
    this.marker.visible = false;
    this.trail = this.hospital.nav.findPath(p.pos, this.player.pos);
    this.bubbles.say(p.ch.root, 'OK, OK, coming!', 1.8, p.ch.height + 0.5);
  }

  // Skateboarders and mannequins glide instead of walking.
  private glideIfQuirky(p: Agent): void {
    const q = this.cs?.def.quirk;
    if (q === 'skateboard' || q === 'mannequin') {
      p.ch.speed = 0;
    }
  }

  private startYank(roomId: RoomId): void {
    const p = this.patient!;
    const rig = this.hospital.rooms.get(roomId)!.machine;
    rig.group.updateMatrixWorld(true);
    // The opposite side of the gantry from the office chair that is already stuck there.
    const side = roomId === 'mri' ? -1.0 : 1.0;
    const to = rig.group.localToWorld(new THREE.Vector3(side, 0.32, -2.5));
    const front = rig.group.localToWorld(new THREE.Vector3(side, 0, 0));
    this.yank = { t: 0, roomId, from: p.pos.clone(), to, facing: Math.atan2(front.x - to.x, front.z - to.z), impact: false, dropped: false };
    p.path = [];
    this.following = false;
    this.player.path = [];
    this.bubbles.say(p.ch.root, 'Why is my leg buzzing?', 1.2, p.ch.height + 0.5);
  }

  private updateYank(dt: number): void {
    const y = this.yank;
    const p = this.patient;
    if (!y || !p) {
      return;
    }
    y.t += dt;
    const flyStart = 0.7;
    const hit = 1.1;
    const drop = 2.9;
    const land = 3.15;
    const end = 4.5;
    if (y.t < flyStart) {
      p.pos.x = y.from.x + (Math.random() - 0.5) * 0.04;
      p.pos.z = y.from.z + (Math.random() - 0.5) * 0.04;
    } else if (y.t < hit) {
      const k = (y.t - flyStart) / (hit - flyStart);
      const e = k * k * k;
      p.pos.lerpVectors(y.from, y.to, e);
      p.pos.y = y.to.y * e + Math.sin(k * Math.PI) * 0.5;
      p.heading = y.facing;
      p.ch.root.rotation.y = y.facing;
    } else if (y.t < drop) {
      if (!y.impact) {
        y.impact = true;
        sfx.clang();
        this.shake = 0.35;
        p.ch.playOnce('RecieveHit', undefined, 0.5);
        this.bubbles.say(p.ch.root, 'AAAH! MY SHRAPNEL!', 2.4, p.ch.height + 0.6, 'shout');
        this.quip('magnet', 'Did a patient just get stuck to the MRI? Metal and giant magnets. That is the whole lesson.');
      }
      p.pos.set(y.to.x + (Math.random() - 0.5) * 0.025, y.to.y, y.to.z + (Math.random() - 0.5) * 0.025);
    } else if (y.t < land) {
      const k = (y.t - drop) / (land - drop);
      p.pos.y = y.to.y * (1 - k * k);
    } else if (!y.dropped) {
      y.dropped = true;
      p.pos.y = 0;
      sfx.bump();
      p.ch.playOnce('StandUp');
    }
    if (y.t < end) {
      return;
    }
    this.yank = null;
    this.following = true;
    this.trail = this.hospital.nav.findPath(p.pos, this.player.pos);
    this.wrongRoomTalk(y.roomId, METAL_LINE);
  }

  private updatePatient(dt: number, blocking: boolean): void {
    const p = this.patient;
    if (!p || this.onMachine || this.yank) {
      return;
    }
    if (!blocking) {
      this.updateQuirk(dt);
    }
    if (this.detour) {
      this.updateDetour(dt);
      return;
    }
    if (!this.following) {
      p.idle(dt);
      if (this.player.distanceTo(p.pos.x, p.pos.z) < 6) {
        p.faceTowards(this.player.pos.x, this.player.pos.z);
      }
      return;
    }
    if (this.stallT > 0) {
      this.stallT -= dt;
      p.idle(dt);
      return;
    }
    const cs = this.cs;
    if (cs?.snacky && this.phase === 'escort' && !blocking) {
      const v = VENDING_SPOTS.find((s) => Math.hypot(s.x - p.pos.x, s.z - p.pos.z) < 5);
      if (v) {
        this.startDetour(v);
        return;
      }
    }
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - this.player.pos.x, last.z - this.player.pos.z) > 0.35) {
      this.trail.push({ x: this.player.pos.x, z: this.player.pos.z });
    }
    const d = p.distanceTo(this.player.pos.x, this.player.pos.z);
    if (d > 1.8 && this.trail.length > 0) {
      const speed = THREE.MathUtils.clamp(2.2 + (d - 1.8) * 1.8, 2.2, 8);
      let budget = dt;
      while (budget > 0 && this.trail.length > 0) {
        const t = this.trail[0];
        const left = p.stepTowards(t.x, t.z, speed, budget);
        if (left < 0.05) {
          this.trail.shift();
          budget *= 0.5;
        } else {
          budget = 0;
        }
      }
      p.idle(dt);
      p.ch.speed = speed;
      this.glideIfQuirky(p);
    } else {
      p.faceTowards(this.player.pos.x, this.player.pos.z);
      p.idle(dt);
    }
    if (this.trail.length > 400) {
      this.trail.splice(0, this.trail.length - 400);
    }
  }

  private updateCase(dt: number, blocking: boolean): void {
    const cs = this.cs;
    const run = this.run;
    if (!cs || !run) {
      return;
    }
    const timed = run.mode !== 'practice';
    const ticking = timed && (this.phase === 'seek' || this.phase === 'escort') && !blocking && !this.gagRunning();
    if (ticking) {
      cs.timeLeft = Math.max(0, cs.timeLeft - dt);
    }
    this.hud.setTimer(timed ? cs.timeLeft : null, !ticking && (this.phase === 'seek' || this.phase === 'escort' || this.phase === 'briefing'));
    if (ticking && cs.timeLeft <= 0) {
      this.timeOut();
      return;
    }

    if (this.phase === 'seek' && this.patient && !blocking) {
      const p = this.patient;
      const d = this.player.distanceTo(p.pos.x, p.pos.z);
      if (!cs.calledOut && d < 9) {
        cs.calledOut = true;
        p.ch.playOnce('Shoot_OneHanded', undefined, 0.8);
        this.bubbles.say(p.ch.root, CALL_OUT[cs.def.quirk ?? ''] ?? 'Over here!', 2.6, p.ch.height + 0.5);
      }
      if (d < 1.9) {
        this.meetPatient();
      }
    }

    if (this.phase === 'escort' && this.patient && !this.yank && !this.detour) {
      const room = this.roomUnderPlayer();
      const close = this.patient.distanceTo(this.player.pos.x, this.player.pos.z) < 5;
      if (!room) {
        cs.promptedRoom = null;
        this.hud.setScanHere(null, () => {});
      } else if (close && !blocking) {
        if (cs.wrong.has(room)) {
          if (cs.promptedRoom !== room) {
            cs.promptedRoom = room;
            this.hud.toast(`You already tried ${ROOMS[room].short}. Try a different room.`, 'bad');
          }
          this.hud.setScanHere(null, () => {});
        } else if (cs.promptedRoom !== room) {
          this.promptRoom(room);
        } else {
          this.hud.setScanHere(room, () => this.promptRoom(room));
        }
      }
    }

    if (this.phase === 'scanning' && cs.scanRoom) {
      cs.scanT += dt;
      const rig = this.hospital.rooms.get(cs.scanRoom)!.machine;
      const k = THREE.MathUtils.smoothstep(cs.scanT, 0.3, 1.9);
      rig.bed.position.z = -rig.slide * k;
      for (const g of rig.glow) {
        g.emissiveIntensity = 1.6 + Math.sin(this.time * 10) * 1.0;
      }
      this.player.idle(dt);
      if (cs.scanT > 2.6) {
        cs.scanRoom = null;
        this.hud.setObjective('');
        this.finishCase(false);
      }
    }
  }

  private roomUnderPlayer(): RoomId | null {
    const mode = this.run?.mode;
    if (!mode) {
      return null;
    }
    const difficulty: Difficulty = mode === 'practice' ? 'easy' : mode;
    for (const id of Object.keys(ROOMS) as RoomId[]) {
      if (isRoomOpen(id, difficulty) && insideRoom(id, this.player.pos.x, this.player.pos.z)) {
        return id;
      }
    }
    return null;
  }

  private updateMarkers(dt: number): void {
    const p = this.patient;
    if (this.marker.visible && p) {
      this.marker.position.set(p.pos.x, 0, p.pos.z);
      const diamond = this.marker.getObjectByName('diamond')!;
      diamond.position.y = p.ch.height + (p.ch.getPose() === 'float' ? 0.45 : 0) + 0.6 + Math.sin(this.time * 3) * 0.12;
      diamond.rotation.y += dt * 2;
      const ring = this.marker.getObjectByName('ring') as THREE.Mesh;
      const s = 1 + ((this.time * 0.8) % 1) * 0.6;
      ring.scale.set(s, s, s);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - ((this.time * 0.8) % 1));
    }

    // Marching yellow dots from the intern to the patient.
    if (this.phase === 'seek' && p) {
      this.pathRefresh -= dt;
      if (this.pathRefresh <= 0) {
        this.pathRefresh = 0.3;
        const path = this.hospital.nav.findPath(this.player.pos, p.pos);
        this.pathLine = path;
      }
      const pts: P2[] = [{ x: this.player.pos.x, z: this.player.pos.z }, ...this.pathLine];
      const spacing = 0.9;
      let offset = 1.0 + ((this.time * 1.6) % spacing);
      const m = new THREE.Matrix4();
      let n = 0;
      let acc = 0;
      for (let i = 0; i < pts.length - 1 && n < 160; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        while (offset <= acc + len && n < 160) {
          const t = (offset - acc) / len;
          const x = a.x + (b.x - a.x) * t;
          const z = a.z + (b.z - a.z) * t;
          const remaining = Math.hypot(p.pos.x - x, p.pos.z - z);
          if (remaining > 1.2) {
            m.makeTranslation(x, 0.025, z);
            this.pathDots.setMatrixAt(n++, m);
          }
          offset += spacing;
        }
        acc += len;
      }
      this.pathDots.count = n;
      this.pathDots.instanceMatrix.needsUpdate = true;
    } else {
      this.pathDots.count = 0;
    }

    if (this.clickRingT < 1) {
      this.clickRingT = Math.min(1, this.clickRingT + dt * 1.8);
      const mat = this.clickRing.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.9 * (1 - this.clickRingT);
      const s = 0.6 + this.clickRingT * 0.9;
      this.clickRing.scale.set(s, s, s);
    }
  }

  private cameraOffset(): THREE.Vector3 {
    const portrait = window.innerWidth < window.innerHeight;
    const base = portrait ? new THREE.Vector3(0, 23, 14) : new THREE.Vector3(0, 19, 13);
    return base.multiplyScalar(this.zoom);
  }

  private snapCamera(): void {
    this.camTarget.copy(this.player.pos);
    this.camera.position.copy(this.camTarget).add(this.cameraOffset());
    this.camera.lookAt(this.camTarget);
  }

  private updateCamera(dt: number): void {
    if (this.phase === 'menu') {
      this.menuAngle += dt * 0.05;
      const r = 50;
      this.camera.position.set(Math.sin(this.menuAngle) * r, 34, 4 + Math.cos(this.menuAngle) * r);
      this.camera.lookAt(0, 0, 4);
      return;
    }
    const k = 1 - Math.exp(-dt * 6);
    const focus = this.player.pos.clone();
    if (this.yank && this.patient) {
      focus.lerp(this.patient.pos.clone().setY(0), 0.6);
    }
    if (this.onMachine && this.patient) {
      // Frame the scanner while the patient is on it.
      const pw = this.patient.ch.root.getWorldPosition(new THREE.Vector3());
      focus.lerp(pw.setY(0), 0.9);
    }
    this.camTarget.lerp(focus, k);
    const desired = this.camTarget.clone().add(this.cameraOffset());
    this.camera.position.lerp(desired, k);
    this.camera.lookAt(this.camTarget.x, this.camTarget.y + 0.6, this.camTarget.z);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const a = this.shake * 0.5;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }
  }

  private updateWallFade(dt: number): void {
    const targets: THREE.Vector3[] = [];
    if (this.phase !== 'menu') {
      targets.push(this.player.pos.clone().setY(1.2));
      if (this.patient && this.following) {
        targets.push(this.patient.pos.clone().setY(1.2));
      }
    }
    const occluding = new Set<THREE.Object3D>();
    for (const t of targets) {
      const dir = t.clone().sub(this.camera.position);
      const dist = dir.length();
      this.raycaster.set(this.camera.position, dir.normalize());
      this.raycaster.far = dist;
      for (const hit of this.raycaster.intersectObjects(this.hospital.walls, false)) {
        occluding.add(hit.object);
      }
    }
    this.raycaster.far = Infinity;
    for (const sign of this.hospital.signs) {
      const near = this.phase !== 'menu' && Math.hypot(sign.position.x - this.player.pos.x, sign.position.z - this.player.pos.z) < 4.5;
      const sm = sign.material as THREE.SpriteMaterial;
      sm.opacity += ((near ? 0 : 1) - sm.opacity) * Math.min(1, dt * 10);
      sign.visible = sm.opacity > 0.03;
    }
    for (const w of this.hospital.walls) {
      const m = w.material as THREE.MeshStandardMaterial;
      const target = occluding.has(w) ? 0.18 : 1;
      m.opacity += (target - m.opacity) * Math.min(1, dt * 10);
      const solid = m.opacity > 0.98;
      m.transparent = !solid;
      m.depthWrite = solid;
      const cap = w.userData.cap as THREE.Mesh;
      cap.visible = solid;
    }
  }

  private drawMinimap(dt: number): void {
    this.minimapT += dt;
    // 20 redraws a second is plenty for a map.
    if (this.phase === 'menu' || this.minimapT < 0.05) {
      return;
    }
    this.minimapT = 0;
    const mode = this.run?.mode ?? 'easy';
    const difficulty: Difficulty = mode === 'practice' ? 'easy' : mode;
    this.hud.minimap.draw({
      player: { x: this.player.pos.x, z: this.player.pos.z, heading: this.player.heading },
      patient: this.patient && !this.onMachine ? { x: this.patient.pos.x, z: this.patient.pos.z, following: this.following && !this.detour } : undefined,
      path: this.phase === 'seek' ? this.pathLine : undefined,
      wrongRooms: this.cs?.wrong ?? new Set(),
      openRoom: (id) => isRoomOpen(id, difficulty),
      time: this.time,
    });
  }

  private render(dt: number): void {
    this.frameNo++;
    if (!this.renderer.shadowMap.autoUpdate) {
      this.renderer.shadowMap.needsUpdate = this.frameNo % 2 === 0;
    }
    if (this.composer) {
      this.composer.render(dt);
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  // Debug handle for automated checks.
  debug(): Record<string, unknown> {
    return {
      phase: this.phase,
      player: { x: this.player.pos.x, z: this.player.pos.z },
      patient: this.patient ? { x: this.patient.pos.x, z: this.patient.pos.z } : null,
      case: this.cs?.def.id,
      answer: this.cs?.def.answer,
      timeLeft: this.cs?.timeLeft,
      total: this.run?.total,
      strikes: this.run?.strikes,
      cases: CASES.length,
      quality: TIER_NAMES[this.tier],
      pixelRatio: this.renderer.getPixelRatio(),
      gag: this.gagRunning(),
      yank: this.yank?.t ?? null,
      detour: this.detour?.stage ?? null,
    };
  }

  debugTeleport(x: number, z: number): void {
    this.player.place(x, z, this.player.heading);
    this.snapCamera();
  }

  debugStart(mode: RunMode): void {
    this.startRun(mode);
  }

  debugStartCases(mode: RunMode, ids: string[]): void {
    this.startRun(mode);
    this.run!.cases = ids.map((id) => CASES.find((c) => c.id === id)!);
    this.beginCase();
  }

  debugScan(caseId: string): void {
    this.debugStartCases('hard', [caseId]);
    const def = this.cs!.def;
    const door = this.hospital.rooms.get(def.answer)!.area.door!;
    this.debugTeleport(door.x + 1.2, door.z + door.inward * 1.6);
    this.patient!.place(door.x - 0.6, door.z + door.inward * 1.2, 0);
    this.phase = 'escort';
    this.following = true;
    this.startScan(def.answer);
  }

  // Puts the metal-carrying veteran inside the MRI room and picks it, to watch the magnet gag.
  debugYank(): void {
    this.debugEscortAt('veteran', 'mri');
    this.chooseRoom('mri');
  }

  // Bumps the nearest walker with a chosen reaction, to check what flies out.
  debugBump(effect: 'papers' | 'coffee'): void {
    const w = [...this.crowd.walkers].sort((a, b) => a.agent.pos.distanceTo(this.player.pos) - b.agent.pos.distanceTo(this.player.pos))[0];
    w.agent.ch.playOnce('RecieveHit');
    this.react(w.agent, BUMP_REACTIONS.find((x) => x.effect === effect)!);
  }

  debugSlip(): void {
    this.startSlip();
  }

  debugDetour(): void {
    const v = VENDING_SPOTS[1];
    this.debugStartCases('easy', ['kyle']);
    this.hud.closeDialogue();
    this.phase = 'escort';
    this.debugTeleport(v.x + 3, v.z);
    this.patient!.place(v.x + 4.5, v.z, 0);
    this.following = true;
    this.marker.visible = false;
    this.startDetour(v);
  }

  debugEscortAt(caseId: string, roomId: RoomId): void {
    this.debugStartCases('hard', [caseId]);
    this.hud.closeDialogue();
    const door = this.hospital.rooms.get(roomId)!.area.door!;
    this.debugTeleport(door.x + 1, door.z + door.inward * 2.4);
    this.patient!.place(door.x - 0.6, door.z + door.inward * 1.4, 0);
    this.phase = 'escort';
    this.following = true;
    this.marker.visible = false;
  }

  debugWalkTo(x: number, z: number): void {
    this.walkTo(x, z);
  }

  debugTimeLeft(s: number): void {
    if (this.cs) {
      this.cs.timeLeft = s;
    }
  }
}

function skateboard(): THREE.Group {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.035, 0.84), new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.5 }));
  deck.position.y = 0.11;
  deck.castShadow = true;
  g.add(deck);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.004, 0.8), new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.95 }));
  grip.position.y = 0.13;
  g.add(grip);
  const wheelGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12).rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: '#f1faee', roughness: 0.4 });
  for (const x of [-0.1, 0.1]) {
    for (const z of [-0.28, 0.28]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(x, 0.045, z);
      w.castShadow = true;
      g.add(w);
    }
  }
  return g;
}
