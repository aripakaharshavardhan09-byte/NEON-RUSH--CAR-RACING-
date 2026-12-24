import * as THREE from 'three';

/**
 * Real-World Arcade Physics Engine
 * Handles acceleration, braking, reverse, steering, friction, drifting,
 * barrier/car/traffic collisions, health & damage, player elimination, and finish line.
 */
export class PhysicsEngine {
  constructor(track, audioEngine, particles, trafficManager) {
    this.track = track;
    this.audio = audioEngine;
    this.particles = particles;
    this.trafficManager = trafficManager;
    this.cars = new Map();

    // Callbacks
    this.onProgressUpdate = null;
    this.onPlayerEliminated = null;
    this.onFinish = null;
    this.onNotification = null;
    this.onScreenShake = null;
  }

  registerCar(carId, slotIndex = 0, isLocalPlayer = false) {
    const spawn = this.track.getSpawnPosition(slotIndex);

    const carState = {
      id: carId,
      slot: slotIndex,
      isLocal: isLocalPlayer,
      route: spawn.route,
      laneOffset: spawn.laneOffset,
      // Transforms
      position: spawn.position.clone(),
      rotation: spawn.rotation,
      velocity: new THREE.Vector3(0, 0, 0),
      speed: 0,
      steer: 0,
      throttle: 0,
      brake: 0,
      // Health & Damage
      health: 100,
      eliminated: false,
      // Status
      isDrifting: false,
      isBoosting: false,
      nitroFuel: 1.0,
      boostTimer: 0,
      resetCooldown: 0,
      // Race progress
      lap: 1,
      checkpoint: 0,
      lastPassedT: 0,
      progress: 0,
      finished: false,
      finishOrder: null,
      raceAllowed: false,
      impactCooldown: 0,
      crashTimer: 0
    };

    this.cars.set(carId, carState);
    return carState;
  }

  unregisterCar(carId) {
    this.cars.delete(carId);
  }

  updateInputs(carId, inputs) {
    const car = this.cars.get(carId);
    if (!car || car.finished || car.eliminated) return;

    if (inputs.reset) {
      if (car.resetCooldown <= 0) {
        this.resetCar(carId);
        car.resetCooldown = 3.0; // Anti-abuse cooldown
      }
      return;
    }

    if (!car.raceAllowed) {
      car.throttle = 0;
      car.brake = 0;
      car.steer = 0;
      return;
    }

    car.steer = inputs.steer || 0;
    car.throttle = inputs.throttle || 0;
    car.brake = inputs.brake || 0;
    car.isDrifting = !!inputs.drift;

    // Nitro activation
    if (inputs.nitro && car.nitroFuel > 0.06 && !car.isBoosting) {
      car.isBoosting = true;
      car.boostTimer = 1.5;
      this.audio.playNitro();
      if (this.onNotification && car.isLocal) {
        this.onNotification('NITRO', 'NITRO ENGAGED!', '⚡ Acceleration Boost Active');
      }
      if (car.isLocal && this.onScreenShake) this.onScreenShake(0.35);
    }
  }

  setRaceAllowed(allowed) {
    for (const car of this.cars.values()) {
      car.raceAllowed = allowed;
    }
  }

  lockAllCars() {
    for (const car of this.cars.values()) {
      car.raceAllowed = false;
      car.throttle = 0;
      car.brake = 1;
      car.speed = 0;
      car.velocity.set(0, 0, 0);
    }
  }

  step(deltaTime) {
    const dt = Math.min(deltaTime, 0.1);

    for (const car of this.cars.values()) {
      this.stepCar(car, dt);
    }

    // Car-to-Car collisions
    this.resolveCarCollisions();

    // Checkpoints & Finish line
    for (const car of this.cars.values()) {
      this.updateCarCheckpoints(car);
    }
  }

  stepCar(car, dt) {
    // If race has not started, freeze car on starting grid
    if (!car.raceAllowed) {
      car.speed = 0;
      car.velocity.set(0, 0, 0);
      return;
    }

    // If car is eliminated or finished, slow it smoothly and disable active drive
    if (car.eliminated) {
      car.speed = 0;
      car.velocity.set(0, 0, 0);
      car.crashTimer += dt;
      return;
    }

    if (car.finished) {
      car.speed = Math.max(0, car.speed - 25 * dt);
      car.velocity.set(0, 0, 0);
      return;
    }

    const BASE_MAX_SPEED = 64; // ~230 km/h
    const BOOST_MAX_SPEED = 88; // ~316 km/h
    const ACCEL_RATE = 32;
    const BRAKE_RATE = 50;
    const DRAG_RATE = 16;

    // Boost & Nitro regeneration
    if (car.isBoosting) {
      car.boostTimer -= dt;
      car.nitroFuel = Math.max(0, car.nitroFuel - dt * 0.35);
      if (car.boostTimer <= 0 || car.nitroFuel <= 0) {
        car.isBoosting = false;
      }
    } else {
      car.nitroFuel = Math.min(1.0, car.nitroFuel + dt * 0.08);
    }

    if (car.resetCooldown > 0) {
      car.resetCooldown -= dt;
    }

    const currentMaxSpeed = car.isBoosting ? BOOST_MAX_SPEED : BASE_MAX_SPEED;

    // Acceleration & Braking
    if (car.throttle > 0) {
      const accelFactor = car.isBoosting ? 1.55 : 1.0;
      car.speed += car.throttle * ACCEL_RATE * accelFactor * dt;
      if (car.speed > currentMaxSpeed) {
        car.speed = THREE.MathUtils.lerp(car.speed, currentMaxSpeed, dt * 2.0);
      }
    } else if (car.brake > 0) {
      if (car.speed > 1.0) {
        car.speed -= car.brake * BRAKE_RATE * dt;
      } else {
        // Reverse
        car.speed -= car.brake * (ACCEL_RATE * 0.5) * dt;
        if (car.speed < -18) car.speed = -18;
      }
    } else {
      // Natural rolling drag
      if (car.speed > 0) car.speed = Math.max(0, car.speed - DRAG_RATE * dt);
      else if (car.speed < 0) car.speed = Math.min(0, car.speed + DRAG_RATE * dt);
    }

    // Steering & Yaw: allow turning even at low or zero speed so the driver can steer away from walls/barriers
    if (car.steer !== 0) {
      const speedRatio = Math.min(1.0, Math.abs(car.speed) / BASE_MAX_SPEED);
      const turnRate = car.isDrifting ? 3.4 : (2.6 - speedRatio * 0.7);
      const steerDir = car.speed < -0.1 ? -1 : 1;
      car.rotation -= car.steer * turnRate * steerDir * dt;

      if (car.isDrifting || (Math.abs(car.steer) > 0.7 && car.speed > 35)) {
        if (car.isLocal) this.audio.playSkid();
        this.particles.emitSkidSmoke(car.position, car.rotation);
      }
    }

    // Move along heading vector
    const forward = new THREE.Vector3(Math.sin(car.rotation), 0, Math.cos(car.rotation));
    let moveDir = forward.clone();

    if (car.isDrifting && Math.abs(car.speed) > 20) {
      const right = new THREE.Vector3(forward.z, 0, -forward.x);
      moveDir.add(right.multiplyScalar(car.steer * 0.45)).normalize();
    }

    car.velocity.copy(moveDir).multiplyScalar(car.speed);
    car.position.addScaledVector(car.velocity, dt);

    if (this.guided) {
      const t=this.track.getProgress(car.position.x,car.position.z);
      const i=Math.round(t*this.track.sampleCount)%this.track.sampleCount;
      const side=this.track.sampledBinormals[i], along=this.track.sampledTangents[i];
      const lateral=side.dot(car.position)-side.dot(this.track.sampledPoints[i]);
      car.position.addScaledVector(side,car.laneOffset-lateral);
      car.rotation=Math.atan2(along.x,along.z);
    }

    // Particle emissions
    if (car.isBoosting) {
      this.particles.emitBoostFlames(car.position, car.rotation);
    } else if (car.throttle > 0.1) {
      this.particles.emitExhaust(car.position, car.rotation);
    }

    // Barrier collision resolution
    const barrier = this.track.checkBarrierCollision(car.position, 1.4);
    if (barrier.collided) {
      // 1. Firmly push car back inside the valid road surface
      car.position.addScaledVector(barrier.normal, barrier.overlap + 0.45);

      // 2. Deduct health correctly based on impact speed
      if (car.impactCooldown <= 0) {
        const impactSpeed = Math.abs(car.speed);
        const damage = Math.max(5, Math.min(15, Math.round(impactSpeed * 0.18)));
        this.applyDamage(car, damage, 'BARRIER IMPACT');
        this.audio.playCrash();
        if (this.onScreenShake && car.isLocal) this.onScreenShake(0.35);
        this.particles.emitSparks(car.position);
        car.impactCooldown = 0.5;
      }

      // 3. Glancing deflection & rotation alignment
      if (barrier.tangent) {
        const validTrackAngle = Math.atan2(barrier.tangent.x, barrier.tangent.z);

        // Normalize angle difference to [-PI, PI]
        let angleDiff = validTrackAngle - car.rotation;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

        const forward = new THREE.Vector3(Math.sin(car.rotation), 0, Math.cos(car.rotation));
        const forwardAlignment = forward.dot(barrier.tangent);

        // If car is hitting barrier at an angle or pointing backward, align rotation forward
        if (forwardAlignment < 0.6 || Math.abs(angleDiff) > 0.6) {
          car.rotation = validTrackAngle;
          if (car.speed > 0) {
            car.speed = Math.max(12.0, car.speed * 0.85);
          }
        } else {
          // Smooth rotation correction along barrier
          car.rotation += angleDiff * Math.min(1.0, dt * 12.0);
          if (car.speed > 0) {
            car.speed = Math.max(10.0, car.speed * 0.95);
          }
        }
      }
    }

    // Unstuck & Wrong-Way Recovery Watchdog:
    // Guarantees cars never get stuck against safety guard or driven backward
    if (car.raceAllowed && !car.finished && !car.eliminated) {
      const currentT = this.track.getProgress(car.position.x, car.position.z);
      const tangent = this.track.curve.getTangentAt(currentT).normalize();
      const validTrackAngle = Math.atan2(tangent.x, tangent.z);

      const forward = new THREE.Vector3(Math.sin(car.rotation), 0, Math.cos(car.rotation));
      const forwardDot = forward.dot(tangent);

      // If car is actively moving or accelerating in wrong track direction
      const isActivelyDrivingWrongWay = forwardDot < -0.2 && (car.throttle > 0.1 || car.speed > 4.0);
      if (isActivelyDrivingWrongWay) {
        car.wrongWayTimer = (car.wrongWayTimer || 0) + dt;
        if (car.wrongWayTimer > 1.2) {
          // Automatically correct rotation to valid track direction
          car.rotation = validTrackAngle;
          const cpPt = this.track.curve.getPointAt(currentT);
          const toCenter = new THREE.Vector3(cpPt.x - car.position.x, 0, cpPt.z - car.position.z);
          toCenter.y = 0;
          if (toCenter.lengthSq() > 0.1) {
            car.position.addScaledVector(toCenter.normalize(), 2.0);
          }
          car.speed = Math.max(12.0, Math.abs(car.speed));
          car.wrongWayTimer = 0;
        }
      } else {
        car.wrongWayTimer = 0;
      }

      // If car is trying to drive (throttle > 0.2) but trapped against wall (speed < 1.0)
      if (car.throttle > 0.2 && Math.abs(car.speed) < 1.0) {
        car.stuckTimer = (car.stuckTimer || 0) + dt;
        if (car.stuckTimer > 1.0) {
          // Gently nudge car toward track centerline and face forward
          const cpPt = this.track.curve.getPointAt(currentT);
          const toCenter = new THREE.Vector3(cpPt.x - car.position.x, 0, cpPt.z - car.position.z);
          toCenter.y = 0;
          if (toCenter.lengthSq() > 0.1) {
            car.position.addScaledVector(toCenter.normalize(), 2.5);
          }
          car.rotation = validTrackAngle;
          car.speed = 15.0; // Forward roll back onto racing line
          car.stuckTimer = 0;
        }
      } else {
        car.stuckTimer = 0;
      }
    }

    if (car.impactCooldown > 0) {
      car.impactCooldown -= dt;
    }

    // Audio RPM update
    const speedRatio = Math.abs(car.speed) / BASE_MAX_SPEED;
    this.audio.updateEngineSound(car.id, speedRatio, car.isLocal);
  }

  resolveCarCollisions() {
    const carList = Array.from(this.cars.values());
    const minDistance = 2.1;

    for (let i = 0; i < carList.length; i++) {
      for (let j = i + 1; j < carList.length; j++) {
        const c1 = carList[i];
        const c2 = carList[j];
        if (c1.eliminated && c2.eliminated) continue;

        const delta = new THREE.Vector3().subVectors(c1.position, c2.position);
        delta.y = 0;
        const dist = delta.length();

        if (dist < minDistance) {
          const overlap = (minDistance - dist) * 0.5;
          const normal = dist > .0001 ? delta.normalize() : new THREE.Vector3(1,0,0);

          // Resolve coincident centres as well as glancing contacts.
          const sep = overlap;
          c1.position.addScaledVector(normal, sep);
          c2.position.addScaledVector(normal, -sep);

          // Preserve momentum: glancing rub rather than dead stop
          const avgSpeed = (c1.speed + c2.speed) * 0.5;
          if (c1.throttle > 0 || Math.abs(c1.speed) > 0.5) {
            c1.speed = THREE.MathUtils.lerp(c1.speed, avgSpeed, 0.15);
          }
          if (c2.throttle > 0 || Math.abs(c2.speed) > 0.5) {
            c2.speed = THREE.MathUtils.lerp(c2.speed, avgSpeed, 0.15);
          }

          const contactPt = c1.position.clone().add(c2.position).multiplyScalar(0.5);
          this.particles.emitSparks(contactPt);

          if (c1.impactCooldown <= 0 && c2.impactCooldown <= 0) {
            this.applyDamage(c1, 6, 'VEHICLE IMPACT');
            this.applyDamage(c2, 6, 'VEHICLE IMPACT');
            this.audio.playCrash();
            if (this.onScreenShake && (c1.isLocal || c2.isLocal)) this.onScreenShake(0.4);
            c1.impactCooldown = 0.4;
            c2.impactCooldown = 0.4;
          }
        }
      }
    }
  }

  applyDamage(car, amount, reason) {
    if (car.eliminated || car.finished) return;

    car.health = Math.max(0, car.health - amount);

    if (this.onNotification) {
      if (car.health <= 0) {
        this.onNotification('ELIMINATED', 'PLAYER OUT!', `${car.id} CRITICAL DAMAGE 🔴`);
      } else {
        this.onNotification('CRASH', 'IMPACT DAMAGE', `-${amount}% (HP: ${car.health}%)`);
      }
    }

    if (car.health <= 0 && !car.eliminated) {
      car.eliminated = true;
      car.speed = 0;
      car.velocity.set(0, 0, 0);

      if (this.onPlayerEliminated) {
        this.onPlayerEliminated(car.id, reason);
      }
    }

    if (this.onProgressUpdate) {
      this.onProgressUpdate(car.id, car.lap, car.checkpoint, car.progress, car.health);
    }
  }

  updateCarCheckpoints(car) {
    if (car.finished || car.eliminated) return;

    const currentT = this.track.getProgress(car.position.x, car.position.z);
    car.progress = (car.lap - 1) + currentT;

    const nextCpIdx = (car.checkpoint + 1) % this.track.checkpoints.length;
    const nextCp = this.track.checkpoints[nextCpIdx];
    const distToCp = car.position.distanceTo(nextCp.position);

    if (distToCp < nextCp.radius) {
      const prevCp = car.checkpoint;
      car.checkpoint = nextCpIdx;

      // Crossing finish line trigger (Exactly ONE complete round):
      // Next checkpoint wrapped around to 0 AND player has completed at least 80% of checkpoints
      if (nextCpIdx === 0 && prevCp >= this.track.checkpoints.length - 4) {
        car.lap = 2; // Lap completed!
        car.finished = true;
        car.speed = 0;
        car.velocity.set(0, 0, 0);
        car.raceAllowed = false;

        if (this.onFinish) {
          this.onFinish(car.id);
        }
        if (this.onNotification) {
          this.onNotification('FINISH', `${car.id} FINISHED! 🏁`, 'Crossed the Checkered Finish Line');
        }
      }

      if (this.onProgressUpdate) {
        this.onProgressUpdate(car.id, car.lap, car.checkpoint, car.progress, car.health);
      }
    }

    car.lastPassedT = currentT;
  }

  resetCar(carId) {
    const car = this.cars.get(carId);
    if (!car || car.eliminated || car.finished) return;

    const cp = this.track.checkpoints[car.checkpoint];
    if (cp) {
      car.position.copy(cp.position);
      if(this.guided) car.position.addScaledVector(new THREE.Vector3(-cp.tangent.z,0,cp.tangent.x),car.laneOffset);
      car.position.y += 0.4;
      car.rotation = Math.atan2(cp.tangent.x, cp.tangent.z);
      car.speed = 0;
      car.velocity.set(0, 0, 0);
      if (car.isLocal && this.onNotification) {
        this.onNotification('RESET', 'CAR RESET 🔄', 'Repositioned safely at track line');
      }
    }
  }
}
