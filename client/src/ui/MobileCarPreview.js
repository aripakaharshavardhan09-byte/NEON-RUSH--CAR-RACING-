import * as THREE from 'three';
import { Car } from '../game/Car.js';
import { Track } from '../game/Track.js';
import { CAR_CATALOG } from '../game/carCatalog.js';

/**
 * Mobile 3D Live Racing Background & Preview Stage
 * Optimized specifically for Android Chrome and mobile browsers:
 * - Client-side dead-reckoning & prediction: local car never freezes during packet delays
 * - Independent rendering loop using requestAnimationFrame (60 FPS)
 * - Zero GC allocations per frame using pre-allocated vectors
 * - Lightweight mobile performance mode: capped pixel ratio, distance-based competitor culling
 * - Seamless track adaptation for all 3 circuits (Grand Prix, Coastal, Alpha Racing)
 */
export class MobileCarPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'IDLE'; // 'IDLE', 'JOINING', 'WAITING', 'COUNTDOWN', 'LAUNCH', 'RACING'
    this.countdownStep = 3;
    this.clock = new THREE.Clock();

    this.carMesh = null;
    this.currentCarIndex = 0;
    this.currentSteer = 0;
    this.currentThrottle = 0;
    this.currentSpeed = 0;
    this.currentNitro = false;
    this.currentBrake = 0;
    this.currentHealth = 100;
    this.isEliminated = false;

    // Track & Multiplayer Rivals
    this.track = null;
    this.trackId = 'GRAND_PRIX';
    this.otherCarMeshes = new Map(); // carId -> Car

    // Local predicted position & authoritative server targets
    this.localPos = new THREE.Vector3(0, 0.35, -145);
    this.localRot = 0;
    this.targetPos = new THREE.Vector3(0, 0.35, -145);
    this.targetRot = 0;
    this.serverSpeed = 0;
    this.lastPacketTime = performance.now();
    this.targetRank = 1;

    // Camera vectors (Pre-allocated to prevent GC spikes)
    this.camLookAt = new THREE.Vector3(0, 1.2, -135);
    this.cameraBasePos = new THREE.Vector3(3.2, 2.2, 5.2);
    this.camInitialized = false;

    // Reusable math scratchpads (Zero allocations per frame)
    this._vForward = new THREE.Vector3();
    this._idealCamPos = new THREE.Vector3();
    this._idealLookAt = new THREE.Vector3();
    this._tempVec = new THREE.Vector3();

    this.initScene();
    this.initRoad();
    this.setCar(0);

    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  resize() {
    if (!this.canvas || !this.renderer || !this.camera) return;
    const isRacing = this.state === 'RACING';
    const w = isRacing ? window.innerWidth : (this.canvas.clientWidth || window.innerWidth);
    const h = isRacing ? window.innerHeight : (this.canvas.clientHeight || 260);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setLiveSteer(steer) {
    this.currentSteer = steer || 0;
  }

  setLiveThrottle(throttle) {
    this.currentThrottle = throttle || 0;
  }

  setLiveSpeed(speed) {
    this.currentSpeed = Math.abs(speed || 0);
  }

  setLiveNitro(nitro) {
    this.currentNitro = !!nitro;
  }

  setLiveBrake(brake) {
    this.currentBrake = brake || 0;
  }

  setLiveHealth(hp) {
    this.currentHealth = hp;
  }

  setLiveEliminated(elim) {
    this.isEliminated = !!elim;
  }

  setTrackId(trackId) {
    if (trackId && trackId !== this.trackId) {
      this.trackId = trackId;
      if (this.track) {
        this.track.destroy();
        this.track = new Track(this.scene, this.trackId);
        this.camInitialized = false;
      }
    }
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060b14);

    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || 260;

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 1000);
    this.camera.position.copy(this.cameraBasePos);
    this.camera.lookAt(0, 0.6, 0);

    // Mobile Performance Mode: Cap pixel ratio to 1.5 to prevent GPU overheating
    const mobilePixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false, // Performance win on mobile; crisp resolution without multisample load
      alpha: true,
      powerPreference: 'high-performance',
      precision: 'mediump'
    });
    this.renderer.setSize(width, height, false);
    this.renderer.setPixelRatio(mobilePixelRatio);

    // Studio / Stage Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    this.scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(10, 25, 15);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x00f0ff, 1.2);
    fillLight.position.set(-15, 12, -10);
    this.scene.add(fillLight);

    // Reusable Zero-Allocation Particle Pool for Mobile WebGL
    this.particleGeo = new THREE.SphereGeometry(0.12, 4, 4);
    this.smokeMat = new THREE.MeshBasicMaterial({ color: 0x8899aa, transparent: true, opacity: 0.45 });
    this.fireMat1 = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.85 });
    this.fireMat2 = new THREE.MeshBasicMaterial({ color: 0xff007f, transparent: true, opacity: 0.85 });
    this.particlePool = [];
    for (let i = 0; i < 24; i++) {
      const pMesh = new THREE.Mesh(this.particleGeo, this.smokeMat);
      pMesh.visible = false;
      this.scene.add(pMesh);
      this.particlePool.push({
        mesh: pMesh,
        velocity: new THREE.Vector3(),
        life: 0,
        maxLife: 0.35,
        active: false
      });
    }

    window.addEventListener('resize', () => this.resize());
  }

  initRoad() {
    const roadCanvas = document.createElement('canvas');
    roadCanvas.width = 128;
    roadCanvas.height = 256;
    const ctx = roadCanvas.getContext('2d');

    // Asphalt texture for preview stage
    ctx.fillStyle = '#1c2128';
    ctx.fillRect(0, 0, 128, 256);

    ctx.fillStyle = '#262d38';
    for (let i = 0; i < 200; i++) {
      ctx.fillRect(Math.random() * 128, Math.random() * 256, 2, 2);
    }

    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, 0, 6, 256);
    ctx.fillRect(122, 0, 6, 256);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, 0, 2, 256);
    ctx.fillRect(116, 0, 2, 256);

    ctx.fillStyle = '#ffffff';
    for (let y = 16; y < 256; y += 64) {
      ctx.fillRect(62, y, 4, 32);
    }

    this.roadTexture = new THREE.CanvasTexture(roadCanvas);
    this.roadTexture.wrapS = THREE.RepeatWrapping;
    this.roadTexture.wrapT = THREE.RepeatWrapping;
    this.roadTexture.repeat.set(1, 4);

    const roadGeo = new THREE.PlaneGeometry(12, 60);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTexture,
      roughness: 0.65,
      metalness: 0.1
    });

    this.road = new THREE.Mesh(roadGeo, roadMat);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.y = 0;
    this.scene.add(this.road);
  }

  setupLiveTrack(trackId) {
    if (this.track) {
      this.track.destroy();
      this.track = null;
    }
    this.trackId = trackId || this.trackId || 'GRAND_PRIX';
    this.track = new Track(this.scene, this.trackId);

    if (this.road) {
      this.road.visible = false;
    }

    this.camera.far = 1200;
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.camInitialized = false;

    if (!this.outdoorSun) {
      this.outdoorSun = new THREE.DirectionalLight(0xffffff, 2.0);
      this.outdoorSun.position.set(40, 100, 30);
      this.scene.add(this.outdoorSun);
    }
  }

  setCar(carIndex) {
    this.currentCarIndex = carIndex;
    const carDef = CAR_CATALOG[carIndex % CAR_CATALOG.length];

    if (this.carMesh) {
      this.carMesh.destroy();
    }

    this.carMesh = new Car(this.scene, {
      id: 'player_phone_car',
      name: carDef.name,
      type: carDef.type,
      color: document.querySelector('#paint')?.value || carDef.color,
      secondaryColor: document.querySelector('#accent')?.value || carDef.secondaryColor,
      slot: 0
    });

    if (this.carMesh.nameplate) {
      this.carMesh.nameplate.visible = false;
    }

    this.carPhysicsState = {
      position: new THREE.Vector3(0, 0, 0),
      rotation: Math.PI,
      steer: 0,
      throttle: 1,
      brake: 0,
      speed: 15,
      isBoosting: false
    };

    this.carMesh.update(this.carPhysicsState, 0.016);
  }

  setState(newState, step = 3) {
    this.state = newState;
    this.countdownStep = step;

    if (newState === 'JOINING') {
      this.joinStartTime = this.clock.getElapsedTime();
    } else if (newState === 'LAUNCH') {
      this.launchStartTime = this.clock.getElapsedTime();
    } else if (newState === 'RACING') {
      if (!this.track) {
        this.setupLiveTrack(this.trackId);
      }
      this.resize();
    }
  }

  updateLiveTelemetry(meData, allPlayers = []) {
    if (!meData) return;

    this.lastPacketTime = performance.now();

    if (typeof meData.x === 'number') {
      this.targetPos.set(meData.x, meData.y || 0.35, meData.z);
      // Snap immediately if difference is huge (spawn / reset)
      if (this.localPos.distanceTo(this.targetPos) > 15) {
        this.localPos.copy(this.targetPos);
      }
    }
    if (typeof meData.rot === 'number') {
      this.targetRot = meData.rot;
    }
    if (typeof meData.speed === 'number') {
      this.serverSpeed = meData.speed;
      this.currentSpeed = meData.speed;
    }
    if (typeof meData.health === 'number') {
      this.currentHealth = meData.health;
    }
    if (typeof meData.position === 'number') {
      this.targetRank = meData.position;
    }
    if (typeof meData.eliminated === 'boolean') {
      this.isEliminated = meData.eliminated;
    }

    if (this.state !== 'RACING') {
      this.setState('RACING');
    }

    // Update nearby rival cars on the track with distance-based culling
    if (Array.isArray(allPlayers)) {
      const activeIds = new Set();
      const myPos = this.localPos;

      allPlayers.forEach(p => {
        if (!p || p.id === meData.id || typeof p.x !== 'number') return;
        activeIds.add(p.id);

        // Distance check: If car is > 75m away, hide to save GPU draw calls
        const distSq = (p.x - myPos.x) ** 2 + (p.z - myPos.z) ** 2;
        const isNearby = distSq < 5625; // 75m squared

        let entry = this.otherCarMeshes.get(p.id);
        if (!entry) {
          if (!isNearby) return; // Don't even allocate if far away
          const carObj = new Car(this.scene, {
            id: p.id,
            name: p.name,
            type: p.car ? p.car.type : 'COUPE',
            color: p.car ? p.car.color : '#ff0055',
            secondaryColor: p.car ? p.car.secondaryColor : '#111',
            slot: p.slot || 0
          });
          if (carObj.nameplate) carObj.nameplate.visible = false;
          carObj.group.position.set(p.x, p.y || 0.35, p.z);
          carObj.group.rotation.y = p.rot || 0;
          entry = {
            car: carObj,
            targetPos: new THREE.Vector3(p.x, p.y || 0.35, p.z),
            targetRot: p.rot || 0,
            speed: p.speed || 0,
            rank: p.position || 2,
            eliminated: !!p.eliminated
          };
          this.otherCarMeshes.set(p.id, entry);
        } else {
          entry.targetPos.set(p.x, p.y || 0.35, p.z);
          entry.targetRot = p.rot || 0;
          entry.speed = p.speed || 0;
          entry.rank = p.position || 2;
          entry.eliminated = !!p.eliminated;
          entry.car.group.visible = isNearby;
        }
      });

      // Cleanup left players
      for (const [id, entry] of this.otherCarMeshes.entries()) {
        if (!activeIds.has(id)) {
          entry.car.destroy();
          this.otherCarMeshes.delete(id);
        }
      }
    }
  }

  resetToPaddock() {
    for (const entry of this.otherCarMeshes.values()) {
      entry.car.destroy();
    }
    this.otherCarMeshes.clear();
    if (this.particlePool) {
      for (const p of this.particlePool) {
        p.active = false;
        p.mesh.visible = false;
      }
    }
    if (this.track) {
      this.track.destroy();
      this.track = null;
    }
    if (this.road) {
      this.road.visible = true;
    }
    this.camInitialized = false;
    this.currentSpeed = 0;
    this.currentSteer = 0;
    this.localPos.set(0, 0.35, -145);
    this.localRot = 0;
    this.targetPos.set(0, 0.35, -145);
    this.targetRot = 0;
    this.setState('WAITING');
    this.resize();
  }

  emitExhaust(pos, count = 1, isFire = false) {
    if (!this.particlePool) return;
    let spawned = 0;
    for (let i = 0; i < this.particlePool.length && spawned < count; i++) {
      const p = this.particlePool[i];
      if (!p.active) {
        p.active = true;
        p.life = 0.3;
        p.maxLife = 0.3;
        p.mesh.material = isFire ? (Math.random() > 0.5 ? this.fireMat1 : this.fireMat2) : this.smokeMat;
        const side = (spawned % 2 === 0 ? 0.55 : -0.55);
        p.mesh.position.set(pos.x + side, pos.y + 0.35, pos.z + 2.1);
        p.mesh.scale.set(1, 1, 1);
        p.mesh.visible = true;
        p.velocity.set(
          (Math.random() - 0.5) * 0.35,
          Math.random() * 0.6 + 0.25,
          Math.random() * 2.5 + 3.5
        );
        spawned++;
      }
    }
  }

  animate() {
    requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.getElapsedTime();

    if (!this.carMesh) return;

    let roadScrollSpeed = 3.5;
    let cameraShake = 0;

    if (this.state === 'IDLE') {
      const idleVibe = Math.sin(time * 30) * 0.008;
      const breath = Math.sin(time * 3) * 0.015;
      this.carMesh.group.position.y = breath + idleVibe;
      this.carMesh.group.position.z = 0;
      this.carMesh.group.rotation.x = Math.sin(time * 2.5) * 0.01;
      this.carMesh.group.rotation.y = Math.PI + Math.sin(time * 0.8) * 0.04;

      roadScrollSpeed = 2.5;
      this.carPhysicsState.speed = 10;
      this.carPhysicsState.steer = Math.sin(time * 0.7) * 0.15;

      this.camera.position.x = this.cameraBasePos.x + Math.sin(time * 0.6) * 0.3;
      this.camera.position.y = this.cameraBasePos.y + Math.cos(time * 0.8) * 0.15;
      this.camera.position.z = this.cameraBasePos.z;
      this.camera.lookAt(0, 0.5, 0);

      if (Math.random() < 0.15) {
        this.emitExhaust(this.carMesh.group.position, 1, false);
      }
    } else if (this.state === 'JOINING') {
      const elapsed = time - (this.joinStartTime || time);
      const accel = Math.min(1.0, elapsed / 1.2);

      roadScrollSpeed = 12.0 * accel;
      this.carPhysicsState.speed = 45 * accel;
      this.carMesh.group.position.y = Math.sin(time * 35) * 0.012;
      this.carMesh.group.position.z = -accel * 4.0;
      this.carMesh.group.rotation.x = -0.04;

      this.camera.position.z = this.cameraBasePos.z - accel * 3.0;
      this.camera.lookAt(0, 0.5, -accel * 3.5);

      this.emitExhaust(this.carMesh.group.position, 2, false);
    } else if (this.state === 'WAITING') {
      const breath = Math.sin(time * 2.5) * 0.012;
      this.carMesh.group.position.set(0, breath, 0);
      this.carMesh.group.rotation.y = Math.PI + Math.sin(time * 0.5) * 0.12;

      roadScrollSpeed = 0.8;
      this.carPhysicsState.speed = 4;
      this.carPhysicsState.steer = Math.sin(time * 0.8) * 0.4;

      this.camera.position.copy(this.cameraBasePos);
      this.camera.lookAt(0, 0.5, 0);

      if (Math.random() < 0.08) {
        this.emitExhaust(this.carMesh.group.position, 1, false);
      }
    } else if (this.state === 'COUNTDOWN') {
      roadScrollSpeed = 0.5;
      this.carPhysicsState.speed = 0;

      if (this.countdownStep === 3) {
        const vibe = Math.sin(time * 45) * 0.015;
        this.carMesh.group.position.set(0, vibe, 0);
        this.carMesh.group.rotation.x = -0.02;
        cameraShake = 0.02;
      } else if (this.countdownStep === 2) {
        const vibe = Math.sin(time * 55) * 0.022;
        this.carMesh.group.position.set(0, vibe - 0.03, 0);
        this.carMesh.group.rotation.x = -0.05;
        cameraShake = 0.035;
      } else if (this.countdownStep === 1) {
        const vibe = Math.sin(time * 65) * 0.03;
        this.carMesh.group.position.set(0, vibe - 0.05, 0);
        this.carMesh.group.rotation.x = -0.08;
        cameraShake = 0.05;
      }
      if (Math.random() < 0.3) this.emitExhaust(this.carMesh.group.position, 2, false);
    } else if (this.state === 'LAUNCH') {
      const elapsed = time - (this.launchStartTime || time);
      const speed = Math.min(1.0, elapsed / 0.8);

      roadScrollSpeed = 35.0;
      this.carPhysicsState.speed = 120;
      this.carPhysicsState.isBoosting = true;
      this.carMesh.group.position.z = -speed * 20.0;
      this.carMesh.group.rotation.x = -0.09;
      cameraShake = 0.08 * (1.0 - speed);

      this.camera.position.z = this.cameraBasePos.z - speed * 8.0;
      this.camera.lookAt(0, 0.5, this.carMesh.group.position.z - 4);

      this.emitExhaust(this.carMesh.group.position, 2, true);
    } else if (this.state === 'RACING') {
      if (!this.track) {
        this.setupLiveTrack(this.trackId);
      }

      // CLIENT-SIDE DEAD RECKONING & PREDICTION:
      // Local car moves continuously based on local input & speed, so late packets NEVER freeze the car!
      const isStopped = Math.abs(this.currentSpeed) < 0.35;
      if (!isStopped && !this.isEliminated) {
        // Forward vector based on current rotation
        const forwardX = Math.sin(this.localRot);
        const forwardZ = Math.cos(this.localRot);
        // Advance position along heading
        this.localPos.x += forwardX * this.currentSpeed * dt;
        this.localPos.z += forwardZ * this.currentSpeed * dt;
      }

      // Smoothly blend local position with authoritative server position
      const posBlend = 1.0 - Math.exp(-dt * 12.0);
      this.localPos.lerp(this.targetPos, posBlend);
      this.carMesh.group.position.copy(this.localPos);

      // Smooth rotation interpolation
      let diff = this.targetRot - this.localRot;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const rotBlend = 1.0 - Math.exp(-dt * 16.0);
      this.localRot += diff * rotBlend;
      this.carMesh.group.rotation.y = this.localRot;

      // Update and interpolate nearby visible rival cars
      for (const entry of this.otherCarMeshes.values()) {
        if (!entry.car.group.visible) continue;
        const rPosDamp = 1.0 - Math.exp(-dt * 14.0);
        entry.car.group.position.lerp(entry.targetPos, rPosDamp);
        let rDiff = entry.targetRot - entry.car.group.rotation.y;
        while (rDiff > Math.PI) rDiff -= Math.PI * 2;
        while (rDiff < -Math.PI) rDiff += Math.PI * 2;
        entry.car.group.rotation.y += rDiff * rotBlend;

        entry.car.update({
          position: entry.car.group.position,
          rotation: entry.car.group.rotation.y,
          speed: entry.speed,
          steer: 0,
          throttle: 1,
          brake: 0,
          eliminated: entry.eliminated
        }, dt, entry.rank);
      }

      // Body roll & squat on steering / acceleration
      const roll = -this.currentSteer * 0.06 * Math.min(1.0, this.currentSpeed / 40);
      const pitch = this.currentNitro ? -0.04 : (this.currentBrake > 0 ? 0.03 : 0);
      this.carMesh.group.rotation.z = roll;
      this.carMesh.group.rotation.x = pitch;

      this.carPhysicsState.position.copy(this.carMesh.group.position);
      this.carPhysicsState.rotation = this.carMesh.group.rotation.y;
      this.carPhysicsState.speed = this.currentSpeed;
      this.carPhysicsState.steer = this.currentSteer;
      this.carPhysicsState.brake = this.currentBrake;
      this.carPhysicsState.isBoosting = this.currentNitro;
      this.carPhysicsState.eliminated = this.isEliminated;

      // Chase Camera right behind the player's car (Zero allocations per frame)
      const yaw = this.carMesh.group.rotation.y;
      const speedRatio = Math.min(1.0, Math.abs(this.currentSpeed) / 60);

      const chaseDist = isStopped ? 8.0 : (8.2 + speedRatio * 1.4);
      const chaseHeight = isStopped ? 3.0 : (3.1 + speedRatio * 0.5);
      const forwardX = Math.sin(yaw);
      const forwardZ = Math.cos(yaw);

      this._idealCamPos.set(
        this.carMesh.group.position.x - forwardX * chaseDist,
        Math.max(1.8, this.carMesh.group.position.y + chaseHeight),
        this.carMesh.group.position.z - forwardZ * chaseDist
      );

      const lookDist = isStopped ? 2.5 : (6.0 + speedRatio * 3.0);
      this._idealLookAt.set(
        this.carMesh.group.position.x + forwardX * lookDist,
        this.carMesh.group.position.y + 1.2,
        this.carMesh.group.position.z + forwardZ * lookDist
      );

      if (!this.camInitialized) {
        this.camera.position.copy(this._idealCamPos);
        this.camLookAt.copy(this._idealLookAt);
        this.camInitialized = true;
      } else {
        const camPosDamping = 1.0 - Math.exp(-dt * (isStopped ? 6.0 : 12.0));
        const camLookDamping = 1.0 - Math.exp(-dt * (isStopped ? 8.0 : 15.0));
        this.camera.position.lerp(this._idealCamPos, camPosDamping);
        this.camLookAt.lerp(this._idealLookAt, camLookDamping);
      }
      this.camera.lookAt(this.camLookAt);

      if (this.currentNitro) {
        cameraShake = 0.02;
        this.emitExhaust(this.carMesh.group.position, 2, true);
      } else if (!isStopped && Math.random() < 0.18) {
        this.emitExhaust(this.carMesh.group.position, 1, false);
      }
    }

    // Scroll stage road texture if in showroom
    if (this.roadTexture && this.road && this.road.visible) {
      this.roadTexture.offset.y -= roadScrollSpeed * dt * 0.15;
    }

    // Apply Camera Shake
    if (cameraShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * cameraShake;
      this.camera.position.y += (Math.random() - 0.5) * cameraShake;
    }

    // Update player's car mesh components
    this.carMesh.update(this.carPhysicsState, dt, this.targetRank);

    // Update pooled exhaust particles (zero allocations per frame)
    if (this.particlePool) {
      for (let i = 0; i < this.particlePool.length; i++) {
        const p = this.particlePool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.mesh.position.addScaledVector(p.velocity, dt);
        const scale = Math.max(0.1, p.life / p.maxLife);
        p.mesh.scale.set(scale, scale, scale);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
