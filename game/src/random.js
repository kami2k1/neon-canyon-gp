// A small seeded random source (mulberry32) so the canyon's rock speckles
// and the race's little variations are the same for a given seed. The
// screenshots run with a fixed seed, so the same seed always gives the
// same frame.

export function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
