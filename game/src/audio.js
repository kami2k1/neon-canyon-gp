// Sound, synthesised with WebAudio — no audio assets. An engine hum that
// rises with speed, a skid noise while drifting or scraping, beeps for the
// countdown lights and a little fanfare at the finish. The AudioContext
// is built lazily on the first gesture, and M toggles mute.
import { MUTE_KEY } from './config.js';

export function createAudio() {
  let context = null;
  let engineOsc1 = null;
  let engineOsc2 = null;
  let engineGain = null;
  let skidSource = null;
  let skidGain = null;
  let muted = false;
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      context = new AudioContextClass();
    } catch {
      return false;
    }
    // Engine: two detuned oscillators through a low-pass filter.
    engineOsc1 = context.createOscillator();
    engineOsc1.type = 'sawtooth';
    engineOsc2 = context.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.detune.value = 8;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineOsc1.connect(filter);
    engineOsc2.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(context.destination);
    engineOsc1.start();
    engineOsc2.start();
    // Skid: looped noise through a band-pass.
    const length = context.sampleRate;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    skidSource = context.createBufferSource();
    skidSource.buffer = buffer;
    skidSource.loop = true;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1200;
    band.Q.value = 2;
    skidGain = context.createGain();
    skidGain.gain.value = 0;
    skidSource.connect(band);
    band.connect(skidGain);
    skidGain.connect(context.destination);
    skidSource.start();
    return true;
  }

  function tone(frequency, duration, delay) {
    if (!ensure() || muted) return;
    const when = context.currentTime + (delay || 0);
    const osc = context.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.15, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  return {
    get muted() {
      return muted;
    },
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume();
    },
    engine(speed, topSpeed) {
      if (!ensure() || muted) return;
      const ratio = Math.max(0, Math.min(1, speed / topSpeed));
      const frequency = 60 + ratio * 140;
      engineOsc1.frequency.value = frequency;
      engineOsc2.frequency.value = frequency * 1.5;
      engineGain.gain.value = 0.05 + ratio * 0.06;
    },
    skid(amount) {
      if (!ensure()) return;
      skidGain.gain.value = muted ? 0 : Math.max(0, Math.min(0.12, amount));
    },
    beep(final) {
      tone(final ? 880 : 440, final ? 0.35 : 0.12, 0);
    },
    fanfare() {
      tone(523, 0.15, 0);
      tone(659, 0.15, 0.15);
      tone(784, 0.3, 0.3);
    },
    setMuted(value) {
      muted = value;
      try {
        window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        // Storage can be off: the mute then lasts this visit only.
      }
      if (engineGain) engineGain.gain.value = 0;
      if (skidGain) skidGain.gain.value = 0;
    },
  };
}
