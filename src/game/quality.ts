export type Tier = 0 | 1 | 2;

export const TIER_NAMES = ['low', 'medium', 'high'] as const;

export interface TierSettings {
  pixelRatio: number;
  ambientOcclusion: boolean;
  shadowSize: number;
  // Shadows redrawn every other frame on the lowest tier.
  shadowEveryOtherFrame: boolean;
  walkers: number;
  seated: number;
}

const SETTINGS: Record<Tier, TierSettings> = {
  0: { pixelRatio: 1, ambientOcclusion: false, shadowSize: 1024, shadowEveryOtherFrame: true, walkers: 8, seated: 4 },
  1: { pixelRatio: 1.25, ambientOcclusion: false, shadowSize: 2048, shadowEveryOtherFrame: false, walkers: 12, seated: 8 },
  2: { pixelRatio: 2, ambientOcclusion: true, shadowSize: 4096, shadowEveryOtherFrame: false, walkers: 16, seated: 8 },
};

const STORAGE_KEY = 'gta65-quality';

export function settingsFor(t: Tier): TierSettings {
  return SETTINGS[t];
}

export interface TierChoice {
  tier: Tier;
  // Chosen explicitly with ?q=, so it is not adjusted automatically.
  locked: boolean;
}

function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) {
    return 'none';
  }
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

// Order of precedence: ?q= in the URL, then what this browser settled on last time, then a guess
// from the GPU name. Integrated and mobile GPUs start at medium and step down if they struggle.
export function initialTier(): TierChoice {
  const q = new URLSearchParams(location.search).get('q');
  const asked = TIER_NAMES.indexOf((q ?? '') as (typeof TIER_NAMES)[number]);
  if (asked >= 0) {
    saveTier(asked as Tier);
    return { tier: asked as Tier, locked: true };
  }
  const stored = Number(localStorage.getItem(STORAGE_KEY));
  if (localStorage.getItem(STORAGE_KEY) !== null && stored >= 0 && stored <= 2) {
    return { tier: stored as Tier, locked: false };
  }
  return { tier: guessTier(), locked: false };
}

function guessTier(): Tier {
  const name = gpuName();
  if (name === 'none' || /swiftshader|llvmpipe|software|basic render/i.test(name)) {
    return 0;
  }
  if (window.matchMedia('(pointer: coarse)').matches) {
    return 0;
  }
  if (/intel|mali|adreno|powervr|videocore|radeon\(tm\) graphics|vega \d+ graphics/i.test(name)) {
    return 1;
  }
  return 2;
}

export function saveTier(t: Tier): void {
  try {
    localStorage.setItem(STORAGE_KEY, String(t));
  } catch {
    // Private mode: just don't remember.
  }
}
