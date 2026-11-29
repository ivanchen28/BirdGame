/**
 * Deterministic seeded RNG (sfc32). The state lives inside GameState so every
 * client that replays the same action log produces the same shuffles and rolls.
 */
export type RngState = number[]; // 4 x uint32

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

export function seedRng(seed: string): RngState {
  const next = xmur3(seed);
  const s = [next(), next(), next(), next()];
  // Warm up
  for (let i = 0; i < 12; i++) nextFloat(s);
  return s;
}

/** Returns a float in [0, 1) and advances the state in place. */
export function nextFloat(s: RngState): number {
  let [a, b, c, d] = s;
  a >>>= 0;
  b >>>= 0;
  c >>>= 0;
  d >>>= 0;
  let t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  t = (t + d) | 0;
  c = (c + t) | 0;
  s[0] = a >>> 0;
  s[1] = b >>> 0;
  s[2] = c >>> 0;
  s[3] = d >>> 0;
  return (t >>> 0) / 4294967296;
}

export function randInt(s: RngState, n: number): number {
  return Math.floor(nextFloat(s) * n);
}

export function shuffleInPlace<T>(s: RngState, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(s, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 12);
}
