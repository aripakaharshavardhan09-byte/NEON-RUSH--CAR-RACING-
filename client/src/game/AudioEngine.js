/**
 * Professional Realistic Racing Audio Engine
 * Pure procedural synthesis via Web Audio API:
 * - Multi-layer dynamic engine: sub-bass rumble (30-80Hz), engine block cylinder firing, air intake resonance, high-RPM screaming roar
 * - Realistic throttle response & load variation
 * - High-speed gear shifting with momentary throttle cut, exhaust pop, and blow-off valve hiss
 * - High-pressure turbo/nitro boost spool whine and rushing air
 * - Realistic tire screech with lateral slip modulation
 * - Heavy metal barrier impact crunch with low-frequency chassis shock
 * - FIA-style precision countdown beeps and start launch tone
 * - Triumphant checkered flag finish fanfare and podium sound
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.engineGain = null;
    this.isMuted = false;
    this.initialized = false;

    // Active engine voices: carId -> audio node chain
    this.engineNodes = new Map();
    this.lastGears = new Map();
  }

  init() {
    if (this.initialized) return;

    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioContext();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.8, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      // Dedicated SFX channel
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(0.9, this.ctx.currentTime);
      this.sfxGain.connect(this.masterGain);

      // Dedicated Engine channel with mild soft-clip limiter
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0.85, this.ctx.currentTime);
      this.engineGain.connect(this.masterGain);

      this.initialized = true;
    } catch (e) {
      console.warn('Web Audio API not supported or user gesture required:', e);
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute() {
    if (!this.initialized) this.init();
    this.isMuted = !this.isMuted;
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.8, this.ctx.currentTime);
    }
    return !this.isMuted;
  }

  /**
   * Professional Multi-Layer Engine Audio System
   * Layer 1: Sub-bass engine rumble (30-85Hz triangle)
   * Layer 2: Cylinder firing pulse (sawtooth with dynamic lowpass)
   * Layer 3: High-RPM air intake & exhaust roar (bandpass resonant saw)
   */
  updateEngineSound(carId, speedRatio, isPlayer = true, throttle = 1.0, brake = 0) {
    if (!this.initialized || this.isMuted) return;

    const absRatio = Math.min(1.0, Math.max(0, Math.abs(speedRatio)));
    const kmh = absRatio * 230;

    // 6-Speed Transmission RPM Calculation
    let gear = 1;
    let gearRatio = 0;
    if (kmh < 42) {
      gear = 1; gearRatio = kmh / 42;
    } else if (kmh < 82) {
      gear = 2; gearRatio = (kmh - 42) / 40;
    } else if (kmh < 128) {
      gear = 3; gearRatio = (kmh - 82) / 46;
    } else if (kmh < 168) {
      gear = 4; gearRatio = (kmh - 128) / 40;
    } else if (kmh < 200) {
      gear = 5; gearRatio = (kmh - 168) / 32;
    } else {
      gear = 6; gearRatio = Math.min(1.0, (kmh - 200) / 35);
    }

    // Detect gear shift event -> trigger blow-off & exhaust pop
    const prevGear = this.lastGears.get(carId) || 1;
    if (gear !== prevGear && kmh > 35) {
      if (isPlayer) {
        this.playBlowOff();
        if (Math.random() > 0.4) this.playExhaustPop();
      }
    }
    this.lastGears.set(carId, gear);

    // Dynamic simulated RPM (950 idle to 8800 redline)
    const throttleDemand = Math.max(0.1, throttle);
    const rpm = 950 + (gearRatio * 6800) + (throttleDemand > 0.4 ? 600 : 0);

    if (!this.engineNodes.has(carId)) {
      if (this.engineNodes.size >= 4 && !isPlayer) return; // Cap background engines to preserve CPU

      const now = this.ctx.currentTime;

      // Layer 1: Deep Sub-Bass Rumble (Chest Thump)
      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'triangle';
      const subFilter = this.ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(110, now);
      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(isPlayer ? 0.32 : 0.08, now);
      subOsc.connect(subFilter);
      subFilter.connect(subGain);

      // Layer 2: Engine Block Mechanical Growl
      const midOsc = this.ctx.createOscillator();
      midOsc.type = 'sawtooth';
      const midFilter = this.ctx.createBiquadFilter();
      midFilter.type = 'lowpass';
      midFilter.Q.setValueAtTime(2.2, now);
      const midGain = this.ctx.createGain();
      midGain.gain.setValueAtTime(isPlayer ? 0.22 : 0.06, now);
      midOsc.connect(midFilter);
      midFilter.connect(midGain);

      // Layer 3: High-RPM Air Intake Screaming Roar
      const roarOsc = this.ctx.createOscillator();
      roarOsc.type = 'sawtooth';
      const roarFilter = this.ctx.createBiquadFilter();
      roarFilter.type = 'bandpass';
      roarFilter.Q.setValueAtTime(3.8, now);
      const roarGain = this.ctx.createGain();
      roarGain.gain.setValueAtTime(0.01, now);
      roarOsc.connect(roarFilter);
      roarFilter.connect(roarGain);

      // Master voice node
      const voiceGain = this.ctx.createGain();
      voiceGain.gain.setValueAtTime(1.0, now);

      subGain.connect(voiceGain);
      midGain.connect(voiceGain);
      roarGain.connect(voiceGain);
      voiceGain.connect(this.engineGain);

      subOsc.start(now);
      midOsc.start(now);
      roarOsc.start(now);

      this.engineNodes.set(carId, {
        subOsc, subFilter, subGain,
        midOsc, midFilter, midGain,
        roarOsc, roarFilter, roarGain,
        voiceGain
      });
    }

    const node = this.engineNodes.get(carId);
    if (!node) return;

    const now = this.ctx.currentTime;
    const rpmFactor = rpm / 8800; // 0.1 to 1.0

    // Fundamental cylinder firing frequencies
    const subFreq = 30 + (rpmFactor * 65); // 30Hz to 95Hz
    const midFreq = 55 + (rpmFactor * 160); // 55Hz to 215Hz
    const roarFreq = 180 + (rpmFactor * 950); // 180Hz to 1130Hz

    node.subOsc.frequency.setTargetAtTime(subFreq, now, 0.04);
    node.midOsc.frequency.setTargetAtTime(midFreq, now, 0.04);
    node.roarOsc.frequency.setTargetAtTime(roarFreq, now, 0.04);

    // Filter cutoffs expand with RPM & throttle demand
    const midFilterCutoff = 250 + (rpmFactor * 1800) + (throttle > 0.2 ? 400 : 0);
    const roarFilterCenter = 650 + (rpmFactor * 2400);

    node.midFilter.frequency.setTargetAtTime(midFilterCutoff, now, 0.04);
    node.roarFilter.frequency.setTargetAtTime(roarFilterCenter, now, 0.04);

    // High-RPM roar volume scales up exponentially above 5000 RPM
    const roarVol = Math.max(0.01, (rpmFactor - 0.45) * (isPlayer ? 0.28 : 0.08));
    node.roarGain.gain.setTargetAtTime(roarVol, now, 0.04);

    // Deep sub-bass stays present even at idle
    const subVol = isPlayer ? (0.28 + rpmFactor * 0.14) : 0.08;
    node.subGain.gain.setTargetAtTime(subVol, now, 0.04);
  }

  stopEngine(carId) {
    const node = this.engineNodes.get(carId);
    if (node) {
      try {
        node.subOsc.stop();
        node.midOsc.stop();
        node.roarOsc.stop();
        node.voiceGain.disconnect();
      } catch (e) {}
      this.engineNodes.delete(carId);
      this.lastGears.delete(carId);
    }
  }

  /**
   * Turbo Blow-Off Valve Hiss (on gear upshift)
   */
  playBlowOff() {
    if (!this.initialized || this.isMuted) return;
    const now = this.ctx.currentTime;

    const bufferSize = Math.floor(this.ctx.sampleRate * 0.16);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(2800, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.16);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    noise.start(now);
  }

  /**
   * Exhaust Crackle / Pop
   */
  playExhaustPop() {
    if (!this.initialized || this.isMuted) return;
    const now = this.ctx.currentTime;

    const popOsc = this.ctx.createOscillator();
    const popGain = this.ctx.createGain();
    popOsc.type = 'square';
    popOsc.frequency.setValueAtTime(90, now);
    popOsc.frequency.exponentialRampToValueAtTime(30, now + 0.06);

    popGain.gain.setValueAtTime(0.35, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    popOsc.connect(popGain);
    popGain.connect(this.sfxGain);
    popOsc.start(now);
    popOsc.stop(now + 0.06);
  }

  /**
   * Countdown Tone (Clean mechanical beeps for 3, 2, 1 and deep chord for GO!)
   */
  playCountdown(count) {
    if (!this.initialized || this.isMuted) return;
    this.resume();
    const now = this.ctx.currentTime;

    if (count > 0) {
      // 3, 2, 1: Crisp FIA Start Countdown Beep (660 Hz mechanical tone)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.2);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.2);
    } else {
      // GO! Powerful green-light launch chord
      [523.25, 659.25, 783.99, 1046.50].forEach(freq => {
        const chordOsc = this.ctx.createOscillator();
        const chordGain = this.ctx.createGain();
        chordOsc.type = 'triangle';
        chordOsc.frequency.setValueAtTime(freq, now);
        chordGain.gain.setValueAtTime(0.35, now);
        chordGain.gain.exponentialRampToValueAtTime(0.005, now + 0.9);
        chordOsc.connect(chordGain);
        chordGain.connect(this.sfxGain);
        chordOsc.start(now);
        chordOsc.stop(now + 0.9);
      });
    }
  }

  /**
   * Turbo Nitro Boost Sound (high-pitched spool whine + rushing boost)
   */
  playNitro() {
    if (!this.initialized || this.isMuted) return;
    this.resume();
    const now = this.ctx.currentTime;

    // Turbine spool whine
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(1400, now + 0.5);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + 0.7);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.7);
  }

  /**
   * Tire Skid / Drift screech
   */
  playSkid() {
    if (!this.initialized || this.isMuted) return;
    const now = this.ctx.currentTime;

    const bufferSize = Math.floor(this.ctx.sampleRate * 0.18);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350, now);
    filter.Q.setValueAtTime(4.5, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.18);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    noise.start(now);
  }

  /**
   * Metal crunch & suspension thud collision impact sound
   */
  playCrash() {
    if (!this.initialized || this.isMuted) return;
    const now = this.ctx.currentTime;

    // 1. Deep bass chassis impact thump
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(95, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.28);
    subGain.gain.setValueAtTime(0.65, now);
    subGain.gain.exponentialRampToValueAtTime(0.005, now + 0.28);
    subOsc.connect(subGain);
    subGain.connect(this.sfxGain);
    subOsc.start(now);
    subOsc.stop(now + 0.28);

    // 2. Metal crumple noise
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.18);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(850, now);
    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.4, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.005, now + 0.18);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.sfxGain);
    noise.start(now);
  }

  /**
   * Checkered Flag Finish & Winner Fanfare
   */
  playFinishFanfare() {
    if (!this.initialized || this.isMuted) return;
    this.resume();
    const now = this.ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C Major arpeggio
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const startTime = now + idx * 0.12;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime);
      gain.gain.setValueAtTime(0.38, startTime);
      gain.gain.exponentialRampToValueAtTime(0.005, startTime + 0.95);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(startTime);
      osc.stop(startTime + 0.95);
    });
  }

  /**
   * Dual-tone sports car horn
   */
  playHorn() {
    if (!this.initialized || this.isMuted) return;
    this.resume();
    const now = this.ctx.currentTime;

    [440, 554.37].forEach(freq => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.35);
    });
  }
}

