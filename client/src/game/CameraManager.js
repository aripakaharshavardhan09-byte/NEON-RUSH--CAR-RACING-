import * as THREE from 'three';

/**
 * Professional Broadcast & Multi-Player Chase Camera Manager
 * Features:
 * - Seamless tracking of EVERY active racer (P1 through P8, or specific driver ID).
 * - Smooth exponential damping (never snaps, never loses target).
 * - Firm attachment to stopped cars (displays exact world location and orientation).
 * - Ground & barrier clipping prevention (height >= 2.8m).
 * - Dynamic FOV based on car speed.
 * - Broadcast Pack Framing mode for all cars together.
 */
export class CameraManager {
  constructor(camera) {
    this.camera = camera;
    this.mode = 'CHASE'; // 'CHASE', 'BROADCAST', 'AERIAL'
    this.targetCars = []; // Array of car entries from GameEngine
    this.selectedCarId = null; // carId of the focused racer
    this.selectedRank = 1; // P1, P2, etc.
    this.track = null;

    this.baseFov = 56;
    this.targetFov = 56;
    this.shakeIntensity = 0;
    this.shakeDecay = 4.0;

    // Smoothed internal vectors
    this.currentPos = new THREE.Vector3(0, 20, -120);
    this.currentLookAt = new THREE.Vector3(0, 1.5, -90);
    this.smoothedYaw = 0;
    this.spectatorAngle = 0;
    this.reanchorCamera = false;
  }

  setTrack(track) {
    this.track = track;
    this.reanchorCamera = true;
    this.initialized = false;
    this.isChaseStoppedLocked = false;
  }

  setTargetCars(carsArray) {
    this.targetCars = carsArray;
  }

  /**
   * Select a specific racer to follow by carId
   */
  selectPlayer(carId) {
    if (!carId || carId === 'ALL') {
      this.selectedCarId = null;
      this.mode = 'BROADCAST';
    } else {
      if (this.selectedCarId !== carId) {
        this.reanchorCamera = true;
        this.isChaseStoppedLocked = false;
      }
      this.selectedCarId = carId;
      this.mode = 'CHASE';
    }
  }

  /**
   * Select racer by Player index / slot (1 = Player 1/P1, 2 = Player 2/P2, etc.)
   */
  selectPlayerByIndex(index) {
    if (!this.targetCars || this.targetCars.length === 0) return null;
    const ordered = [...this.targetCars].sort((a, b) => (a.config.slot ?? 0) - (b.config.slot ?? 0));
    const target = ordered[index - 1] || ordered[0];
    if (target) {
      this.selectPlayer(target.id);
      return target;
    }
    return null;
  }

  /**
   * Select racer by rank (1 = P1, 2 = P2, etc.)
   */
  selectRank(rankNumber) {
    this.selectedRank = rankNumber;
    const sorted = this.getSortedActiveCars();
    const target = sorted[rankNumber - 1] || sorted[0];
    if (target) {
      this.selectPlayer(target.id);
      return target;
    }
    return null;
  }

  getSortedActiveCars() {
    return this.targetCars
      .filter(c => !c.physics.eliminated)
      .sort((a, b) => b.physics.progress - a.physics.progress);
  }

  toggleMode() {
    return this.cycleFocus();
  }

  toggleViewMode() {
    return this.cycleFocus();
  }

  cycleFocus() {
    if (!this.targetCars || this.targetCars.length === 0) return 'BROADCAST PACK';
    const ordered = [...this.targetCars].sort((a, b) => (a.config.slot ?? 0) - (b.config.slot ?? 0));

    if (this.mode === 'CHASE' && this.selectedCarId) {
      const idx = ordered.findIndex(c => c.id === this.selectedCarId);
      if (idx >= 0 && idx < ordered.length - 1) {
        // Next racer in line (P2, P3, etc.)
        this.selectPlayer(ordered[idx + 1].id);
        return `CHASE P${idx + 2}: ${ordered[idx + 1].config.name}`;
      } else {
        // After last individual racer, switch to Broadcast Pack
        this.selectedCarId = null;
        this.mode = 'BROADCAST';
        return 'BROADCAST PACK (WIDE)';
      }
    } else {
      // Switch from Broadcast to first racer P1
      if (ordered.length > 0) {
        this.selectPlayer(ordered[0].id);
        return `CHASE P1: ${ordered[0].config.name}`;
      }
      return 'BROADCAST PACK';
    }
  }

  addShake(intensity = 0.35) {
    this.shakeIntensity = Math.min(0.8, this.shakeIntensity + intensity);
  }

  update(dt) {
    const activeCars = this.getSortedActiveCars();

    if (this.mode === 'BROADCAST') {
      if (activeCars.length > 0) {
        this.updateBroadcastPackCam(dt, activeCars);
      } else {
        this.updateAerialCam(dt);
      }
    } else {
      // CHASE MODE: Focus strictly on selectedCarId
      let targetCar = null;
      if (this.selectedCarId) {
        targetCar = this.targetCars.find(c => c.id === this.selectedCarId);
      }
      // If no car selected or previous disconnected, default to first active car
      if (!targetCar) {
        const ordered = [...this.targetCars].sort((a, b) => (a.config.slot ?? 0) - (b.config.slot ?? 0));
        targetCar = ordered[0] || activeCars[0];
        if (targetCar) {
          this.selectedCarId = targetCar.id;
        }
      }

      if (targetCar) {
        this.updateChaseCam(dt, targetCar);
      } else {
        this.updateAerialCam(dt);
      }
    }

    // Apply trauma-based screen shake
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * this.shakeDecay);
      const shakeOffset = new THREE.Vector3(
        (Math.random() - 0.5) * this.shakeIntensity * 1.0,
        (Math.random() - 0.5) * this.shakeIntensity * 0.8,
        (Math.random() - 0.5) * this.shakeIntensity * 1.0
      );
      this.camera.position.add(shakeOffset);
    }
  }

  /**
   * Smooth Cinematic Chase Camera following a specific driver
   */
  updateChaseCam(dt, car) {
    const yaw = car.physics.rotation || 0;

    // If eliminated, hold stationary at crash location looking at wreck
    if (car.physics.eliminated) {
      const lookAt = car.physics.position.clone();
      const camPos = new THREE.Vector3(
        car.physics.position.x - Math.sin(yaw) * 11.0,
        car.physics.position.y + 4.5,
        car.physics.position.z - Math.cos(yaw) * 11.0
      );
      if (!this.initialized || this.reanchorCamera) {
        this.currentPos.copy(camPos);
        this.currentLookAt.copy(lookAt);
        this.smoothedYaw = yaw;
        this.initialized = true;
        this.reanchorCamera = false;
      } else {
        this.currentPos.lerp(camPos, 1.0 - Math.exp(-dt * 4.0));
        this.currentLookAt.lerp(lookAt, 1.0 - Math.exp(-dt * 6.0));
      }
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    const speed = car.physics.speed || 0;
    const speedRatio = Math.min(1.0, Math.abs(speed) / 65);
    const isStopped = Math.abs(speed) < 0.35;

    // Smooth yaw rotation to filter high-frequency steering vibrations
    let yawDiff = yaw - this.smoothedYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const yawLerp = 1.0 - Math.exp(-dt * (isStopped ? 5.0 : 9.0));
    this.smoothedYaw += yawDiff * yawLerp;

    // Follow distance and height
    const chaseDist = isStopped ? 9.8 : (9.8 + speedRatio * 1.8);
    const chaseHeight = isStopped ? 3.6 : (3.6 + speedRatio * 0.6);

    // Ideal camera position behind the car along smoothed yaw
    const forwardX = Math.sin(this.smoothedYaw);
    const forwardZ = Math.cos(this.smoothedYaw);

    const idealPos = new THREE.Vector3(
      car.physics.position.x - forwardX * chaseDist,
      Math.max(2.8, car.physics.position.y + chaseHeight),
      car.physics.position.z - forwardZ * chaseDist
    );

    // Look ahead through the windshield to frame turns and rivals ahead
    const lookAheadDist = isStopped ? 1.5 : (6.5 + speedRatio * 3.5);
    const idealLookAt = new THREE.Vector3(
      car.physics.position.x + forwardX * lookAheadDist,
      car.physics.position.y + 1.4,
      car.physics.position.z + forwardZ * lookAheadDist
    );

    if (!this.initialized || this.reanchorCamera) {
      this.currentPos.copy(idealPos);
      this.currentLookAt.copy(idealLookAt);
      this.smoothedYaw = yaw;
      this.initialized = true;
      this.reanchorCamera = false;
      this.isChaseStoppedLocked = false;
    } else if (isStopped) {
      // If car has come to a stop, hold camera firmly at the exact stopped location
      if (!this.isChaseStoppedLocked) {
        this.chaseStoppedOffset = new THREE.Vector3().subVectors(this.currentPos, car.physics.position);
        this.chaseStoppedLookAtOffset = new THREE.Vector3().subVectors(this.currentLookAt, car.physics.position);
        this.isChaseStoppedLocked = true;
      }
      this.currentPos.copy(car.physics.position).add(this.chaseStoppedOffset);
      this.currentLookAt.copy(car.physics.position).add(this.chaseStoppedLookAtOffset);
      this.camera.position.copy(this.currentPos);
      this.camera.lookAt(this.currentLookAt);
      return;
    } else {
      this.isChaseStoppedLocked = false;
      const posDamping = 1.0 - Math.exp(-dt * 10.0);
      const lookDamping = 1.0 - Math.exp(-dt * 12.0);
      this.currentPos.lerp(idealPos, posDamping);
      this.currentLookAt.lerp(idealLookAt, lookDamping);
    }

    // Safety ground-clip clamp
    if (this.currentPos.y < 2.2) {
      this.currentPos.y = 2.2;
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLookAt);

    // Dynamic FOV (speed zoom effect)
    this.targetFov = this.baseFov + speedRatio * 10.0;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, dt * 5.0);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Broadcast Pack Camera: Frames all racers together
   */
  updateBroadcastPackCam(dt, activeCars) {
    const centroid = new THREE.Vector3(0, 0, 0);
    let avgRotation = 0;
    let maxSpread = 0;

    for (const car of activeCars) {
      centroid.add(car.physics.position);
      avgRotation += car.physics.rotation;
    }
    centroid.divideScalar(activeCars.length);
    avgRotation /= activeCars.length;

    for (const car of activeCars) {
      const dist = car.physics.position.distanceTo(centroid);
      if (dist > maxSpread) maxSpread = dist;
    }

    const spreadClamped = Math.min(maxSpread, 45);
    const cameraHeight = 7.5 + spreadClamped * 0.45;
    const cameraDistance = 16.0 + spreadClamped * 0.7;

    const forward = new THREE.Vector3(Math.sin(avgRotation), 0, Math.cos(avgRotation));
    const idealPos = centroid.clone().sub(forward.multiplyScalar(cameraDistance));
    idealPos.y = Math.max(4.0, cameraHeight);

    const posLerp = 1.0 - Math.exp(-dt * 8.0);
    this.currentPos.lerp(idealPos, posLerp);
    this.camera.position.copy(this.currentPos);

    const lookAhead = centroid.clone().add(new THREE.Vector3(
      Math.sin(avgRotation) * 6.0,
      1.5,
      Math.cos(avgRotation) * 6.0
    ));

    const lookLerp = 1.0 - Math.exp(-dt * 10.0);
    this.currentLookAt.lerp(lookAhead, lookLerp);
    this.camera.lookAt(this.currentLookAt);

    this.targetFov = this.baseFov + Math.min(18, maxSpread * 0.35);
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, dt * 5.0);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Cinematic Starting Grid aerial camera
   */
  updateAerialCam(dt) {
    this.spectatorAngle += dt * 0.15;
    const gridCenter = new THREE.Vector3(0, 2, -155);

    const camX = Math.sin(this.spectatorAngle * 0.6) * 22;
    const camY = 12 + Math.cos(this.spectatorAngle * 0.4) * 3;
    const camZ = -205 + Math.cos(this.spectatorAngle * 0.5) * 15;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(gridCenter.x, gridCenter.y + 1, gridCenter.z + 15);
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
  }
}
