/* Lightweight Web Audio Synthesizer for Tactile Card Game SFX */
(function (root) {
  'use strict';

  let ctx = null;
  let muted = false;

  function getCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function noiseBurst(duration, freq, q, gainVal) {
    const ac = getCtx();
    if (!ac) return;
    const sampleRate = ac.sampleRate;
    const buffer = ac.createBuffer(1, Math.floor(sampleRate * duration), sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;

    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(gainVal, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start();
  }

  function tone(freq, endFreq, duration, type, gainVal, delay) {
    const ac = getCtx();
    if (!ac) return;
    const t = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    }
    gain.gain.setValueAtTime(gainVal, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  root.CrazySounds = {
    unlock() {
      getCtx();
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    playCard() {
      noiseBurst(0.075, 1900, 1.3, 0.22);
      tone(220, 130, 0.055, 'triangle', 0.08);
    },
    drawCard() {
      noiseBurst(0.09, 1400, 1.8, 0.16);
      tone(310, 420, 0.06, 'sine', 0.05);
    },
    shuffle() {
      for (let i = 0; i < 4; i++) {
        setTimeout(() => noiseBurst(0.06, 1700 + i * 220, 1.4, 0.14), i * 55);
      }
    },
    switcher() {
      tone(440, 660, 0.16, 'sine', 0.12, 0);
      tone(660, 880, 0.22, 'triangle', 0.1, 0.08);
    },
    skip() {
      tone(520, 260, 0.14, 'sawtooth', 0.07, 0);
      tone(260, 180, 0.14, 'sawtooth', 0.05, 0.07);
    },
    attack() {
      tone(190, 95, 0.26, 'sawtooth', 0.11, 0);
      tone(140, 70, 0.3, 'triangle', 0.14, 0.05);
      noiseBurst(0.14, 800, 0.9, 0.18);
    },
    sweep(count) {
      const n = Math.min(Math.max(count || 3, 2), 7);
      for (let i = 0; i < n; i++) {
        setTimeout(() => {
          noiseBurst(0.06, 1800 + i * 180, 1.2, 0.16);
          tone(360 + i * 75, 420 + i * 85, 0.08, 'triangle', 0.07);
        }, i * 65);
      }
    },
    crazyBust() {
      tone(280, 120, 0.28, 'sawtooth', 0.12, 0);
      tone(220, 110, 0.28, 'square', 0.08, 0.12);
      tone(160, 80, 0.35, 'sawtooth', 0.11, 0.24);
    },
    illegalShake() {
      tone(180, 140, 0.12, 'square', 0.06);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        tone(f, f * 1.01, 0.35, 'triangle', 0.12, i * 0.11);
      });
    },
  };
})(typeof self !== 'undefined' ? self : this);
