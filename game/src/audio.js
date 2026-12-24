/**
 * Procedural WebAudio synthesizer for Embervale:
 * gentle pentatonic ambient arpeggio and synthesized gameplay sound effects.
 * Zero external audio assets; initializes cleanly after the first user gesture.
 */

export function createAudio() {
  let ctx = null;
  let masterGain = null;
  let muted = false;
  let unlocked = false;
  let arpTimer = 0;
  let arpStep = 0;

  // Warm D-major pentatonic frequencies across two octaves
  const ARP_NOTES = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 440.0];

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.28;
      masterGain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    unlocked = true;
    ensureContext();
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.28, ctx.currentTime, 0.03);
    }
  }

  function toggleMute() {
    setMuted(!muted);
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function playTone({ freq = 440, endFreq = null, type = 'sine', duration = 0.14, gain = 0.18, attack = 0.01 }) {
    if (muted || !unlocked) return;
    const c = ensureContext();
    if (!c || !masterGain || c.state !== 'running') return;

    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function updateAmbient(dt, active) {
    if (!active || muted || !unlocked) return;
    arpTimer -= dt;
    if (arpTimer <= 0) {
      arpTimer = 0.72;
      const base = ARP_NOTES[arpStep % ARP_NOTES.length];
      arpStep += 1;
      playTone({ freq: base, type: 'triangle', duration: 0.65, gain: 0.045, attack: 0.04 });
    }
  }

  function playStep() {
    playTone({ freq: 140 + Math.random() * 25, endFreq: 85, type: 'triangle', duration: 0.06, gain: 0.05, attack: 0.005 });
  }

  function playHoof() {
    playTone({ freq: 175 + Math.random() * 35, endFreq: 75, type: 'square', duration: 0.055, gain: 0.04, attack: 0.004 });
  }

  function playSplash() {
    playTone({ freq: 240, endFreq: 130, type: 'sine', duration: 0.16, gain: 0.08, attack: 0.01 });
  }

  function playSword() {
    playTone({ freq: 520, endFreq: 180, type: 'sawtooth', duration: 0.11, gain: 0.11, attack: 0.005 });
  }

  function playHit() {
    playTone({ freq: 190, endFreq: 68, type: 'square', duration: 0.12, gain: 0.14, attack: 0.005 });
  }

  function playPickup() {
    playTone({ freq: 587.33, endFreq: 880, type: 'sine', duration: 0.15, gain: 0.15, attack: 0.006 });
  }

  function playHeart() {
    playTone({ freq: 523.25, type: 'sine', duration: 0.12, gain: 0.14 });
    setTimeout(() => playTone({ freq: 659.25, type: 'sine', duration: 0.16, gain: 0.14 }), 70);
  }

  function playTalk() {
    playTone({ freq: 340 + Math.random() * 60, type: 'triangle', duration: 0.07, gain: 0.07 });
  }

  function playBell() {
    playTone({ freq: 587.33, type: 'sine', duration: 0.9, gain: 0.22, attack: 0.005 });
    setTimeout(() => playTone({ freq: 880, type: 'sine', duration: 0.85, gain: 0.14, attack: 0.005 }), 40);
  }

  function playQuestComplete() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((f, idx) => {
      setTimeout(() => playTone({ freq: f, type: 'triangle', duration: 0.28, gain: 0.17 }), idx * 95);
    });
  }

  return {
    unlock,
    setMuted,
    toggleMute,
    isMuted,
    updateAmbient,
    playStep,
    playHoof,
    playSplash,
    playSword,
    playHit,
    playPickup,
    playHeart,
    playTalk,
    playBell,
    playQuestComplete,
  };
}
