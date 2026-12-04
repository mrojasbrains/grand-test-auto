let ctx: AudioContext | null = null;
let muted = false;

function ac(): AudioContext | null {
  if (muted) {
    return null;
  }
  if (!ctx) {
    ctx = new AudioContext();
  }
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number, slideTo?: number): void {
  const c = ac();
  if (!c) {
    return;
  }
  const t0 = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) {
    o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(start: number, dur: number, gain: number, lowpass: number): void {
  const c = ac();
  if (!c) {
    return;
  }
  const t0 = c.currentTime + start;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lowpass;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  setMuted(m: boolean): void {
    muted = m;
  },
  isMuted(): boolean {
    return muted;
  },
  click(): void {
    tone(660, 0, 0.06, 'triangle', 0.08);
  },
  blip(): void {
    tone(880, 0, 0.05, 'sine', 0.05);
  },
  pickup(): void {
    tone(523, 0, 0.12, 'triangle', 0.12);
    tone(784, 0.08, 0.16, 'triangle', 0.12);
  },
  success(): void {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.3, 'triangle', 0.13));
  },
  wrong(): void {
    tone(220, 0, 0.18, 'square', 0.06, 160);
    tone(160, 0.16, 0.25, 'square', 0.06, 110);
  },
  phone(): void {
    for (let k = 0; k < 2; k++) {
      tone(1320, k * 0.22, 0.08, 'sine', 0.06);
      tone(1180, k * 0.22 + 0.09, 0.08, 'sine', 0.06);
    }
  },
  tick(): void {
    tone(1500, 0, 0.03, 'square', 0.03);
  },
  stamp(): void {
    noise(0, 0.35, 0.9, 500);
    tone(70, 0, 0.3, 'sine', 0.5, 40);
  },
  scan(): void {
    tone(180, 0, 1.4, 'sawtooth', 0.025, 360);
    tone(90, 0, 1.4, 'sine', 0.08, 120);
  },
  hint(): void {
    tone(988, 0, 0.1, 'sine', 0.07);
    tone(1319, 0.08, 0.18, 'sine', 0.07);
  },
  bump(): void {
    noise(0, 0.14, 0.5, 900);
    tone(150, 0, 0.16, 'sine', 0.25, 80);
  },
  slip(): void {
    tone(320, 0, 0.42, 'sine', 0.09, 1400);
    noise(0.5, 0.3, 0.8, 400);
    tone(90, 0.5, 0.28, 'sine', 0.4, 45);
  },
  crash(): void {
    noise(0, 0.55, 0.7, 3200);
    for (let k = 0; k < 6; k++) {
      tone(1800 + Math.random() * 1600, 0.05 + k * 0.06, 0.12, 'triangle', 0.05);
    }
  },
  clang(): void {
    tone(1180, 0, 0.9, 'square', 0.05, 900);
    tone(1730, 0, 0.7, 'triangle', 0.08, 1500);
    noise(0, 0.2, 0.6, 5000);
  },
  boing(): void {
    tone(180, 0, 0.28, 'sine', 0.14, 620);
  },
};
