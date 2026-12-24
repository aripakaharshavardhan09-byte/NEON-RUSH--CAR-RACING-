import * as THREE from 'three';
import { Track } from './Track.js';
import { Environment } from './Environment.js';
import { Car } from './Car.js';
import { PhysicsEngine } from './Physics.js';
import { CameraManager } from './CameraManager.js';
import { ParticleSystem } from './Particles.js';
import { AudioEngine } from './AudioEngine.js';

export class GameEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.cars = new Map(); // id -> { id, carMesh, physics, config, isBot }

    // Callbacks
    this.onProgressUpdate = null;
    this.onPlayerEliminated = null;
    this.onNotification = null;

    this.initRenderer();
    this.initCamera();
    this.initSystems();
    this.initControls();

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  initCamera() {
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 1200);
    this.camera.position.set(0, 30, -100);
    this.cameraManager = new CameraManager(this.camera);
  }

  initSystems() {
    this.audio = new AudioEngine();
    this.particles = new ParticleSystem(this.scene);
    this.track = new Track(this.scene);
    this.environment = new Environment(this.scene, this.track);
    this.cameraManager.setTrack(this.track);

    this.physics = new PhysicsEngine(
      this.track,
      this.audio,
      this.particles,
      null
    );

    // Wire up physics callbacks
    this.physics.onProgressUpdate = (id, lap, cp, progress, health) => {
      if (this.onProgressUpdate) this.onProgressUpdate(id, lap, cp, progress, health);
    };

    this.physics.onPlayerEliminated = (id, reason) => {
      if (this.onPlayerEliminated) this.onPlayerEliminated(id, reason);
    };

    this.physics.onNotification = (badge, title, type) => {
      if (this.onNotification) this.onNotification(badge, title, type);
    };

    this.physics.onScreenShake = (intensity) => {
      this.cameraManager.addShake(intensity);
    };
  }

  initControls() {
    this.keys = {
      up: false,
      down: false,
      left: false,
      right: false,
      nitro: false,
      drift: false,
      reset: false
    };

    window.addEventListener('keydown', (e) => {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.keys.up = true; break;
        case 'KeyS': case 'ArrowDown': this.keys.down = true; break;
        case 'KeyA': case 'ArrowLeft': this.keys.left = true; break;
        case 'KeyD': case 'ArrowRight': this.keys.right = true; break;
        case 'Space': this.keys.nitro = true; break;
        case 'ShiftLeft': case 'ShiftRight': this.keys.drift = true; break;
        case 'KeyR': this.keys.reset = true; break;
        case 'KeyC': {
          const mode = this.cameraManager.cycleFocus();
          if (this.onNotification) this.onNotification('CAMERA', `${mode.toUpperCase()}`);
          break;
        }
        case 'KeyV': {
          const mode = this.cameraManager.toggleViewMode();
          if (this.onNotification) this.onNotification('CAMERA', `${mode.toUpperCase()}`);
          break;
        }
        case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4':
        case 'Digit5': case 'Digit6': case 'Digit7': case 'Digit8': {
          const playerIdx = parseInt(e.code.replace('Digit', ''));
          const target = this.cameraManager.selectPlayerByIndex(playerIdx);
          if (target && this.onNotification) {
            this.onNotification('CHASE', `FOLLOWING: P${playerIdx} ${target.config.name.toUpperCase()}`);
          }
          break;
        }
        case 'Digit0': case 'KeyB': {
          this.cameraManager.viewMode = 'BROADCAST';
          this.cameraManager.mode = 'BROADCAST';
          this.cameraManager.selectedCarId = null;
          if (this.onNotification) this.onNotification('CAMERA', 'VIEW: BROADCAST PACK (ALL)');
          break;
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': this.keys.up = false; break;
        case 'KeyS': case 'ArrowDown': this.keys.down = false; break;
        case 'KeyA': case 'ArrowLeft': this.keys.left = false; break;
        case 'KeyD': case 'ArrowRight': this.keys.right = false; break;
        case 'Space': this.keys.nitro = false; break;
        case 'ShiftLeft': case 'ShiftRight': this.keys.drift = false; break;
        case 'KeyR': this.keys.reset = false; break;
      }
    });
  }

  addCar(player) {
    if (this.cars.has(player.id)) {
      const entry = this.cars.get(player.id);
      entry.config = player;
      return entry;
    }

    const slotIndex = typeof player.slot === 'number' ? player.slot : this.cars.size;
    const carMesh = new Car(this.scene, {
      id: player.id,
      name: player.name,
      type: (player.car && player.car.type) || 'COUPE',
      color: (player.car && player.car.color) || '#00f0ff',
      secondaryColor: (player.car && player.car.secondaryColor) || '#003366',
      slot: slotIndex
    });

    const physicsState = this.physics.registerCar(player.id, slotIndex, false);
    carMesh.update(physicsState, 0.016, slotIndex + 1);

    const carEntry = {
      id: player.id,
      carMesh,
      physics: physicsState,
      config: player,
      isBot: !!player.isBot
    };

    this.cars.set(player.id, carEntry);

    // Update broadcast camera with all active connected cars
    this.cameraManager.setTargetCars(Array.from(this.cars.values()));

    return carEntry;
  }

  removeCar(playerId) {
    const car = this.cars.get(playerId);
    if (!car) return;

    this.audio.stopEngine(playerId);
    car.carMesh.destroy();
    this.physics.unregisterCar(playerId);
    this.cars.delete(playerId);

    this.cameraManager.setTargetCars(Array.from(this.cars.values()));
  }

  updatePlayerInputs(playerId, inputs) {
    this.physics.updateInputs(playerId, inputs);
  }

  setRaceAllowed(allowed) {
    this.physics.setRaceAllowed(allowed);
  }

  lockAll() {
    this.physics.lockAllCars();
  }

  animate() {
    requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.1);
    const time = this.clock.getElapsedTime();

    // 1. Step AI bots
    this.updateBotRacers(dt);

    // 2. Step Physics
    // Bounded substeps prevent high-speed cars jumping through one another on slow frames.
    const steps=Math.max(1,Math.ceil(dt*90));
    for(let i=0;i<steps;i++) this.physics.step(dt/steps);

    // 3. Compute live rank order for overhead 3D nameplates
    const sortedActiveCars = Array.from(this.cars.values()).sort((a, b) => {
      if (a.physics.eliminated && !b.physics.eliminated) return 1;
      if (!a.physics.eliminated && b.physics.eliminated) return -1;
      return (b.physics.progress || 0) - (a.physics.progress || 0);
    });

    // 4. Update 3D car meshes & dynamic engine audio
    for (const car of this.cars.values()) {
      const rankIdx = sortedActiveCars.findIndex(c => c.id === car.id);
      car.carMesh.update(car.physics, dt, rankIdx >= 0 ? rankIdx + 1 : (car.config.slot ?? 0) + 1);

      const isFocused = (this.cameraManager.selectedCarId === car.id) || (!this.cameraManager.selectedCarId && car.config.slot === 0);
      this.audio.updateEngineSound(
        car.id,
        car.physics.speed / 45,
        isFocused,
        car.physics.inputs ? car.physics.inputs.throttle : 1.0,
        car.physics.inputs ? car.physics.inputs.brake : 0
      );
    }

    // 5. Update Broadcast Director Camera with all active cars
    this.cameraManager.setTargetCars(Array.from(this.cars.values()));
    this.cameraManager.update(dt);

    // 6. Update Particles & Environment
    try {
      this.particles.update(dt);
      if (this.environment && typeof this.environment.update === 'function') {
        this.environment.update(time);
      }
    } catch (e) {
      console.warn('Particle/Env update error:', e);
    }

    // 7. Render Shared 3D Race Scene (Multi-View Tracking or Single-View Chase/Broadcast)
    try {
      this.renderRaceViews();
    } catch (e) {
      console.error('Render error:', e);
    }
  }

  renderRaceViews() {
    const W = window.innerWidth;
    const H = window.innerHeight;

    // Single unified 3D racing scene render (Zero duplicate passes, zero lag)
    this.renderer.setViewport(0, 0, W, H);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
  }

  changeTrack(trackId, options = {}) {
    if (this.track && this.track.trackId === trackId && !options.weather && !options.timeOfDay) return;

    // Remove old track & environment meshes
    if (this.track) this.track.destroy();
    if (this.environment) this.environment.destroy();

    // Create new track & environment
    this.track = new Track(this.scene, trackId);
    this.environment = new Environment(this.scene, this.track, trackId, options);

    // Update physics and camera references
    this.physics.track = this.track;
    this.cameraManager.setTrack(this.track);

    // Reposition all cars to their slots on the new track's starting grid
    this.resetAllPositions();
  }

  updateBotRacers(dt) {
    for (const car of this.cars.values()) {
      if (!car.isBot || !car.physics.raceAllowed || car.physics.finished || car.physics.eliminated) continue;

      const currentT = this.track.getProgress(car.physics.position.x, car.physics.position.z);
      const targetT = (currentT + 0.022) % 1.0;
      const targetPt = this.track.curve.getPointAt(targetT);
      const tangent = this.track.curve.getTangentAt(targetT).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();

      // Follow assigned lane route
      const lanePt = targetPt.clone().add(binormal.multiplyScalar(car.physics.laneOffset || 0));

      const toTarget = new THREE.Vector3().subVectors(lanePt, car.physics.position);
      const targetAngle = Math.atan2(toTarget.x, toTarget.z);

      let angleDiff = targetAngle - car.physics.rotation;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      const steer = Math.max(-1, Math.min(1, -angleDiff * 2.5));
      const inputs = {
        throttle: 0.94 + (Math.random() - 0.5) * 0.08,
        brake: Math.abs(steer) > 0.65 ? 0.35 : 0,
        steer: steer,
        nitro: Math.random() < 0.005,
        drift: Math.abs(steer) > 0.72,
        reset: false
      };

      this.physics.updateInputs(car.id, inputs);
    }
  }

  resetAllPositions() {
    for (const car of this.cars.values()) {
      const slot = typeof car.config.slot === 'number' ? car.config.slot : 0;
      const spawn = this.track.getSpawnPosition(slot);
      car.physics.position.copy(spawn.position);
      car.physics.rotation = spawn.rotation;
      car.physics.laneOffset = spawn.laneOffset;
      car.physics.speed = 0;
      car.physics.velocity.set(0, 0, 0);
      car.physics.lap = 1;
      car.physics.checkpoint = 0;
      car.physics.progress = 0;
      car.physics.health = 100;
      car.physics.eliminated = false;
      car.physics.finished = false;
      car.physics.raceAllowed = false;
      car.carMesh.update(car.physics, 0.016);
    }
  }
}
