/**
 * Mobile Web Audio Procedural Racing Synthesizer
 * Optimized for low latency, zero garbage-collection stutter, and realistic automotive acoustics:
 * - Low smooth engine idle (throaty, warm purr)
 * - Acceleration roar with responsive acoustic manifold filter
 * - High-RPM sports car pitch curve
 * - Realistic transmission gear shifts with subtle exhaust ignition pops
 * - Deep turbo nitro whoosh with punchy sub-bass
 * - Tyre scrub friction sound under hard braking & drifting
 * - Visceral crunch / composite impact sound on collisions
 * - Celebratory racing victory fanfare at race finish
 * - Automatic node lifecycle management: All temporary nodes are disconnected on ended
 */
export class MobileAudio {
  constructor() {
    this.ctx = null;
    this.unlocked = false;

    // Persistent Engine Sound Nodes
    this.engineRunning = false;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineSub = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.distortionNode = null;

    // State Tracking
    this.currentRPM = 900;
    this.targetRPM = 900;
    this.currentGear = 1;
    this.lastShiftTime = 0;
    this.lastNitroTime = 0;
    this.lastBrakeTime = 0;
    this.lastDriftTime = 0;
    this.lastCollisionTime = 0;

    // Pre-allocated noise buffer for performance
    this.noiseBuffer = null;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.initNoiseBuffer();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  initNoiseBuffer() {
    if (!this.ctx || this.noiseBuffer) return;
    const bufferSize = this.ctx.sampleRate * 2; // 2 seconds loopable noise
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  makeDistortionCurve(amount = 14) {
    const k = typeof amount === 'number' ? amount : 14;
    const n_samples = 256;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  /**
   * Helper to automatically disconnect audio nodes on completion to prevent memory leaks
   */
  autoCleanup(sourceNode, ...nodesToDisconnect) {
    if (!sourceNode) return;
    sourceNode.onended = () => {
      try { sourceNode.disconnect(); } catch (_) {}
      for (const node of nodesToDisconnect) {
        if (node) {
          try { node.disconnect(); } catch (_) {}
        }
      }
    };
  }

  // -------------------------------------------------------------
  // REALISTIC ENGINE SYNTHESIZER
  // -------------------------------------------------------------
  startEngine() {
    this.init();
    if (!this.ctx || this.engineRunning) return;

    try {
      const now = this.ctx.currentTime;

      // 1. Dual rich oscillators for petrol sports engine rumble + sub rumble
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineSub = this.ctx.createOscillator();

      this.engineOsc1.type = 'sawtooth';
      this.engineOsc2.type = 'triangle';
      this.engineSub.type = 'sine';

      // Base idle frequency (~48Hz fundamental, deep sports car purr)
      this.engineOsc1.frequency.setValueAtTime(46, now);
      this.engineOsc2.frequency.setValueAtTime(47.2, now);
      this.engineSub.frequency.setValueAtTime(23, now);

      // 2. Resonant acoustic intake / manifold filter (soft low-pass for warm tone)
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(240, now);
      this.engineFilter.Q.setValueAtTime(2.2, now);

      // 3. Warm saturation curve for pleasant petrol exhaust tone without harshness
      this.distortionNode = this.ctx.createWaveShaper();
      this.distortionNode.curve = this.makeDistortionCurve(10);
      this.distortionNode.oversample = 'none';

      // 4. Master Engine Gain
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0.001, now);
      this.engineGain.gain.linearRampToValueAtTime(0.24, now + 0.25);

      // Connect Graph: Oscs -> Distortion -> Filter -> Gain -> Destination
      this.engineOsc1.connect(this.distortionNode);
      this.engineOsc2.connect(this.distortionNode);
      this.engineSub.connect(this.engineFilter);
      this.distortionNode.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);

      this.engineOsc1.start(now);
      this.engineOsc2.start(now);
      this.engineSub.start(now);

      this.engineRunning = true;
      this.currentRPM = 900;
      this.currentGear = 1;
    } catch (e) {
      console.warn('[MobileAudio] startEngine error:', e);
    }
  }

  updateEngine(speedKmh = 0, throttle = 0, brake = 0, isBoosting = false) {
    if (!this.engineRunning || !this.ctx || !this.engineOsc1 || !this.engineFilter || !this.engineGain) return;

    const absSpeed = Math.abs(speedKmh);
    const now = this.ctx.currentTime;

    // 5-Speed Transmission Simulation
    const gearLimits = [0, 48, 98, 155, 220, 999];
    let newGear = 1;
    for (let g = 1; g <= 5; g++) {
      if (absSpeed >= gearLimits[g - 1]) newGear = g;
    }

    // Detect gear shift event (plays subtle transmission snap & exhaust drop)
    if (newGear !== this.currentGear && (now - this.lastShiftTime > 0.55)) {
      this.currentGear = newGear;
      this.lastShiftTime = now;
      this.playGearShiftSound();
    }

    // Calculate simulated RPM based on speed in current gear + throttle pedal
    const gearBase = gearLimits[this.currentGear - 1] || 0;
    const gearTop = gearLimits[this.currentGear] || 280;
    const gearSpan = Math.max(18, gearTop - gearBase);
    const speedRatioInGear = Math.min(1.0, Math.max(0, (absSpeed - gearBase) / gearSpan));

    // Base RPM from speed + rev flare from accelerator
    const baseRPM = 880 + speedRatioInGear * 5200;
    const throttleBoost = throttle * (absSpeed < 6 ? 2100 : 750);
    const nitroBoost = isBoosting ? 1100 : 0;
    this.targetRPM = Math.min(7800, baseRPM + throttleBoost + nitroBoost);

    // Smooth RPM interpolation
    this.currentRPM += (this.targetRPM - this.currentRPM) * 0.28;

    // Map RPM to fundamental oscillator frequencies (44Hz at idle, up to ~380Hz at redline)
    const fundamentalFreq = 44 + (this.currentRPM / 7800) * 336;
    this.engineOsc1.frequency.setTargetAtTime(fundamentalFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(fundamentalFreq * 1.012, now, 0.04);
    if (this.engineSub) {
      this.engineSub.frequency.setTargetAtTime(fundamentalFreq * 0.5, now, 0.04);
    }

    // Manifold filter opens wide under full acceleration (throaty roar, pleasant acoustics)
    const throttleOpen = Math.max(throttle, isBoosting ? 1.0 : 0);
    const filterCutoff = 220 + (this.currentRPM / 7800) * 1400 + throttleOpen * 750;
    this.engineFilter.frequency.setTargetAtTime(filterCutoff, now, 0.05);

    // Engine volume: punchy when accelerating, gently drops on idle/coast
    let volume = 0.20 + (this.currentRPM / 7800) * 0.16 + throttleOpen * 0.12;
    if (brake > 0) volume *= 0.82;
    this.engineGain.gain.setTargetAtTime(volume, now, 0.05);
  }

  stopEngine() {
    if (!this.engineRunning || !this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      if (this.engineGain) {
        this.engineGain.gain.setTargetAtTime(0.001, now, 0.12);
      }
      setTimeout(() => {
        if (this.engineOsc1) {
          try { this.engineOsc1.stop(); this.engineOsc1.disconnect(); } catch (_) {}
          this.engineOsc1 = null;
        }
        if (this.engineOsc2) {
          try { this.engineOsc2.stop(); this.engineOsc2.disconnect(); } catch (_) {}
          this.engineOsc2 = null;
        }
        if (this.engineSub) {
          try { this.engineSub.stop(); this.engineSub.disconnect(); } catch (_) {}
          this.engineSub = null;
        }
        if (this.distortionNode) {
          try { this.distortionNode.disconnect(); } catch (_) {}
          this.distortionNode = null;
        }
        if (this.engineFilter) {
          try { this.engineFilter.disconnect(); } catch (_) {}
          this.engineFilter = null;
        }
        if (this.engineGain) {
          try { this.engineGain.disconnect(); } catch (_) {}
          this.engineGain = null;
        }
        this.engineRunning = false;
      }, 160);
    } catch (e) {
      this.engineRunning = false;
    }
  }

  // -------------------------------------------------------------
  // GEAR SHIFT / TRANSMISSION SNAP
  // -------------------------------------------------------------
  playGearShiftSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;

    // Quick clutch pop / exhaust ignition pop with auto-cleanup
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.05);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    this.autoCleanup(osc, gain);

    osc.start(now);
    osc.stop(now + 0.05);
  }

  // -------------------------------------------------------------
  // NITRO TURBO BOOST & WHOOSH
  // -------------------------------------------------------------
  playNitroSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastNitroTime < 0.5) return;
    this.lastNitroTime = now;

    // 1. Sub-bass boost boom (75Hz -> 26Hz) with auto-cleanup
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(75, now);
    subOsc.frequency.exponentialRampToValueAtTime(26, now + 0.3);

    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    subOsc.connect(subGain);
    subGain.connect(this.ctx.destination);
    this.autoCleanup(subOsc, subGain);

    subOsc.start(now);
    subOsc.stop(now + 0.3);

    // 2. High-speed turbo spool whoosh with auto-cleanup
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(580, now + 0.38);
      filter.Q.setValueAtTime(2.8, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.38, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      this.autoCleanup(noise, filter, gain);

      noise.start(now);
      noise.stop(now + 0.38);
    }
  }

  // -------------------------------------------------------------
  // BRAKE & TYRE FRICTION SCRUB
  // -------------------------------------------------------------
  playBrakeSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBrakeTime < 0.38) return;
    this.lastBrakeTime = now;

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(780, now);
      filter.frequency.linearRampToValueAtTime(580, now + 0.24);
      filter.Q.setValueAtTime(3.8, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      this.autoCleanup(noise, filter, gain);

      noise.start(now);
      noise.stop(now + 0.24);
    }
  }

  // -------------------------------------------------------------
  // BARRIER / CAR IMPACT CRASH
  // -------------------------------------------------------------
  playCollisionSound(severity = 20) {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCollisionTime < 0.25) return;
    this.lastCollisionTime = now;

    const intensity = Math.min(1.0, Math.max(0.3, severity / 30));

    // 1. Heavy low transient kick with auto-cleanup
    const kick = this.ctx.createOscillator();
    const kickGain = this.ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(88, now);
    kick.frequency.exponentialRampToValueAtTime(24, now + 0.14);

    kickGain.gain.setValueAtTime(0.5 * intensity, now);
    kickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    kick.connect(kickGain);
    kickGain.connect(this.ctx.destination);
    this.autoCleanup(kick, kickGain);

    kick.start(now);
    kick.stop(now + 0.14);

    // 2. Crunchy impact shatter noise with auto-cleanup
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.18);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.42 * intensity, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      this.autoCleanup(noise, filter, noiseGain);

      noise.start(now);
      noise.stop(now + 0.18);
    }
  }

  // -------------------------------------------------------------
  // RACE FINISH / VICTORY FANFARE
  // -------------------------------------------------------------
  playFinishSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;

    const chord = [523.25, 659.25, 783.99, 1046.50];
    chord.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.linearRampToValueAtTime(0.26, now + idx * 0.08 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 1.0);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      this.autoCleanup(osc, gain);

      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 1.0);
    });
  }

  // -------------------------------------------------------------
  // VICTORY WIN FANFARE
  // -------------------------------------------------------------
  playWinSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.linearRampToValueAtTime(0.25, now + idx * 0.09 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.85);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      this.autoCleanup(osc, gain);

      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.85);
    });
  }

  // -------------------------------------------------------------
  // DUAL-TONE SPORTS CAR HORN
  // -------------------------------------------------------------
  playHornSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [435, 545];
    freqs.forEach(f => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.linearRampToValueAtTime(0.20, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      this.autoCleanup(osc, gain);

      osc.start(now);
      osc.stop(now + 0.25);
    });
  }

  // -------------------------------------------------------------
  // DRIFT & TIRE SKID FRICTION
  // -------------------------------------------------------------
  playDriftSound() {
    if (!this.unlocked || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastDriftTime < 0.28) return;
    this.lastDriftTime = now;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1020, now);
    filter.frequency.linearRampToValueAtTime(740, now + 0.28);
    filter.Q.setValueAtTime(4.5, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    this.autoCleanup(noise, filter, gain);

    noise.start(now);
    noise.stop(now + 0.28);
  }

  // -------------------------------------------------------------
  // ELIMINATED / CRITICAL DAMAGE SHUTDOWN SOUND
  // -------------------------------------------------------------
  playEliminatedSound() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    this.autoCleanup(osc, gain);

    osc.start(now);
    osc.stop(now + 0.6);
  }

  // -------------------------------------------------------------
  // CHIMES & REVS (COUNTDOWN & PADDOCK)
  // -------------------------------------------------------------
  playJoinChime() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    this.autoCleanup(osc, gain);

    osc.start(now);
    osc.stop(now + 0.32);
  }

  playConnectedChime() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];

    freqs.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.07;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);

      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      this.autoCleanup(osc, gain);

      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playCountdownRev(count) {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (count === 3) {
      this.synthesizeRev(now, 80, 160, 0.68, 0.36);
    } else if (count === 2) {
      this.synthesizeRev(now, 140, 250, 0.68, 0.42);
    } else if (count === 1) {
      this.synthesizeRev(now, 220, 360, 0.72, 0.48);
    }
  }

  synthesizeRev(startTime, startFreq, endFreq, duration, volume) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration * 0.6);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.08, startTime + duration);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(startFreq * 3.8, startTime);
    filter.frequency.exponentialRampToValueAtTime(endFreq * 4.5, startTime + duration * 0.6);

    gain.gain.setValueAtTime(0.01, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    this.autoCleanup(osc, filter, gain);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  playLaunchBlast() {
    if (!this.unlocked || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(1100, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(360, now + 0.5);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.38, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      this.autoCleanup(noise, noiseFilter, noiseGain);

      noise.start(now);
      noise.stop(now + 0.5);
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.65);

    gain.gain.setValueAtTime(0.52, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.75);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    this.autoCleanup(osc, gain);

    osc.start(now);
    osc.stop(now + 0.75);
  }
}
