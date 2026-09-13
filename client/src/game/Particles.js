import * as THREE from 'three';

/**
 * Lightweight Particle System with Object Pooling
 * Handles exhaust smoke, nitro flames, tire skid puffs,
 * collision sparks, and celebratory finish line confetti.
 */
export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.confettiParticles = [];

    // Shared geometries and materials for max performance
    this.smokeGeo = new THREE.SphereGeometry(0.3, 6, 6);
    this.sparkGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    this.confettiGeo = new THREE.PlaneGeometry(0.4, 0.25);

    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xcccccc,
      transparent: true,
      opacity: 0.5
    });

    this.fireMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.85
    });

    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffd700
    });
  }

  emitExhaust(pos, yaw) {
    if (Math.random() > 0.3) return; // rate limit
    const p = this.createParticle(this.smokeGeo, this.smokeMat);

    // Position behind car
    const backOffset = new THREE.Vector3(-Math.sin(yaw) * 2.2, 0.4, -Math.cos(yaw) * 2.2);
    p.mesh.position.copy(pos).add(backOffset);
    p.velocity.set((Math.random() - 0.5) * 2, 1.0 + Math.random() * 1.5, (Math.random() - 0.5) * 2);
    p.scaleSpeed = 1.8;
    p.life = 0.4;
    p.maxLife = 0.4;
  }

  emitBoostFlames(pos, yaw) {
    // Twin cyan/magenta plasma plumes
    for (let i = 0; i < 2; i++) {
      const p = this.createParticle(this.smokeGeo, this.fireMat);
      const side = (i === 0 ? 0.6 : -0.6);
      const back = new THREE.Vector3(
        -Math.sin(yaw) * 2.4 + Math.cos(yaw) * side,
        0.4,
        -Math.cos(yaw) * 2.4 - Math.sin(yaw) * side
      );
      p.mesh.position.copy(pos).add(back);
      p.velocity.set(
        -Math.sin(yaw) * (15 + Math.random() * 10),
        (Math.random() - 0.3) * 3,
        -Math.cos(yaw) * (15 + Math.random() * 10)
      );
      p.scaleSpeed = -1.2;
      p.life = 0.25;
      p.maxLife = 0.25;
    }
  }

  emitSkidSmoke(pos, yaw) {
    if (Math.random() > 0.4) return;
    const p = this.createParticle(this.smokeGeo, this.smokeMat);
    p.mesh.position.copy(pos);
    p.mesh.position.y = 0.3;
    p.velocity.set((Math.random() - 0.5) * 3, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 3);
    p.scaleSpeed = 2.5;
    p.life = 0.6;
    p.maxLife = 0.6;
  }

  emitSparks(pos) {
    for (let i = 0; i < 14; i++) {
      const p = this.createParticle(this.sparkGeo, this.sparkMat);
      p.mesh.position.copy(pos);
      p.velocity.set(
        (Math.random() - 0.5) * 16,
        4.0 + Math.random() * 12,
        (Math.random() - 0.5) * 16
      );
      p.scaleSpeed = -0.5;
      p.life = 0.35;
      p.maxLife = 0.35;
    }
  }

  emitConfetti(pos) {
    const colors = [0x00f0ff, 0xff007f, 0xffd700, 0x39ff14, 0xff5500, 0xffffff];
    for (let i = 0; i < 70; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[Math.floor(Math.random() * colors.length)],
        side: THREE.DoubleSide
      });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.position.copy(pos);
      mesh.position.y += 4;
      this.scene.add(mesh);

      this.confettiParticles.push({
        mesh,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 25,
          12 + Math.random() * 20,
          (Math.random() - 0.5) * 25
        ),
        rotationSpeed: new THREE.Vector3(
          Math.random() * 10,
          Math.random() * 10,
          Math.random() * 10
        ),
        life: 3.5,
        maxLife: 3.5
      });
    }
  }

  createParticle(geo, mat) {
    if (this.particles.length >= 120) {
      const old = this.particles.shift();
      if (old && old.mesh) this.scene.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(geo, mat);
    this.scene.add(mesh);
    const p = {
      mesh,
      velocity: new THREE.Vector3(),
      scaleSpeed: 0,
      life: 1.0,
      maxLife: 1.0
    };
    this.particles.push(p);
    return p;
  }

  destroy() {
    for (const p of this.particles) {
      if (p.mesh) this.scene.remove(p.mesh);
    }
    this.particles = [];
    for (const c of this.confettiParticles) {
      if (c.mesh) this.scene.remove(c.mesh);
    }
    this.confettiParticles = [];
  }

  update(dt) {
    // Update active smoke/flame particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }

      p.mesh.position.addScaledVector(p.velocity, dt);
      const scale = Math.max(0.05, p.mesh.scale.x + p.scaleSpeed * dt);
      p.mesh.scale.set(scale, scale, scale);
    }

    // Update celebratory confetti
    for (let i = this.confettiParticles.length - 1; i >= 0; i--) {
      const c = this.confettiParticles[i];
      c.life -= dt;

      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.confettiParticles.splice(i, 1);
        continue;
      }

      // Gravity and flutter
      c.velocity.y -= 14 * dt;
      c.mesh.position.addScaledVector(c.velocity, dt);
      c.mesh.rotation.x += c.rotationSpeed.x * dt;
      c.mesh.rotation.y += c.rotationSpeed.y * dt;
    }
  }
}
