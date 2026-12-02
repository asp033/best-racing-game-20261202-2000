// Synthesised sound: engine hum + drift noise, all WebAudio, no files.
// Created lazily on the first user gesture so autoplay rules never error.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let noiseSrc = null;
  let noiseGain = null;
  let noiseFilter = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 900;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();

      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      // Deterministic pseudo-noise from a sine hash (no Math.random).
      for (let i = 0; i < len; i++) {
        const s = Math.sin(i * 12.9898) * 43758.5453;
        data[i] = (s - Math.floor(s)) * 2 - 1;
      }
      noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buf;
      noiseSrc.loop = true;
      noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 1200;
      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noiseSrc.start();
    } catch {
      ctx = null;
    }
  }

  return {
    ensure,
    // speed01: 0..1, drifting: bool, racing: bool (silent on menus).
    update(speed01, drifting, racing) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const target = racing ? 0.02 + speed01 * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, t, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speed01 * 165, t, 0.06);
      noiseGain.gain.setTargetAtTime(drifting && racing ? 0.045 : 0, t, 0.05);
    },
    beep(freq, dur = 0.12) {
      if (!ctx) return;
      try {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = freq;
        g.gain.setValueAtTime(0.12, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + dur);
      } catch {
        // Sound is garnish; never break the game.
      }
    },
  };
}
