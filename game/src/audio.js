// Procedural Web Audio: ambient hum, filtered thruster rumble, lidar ping, discovery chord, UI clicks.
// Silent until unlocked by a user gesture; every call is a no-op before that.

export function createAudio() {
  let ac = null, master = null, thrustGain = null, thrustFilter = null, muted = false;

  function noiseBuffer(seconds) {
    const buf = ac.createBuffer(1, ac.sampleRate * seconds, ac.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; }
    return buf;
  }

  function unlock() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ac = new Ctx();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ac.destination);

    const hum = ac.createGain(); hum.gain.value = 0.05; hum.connect(master);
    const humFilter = ac.createBiquadFilter(); humFilter.type = 'lowpass'; humFilter.frequency.value = 420; humFilter.connect(hum);
    for (const [f, detune] of [[55, 0], [82.4, 6], [110, -4]]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = detune; o.connect(humFilter); o.start();
    }
    const lfo = ac.createOscillator(), lfoGain = ac.createGain(); lfo.frequency.value = 0.07; lfoGain.gain.value = 160;
    lfo.connect(lfoGain); lfoGain.connect(humFilter.frequency); lfo.start();

    const src = ac.createBufferSource(); src.buffer = noiseBuffer(2); src.loop = true;
    thrustFilter = ac.createBiquadFilter(); thrustFilter.type = 'lowpass'; thrustFilter.frequency.value = 300; thrustFilter.Q.value = 2;
    thrustGain = ac.createGain(); thrustGain.gain.value = 0;
    src.connect(thrustFilter); thrustFilter.connect(thrustGain); thrustGain.connect(master); src.start();
  }

  function tone(freq, start, dur, type = 'sine', vol = 0.2, slideTo = null) {
    if (!ac) return;
    const t0 = ac.currentTime + start, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }

  return {
    unlock,
    get ready() { return !!ac; },
    toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.6; return muted; },
    setThrust(level, overdrive) {
      if (!ac) return;
      const now = ac.currentTime;
      thrustGain.gain.setTargetAtTime(level > 0.05 ? 0.12 + level * 0.12 : 0, now, 0.08);
      thrustFilter.frequency.setTargetAtTime(overdrive ? 900 : 260 + level * 300, now, 0.1);
    },
    ping() { tone(1320, 0, 0.6, 'sine', 0.18, 660); tone(1980, 0.05, 0.5, 'triangle', 0.06, 990); },
    discovery() { [392, 493.9, 587.3, 784].forEach((f, i) => tone(f, i * 0.09, 1.6, 'triangle', 0.1)); tone(196, 0, 1.8, 'sine', 0.12); },
    reveal() { tone(880, 0, 0.25, 'square', 0.04, 1760); },
    click() { tone(660, 0, 0.07, 'square', 0.05); },
    alarm() { tone(440, 0, 0.18, 'sawtooth', 0.06, 330); },
    install() { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, i * 0.06, 0.35, 'square', 0.04)); },
  };
}
