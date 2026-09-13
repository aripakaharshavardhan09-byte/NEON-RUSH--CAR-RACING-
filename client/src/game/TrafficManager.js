import * as THREE from 'three';

/**
 * Predictable Civilian Highway Traffic Manager
 * Spawns ambient vehicles strictly in outer commuter lanes,
 * leaving core racing lanes open for clear overtaking.
 * Avoids unfair collision bottlenecks.
 */
export class TrafficManager {
  constructor(scene, track) {
    this.scene = scene;
    this.track = track;
    this.trafficVehicles = [];

    this.spawnTraffic();
  }

  spawnTraffic() {
    // 8 ambient civilian cars placed in outer lanes with generous spacing
    const trafficCount = 8;
    const bodyColors = [0x1e293b, 0x475569, 0x94a3b8, 0x0369a1, 0xb91c1c, 0xd97706, 0xf8fafc];

    for (let i = 0; i < trafficCount; i++) {
      const isCab = i === 1;
      const isVan = i === 4;
      const color = isCab ? 0xfacc15 : bodyColors[i % bodyColors.length];

      // Outer lanes only: leaving central lanes (Route B & C) free for racing lines
      const laneOffset = (i % 2 === 0 ? -6.8 : 6.8);
      const speed = 8.5 + (i % 3) * 1.5; // ~35 - 45 km/h
      const startT = (i / trafficCount) + 0.08; // Safe distance ahead of start/finish line

      const group = this.createTrafficMesh(color, isVan, isCab);
      this.scene.add(group);

      this.trafficVehicles.push({
        group,
        t: startT % 1.0,
        speed,
        laneOffset,
        isVan,
        radius: isVan ? 2.2 : 1.7
      });
    }
  }

  createTrafficMesh(color, isVan, isCab) {
    const group = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: color,
      metalness: 0.75,
      roughness: 0.28
    });

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.9,
      roughness: 0.1
    });

    const wheelMat = new THREE.MeshStandardMaterial({
      color: 0x14181f,
      roughness: 0.85
    });

    if (isVan) {
      // Commercial Van
      const bodyGeo = new THREE.BoxGeometry(2.2, 1.8, 4.8);
      const body = new THREE.Mesh(bodyGeo, bodyMat);
      body.position.y = 1.1;
      body.castShadow = true;
      group.add(body);

      const winGeo = new THREE.BoxGeometry(2.0, 0.7, 0.3);
      const win = new THREE.Mesh(winGeo, glassMat);
      win.position.set(0, 1.35, 2.25);
      group.add(win);
    } else {
      // City Sedan / Taxi
      const lowerGeo = new THREE.BoxGeometry(2.05, 0.55, 4.4);
      const lower = new THREE.Mesh(lowerGeo, bodyMat);
      lower.position.y = 0.5;
      lower.castShadow = true;
      group.add(lower);

      const cabinGeo = new THREE.BoxGeometry(1.65, 0.62, 2.3);
      const cabin = new THREE.Mesh(cabinGeo, glassMat);
      cabin.position.set(0, 1.05, -0.2);
      cabin.castShadow = true;
      group.add(cabin);

      if (isCab) {
        const signGeo = new THREE.BoxGeometry(0.7, 0.22, 0.35);
        const signMat = new THREE.MeshBasicMaterial({ color: 0xfff000 });
        const sign = new THREE.Mesh(signGeo, signMat);
        sign.position.set(0, 1.48, -0.2);
        group.add(sign);
      }
    }

    // 4 Wheels
    [-0.95, 0.95].forEach(x => {
      [-1.35, 1.35].forEach(z => {
        const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.32, 12);
        wheelGeo.rotateZ(Math.PI / 2);
        const wheel = new THREE.Mesh(wheelGeo, wheelMat);
        wheel.position.set(x, 0.38, z);
        wheel.castShadow = true;
        group.add(wheel);
      });
    });

    // Projector Headlights
    [-0.7, 0.7].forEach(x => {
      const hlGeo = new THREE.BoxGeometry(0.32, 0.16, 0.08);
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff7e6 });
      const hl = new THREE.Mesh(hlGeo, hlMat);
      hl.position.set(x, 0.58, 2.22);
      group.add(hl);
    });

    // Taillights
    [-0.7, 0.7].forEach(x => {
      const tlGeo = new THREE.BoxGeometry(0.36, 0.14, 0.08);
      const tlMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c });
      const tl = new THREE.Mesh(tlGeo, tlMat);
      tl.position.set(x, 0.58, -2.22);
      group.add(tl);
    });

    return group;
  }

  update(dt) {
    const trackLen = this.track.trackLength || 1000;

    for (const v of this.trafficVehicles) {
      v.t = (v.t + (v.speed * dt) / trackLen) % 1.0;

      const pt = this.track.curve.getPointAt(v.t);
      const tangent = this.track.curve.getTangentAt(v.t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();

      const pos = pt.clone().add(binormal.multiplyScalar(v.laneOffset));
      v.group.position.set(pos.x, pos.y + 0.1, pos.z);
      v.group.rotation.y = Math.atan2(tangent.x, tangent.z);
    }
  }

  checkCollision(carPos, carRadius = 1.5) {
    for (const v of this.trafficVehicles) {
      const dist = carPos.distanceTo(v.group.position);
      const minDist = carRadius + v.radius;
      if (dist < minDist) {
        const delta = new THREE.Vector3().subVectors(carPos, v.group.position);
        delta.y = 0;
        const normal = delta.normalize();
        const overlap = minDist - dist;
        return {
          collided: true,
          normal,
          overlap,
          trafficPos: v.group.position
        };
      }
    }
    return { collided: false };
  }
}
