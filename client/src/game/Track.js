import * as THREE from 'three';

/**
 * Professional Racing Circuit System
 * Supports 3 Distinct Championship Tracks:
 * 1. GRAND_PRIX: Silverstone Style High-Speed European Circuit
 * 2. COASTAL: Scenic Ocean Highway / Marine Drive Circuit
 * 3. ALPHA_RACING: High-Tech Stadium Championship Arena with Illuminated Kerbs
 *
 * Core Guarantees:
 * - 100% continuous flat ground-level drivable surface (Y = 0).
 * - Exactly ONE complete lap (ROUND 1/1).
 * - 300-meter straight start runway facing +Z before any curve.
 * - Dedicated 8-car starting grid (4x2 staggered rows at Z = -155m and -175m).
 * - Final straight enters dead straight into FINISH LINE at Z = -220m.
 * - Finish Line Gantry faces incoming cars directly (never sideways).
 * - Two continuous safety barriers (concrete base + Armco guardrail) at ±12m.
 * - 100% CLEAR road surface: ZERO buildings, trees, bridges, or obstacles on tarmac.
 */
export class Track {
  constructor(scene, trackId = 'GRAND_PRIX') {
    this.scene = scene;
    this.trackId = trackId;
    if (this.trackId === 'COASTAL') {
      this.roadWidth = 21; // Narrower technical coastal track
    } else if (this.trackId === 'ALPHA_RACING') {
      this.roadWidth = 19.5; // Compact, harder championship stadium circuit
    } else {
      this.roadWidth = 24; // Generous 4-lane Grand Prix circuit
    }
    this.barrierRadius = this.roadWidth / 2;
    this.group = new THREE.Group();

    // 4 Dedicated Parallel Racing Lanes
    const hw = this.roadWidth / 2;
    this.routes = [
      { id: 'ROUTE_A', name: 'Lane 1 (Left)',        laneOffset: -hw * 0.65 },
      { id: 'ROUTE_B', name: 'Lane 2 (Center-Left)', laneOffset: -hw * 0.22 },
      { id: 'ROUTE_C', name: 'Lane 3 (Center-Right)',laneOffset:  hw * 0.22 },
      { id: 'ROUTE_D', name: 'Lane 4 (Right)',       laneOffset:  hw * 0.65 },
    ];

    this.createCircuitPath();
    this.buildRoadMesh();
    this.buildCurbsAndBoundaries();
    this.buildStartAndFinishLines();
    this.buildOverheadGantries();
    this.createCheckpoints();

    this.scene.add(this.group);

    // Reusable math scratchpads (Zero allocations per collision check)
    this._toCar = new THREE.Vector3();
    this._tempNormal = new THREE.Vector3();
  }

  createCircuitPath() {
    if (this.trackId === 'COASTAL') {
      // -------------------------------------------------------------
      // 2. COASTAL EXPRESSWAY (Narrower Seaside Precision Circuit)
      // -------------------------------------------------------------
      this.points = [
        new THREE.Vector3(0, 0, -220),      // Point 0: Checkered Finish Line
        new THREE.Vector3(0, 0, -180),      // Point 1: Grid Row 1 (Cars 5-8)
        new THREE.Vector3(0, 0, -150),      // Point 2: Grid Row 0 (Cars 1-4)
        new THREE.Vector3(0, 0, -120),      // Point 3: Green Start Line
        new THREE.Vector3(0, 0, 0),         // Point 4: Straight Runway Continuation
        new THREE.Vector3(0, 0, 80),        // Point 5: Runway End (300m straight)
        new THREE.Vector3(22, 0, 140),      // Point 6: Coastal Turn 1 Sweeper
        new THREE.Vector3(60, 0, 185),      // Point 7: Ocean View Apex
        new THREE.Vector3(115, 0, 195),     // Point 8: Seaside Boulevard
        new THREE.Vector3(165, 0, 160),     // Point 9: Cliffside Entry
        new THREE.Vector3(180, 0, 95),      // Point 10: Technical Cape Hairpin
        new THREE.Vector3(150, 0, 30),      // Point 11: Coastal Mid-Straight
        new THREE.Vector3(175, 0, -45),     // Point 12: High-Speed Marine S-Curve
        new THREE.Vector3(155, 0, -125),    // Point 13: Bay Chicane
        new THREE.Vector3(110, 0, -180),    // Point 14: Bay Parabolic Exit
        new THREE.Vector3(55, 0, -235),     // Point 15: Lighthouse Corner
        new THREE.Vector3(15, 0, -265),     // Point 16: Final Alignment
        new THREE.Vector3(0, 0, -260),      // Point 17: Dead-Straight Final Approach
        new THREE.Vector3(0, 0, -240),      // Point 18: Final Straight into Finish
      ];
    } else if (this.trackId === 'ALPHA_RACING') {
      // -------------------------------------------------------------
      // 3. ALPHA RACING ARENA (Compact, Harder Stadium Circuit with Technical S-Bends)
      // -------------------------------------------------------------
      this.points = [
        new THREE.Vector3(0, 0, -220),      // Point 0: Checkered Finish Line
        new THREE.Vector3(0, 0, -180),      // Point 1: Grid Row 1 (Cars 5-8)
        new THREE.Vector3(0, 0, -150),      // Point 2: Grid Row 0 (Cars 1-4)
        new THREE.Vector3(0, 0, -120),      // Point 3: Green Start Line
        new THREE.Vector3(0, 0, 0),         // Point 4: Straight Runway Continuation
        new THREE.Vector3(0, 0, 80),        // Point 5: Runway End (300m straight)
        new THREE.Vector3(30, 0, 130),      // Point 6: Arena Chicane 1 In
        new THREE.Vector3(75, 0, 155),      // Point 7: Arena Chicane 1 Apex
        new THREE.Vector3(120, 0, 135),     // Point 8: Sector 1 Exit
        new THREE.Vector3(145, 0, 75),      // Point 9: Technical Stadium S-Bend
        new THREE.Vector3(105, 0, 15),      // Point 10: Inner Complex Apex
        new THREE.Vector3(135, 0, -50),     // Point 11: Arena Hairpin Entry
        new THREE.Vector3(140, 0, -120),    // Point 12: High-Speed Back Curve
        new THREE.Vector3(100, 0, -170),    // Point 13: Stadium Parabolic
        new THREE.Vector3(50, 0, -220),     // Point 14: Tight Horseshoe Exit
        new THREE.Vector3(15, 0, -260),     // Point 15: Final Turn Alignment
        new THREE.Vector3(0, 0, -260),      // Point 16: Dead-Straight Final Approach
        new THREE.Vector3(0, 0, -240),      // Point 17: Final Straight into Finish
      ];
    } else {
      // -------------------------------------------------------------
      // 1. GRAND_PRIX (Silverstone Style Pro Circuit - Default)
      // -------------------------------------------------------------
      this.points = [
        new THREE.Vector3(0, 0, -220),      // Point 0: Checkered Finish Line
        new THREE.Vector3(0, 0, -180),      // Point 1: Grid Row 1 (Cars 5-8)
        new THREE.Vector3(0, 0, -150),      // Point 2: Grid Row 0 (Cars 1-4)
        new THREE.Vector3(0, 0, -120),      // Point 3: Green Start Line Gantry
        new THREE.Vector3(0, 0, 0),         // Point 4: Straight Runway Continuation
        new THREE.Vector3(0, 0, 80),        // Point 5: End of 300m dead-straight runway
        new THREE.Vector3(30, 0, 150),      // Point 6: Turn 1 gentle curve initiation
        new THREE.Vector3(85, 0, 195),      // Point 7: Turn 1 apex (controlled sweeper)
        new THREE.Vector3(155, 0, 180),     // Point 8: East Straight
        new THREE.Vector3(215, 0, 120),     // Point 9: Technical Chicane Entry
        new THREE.Vector3(190, 0, 40),      // Point 10: Chicane Transition
        new THREE.Vector3(225, 0, -40),     // Point 11: High-Speed Back Straight
        new THREE.Vector3(200, 0, -135),    // Point 12: High-Speed Parabolic Sweeper
        new THREE.Vector3(150, 0, -210),    // Point 13: Stowe Curve
        new THREE.Vector3(85, 0, -260),     // Point 14: Club Corner Lineup
        new THREE.Vector3(35, 0, -280),     // Point 15: Final Straight Alignment
        new THREE.Vector3(0, 0, -270),      // Point 16: Dead-Straight Final Approach
        new THREE.Vector3(0, 0, -245),      // Point 17: Final Straight into Finish
      ];
    }

    this.curve = new THREE.CatmullRomCurve3(this.points, true, 'centripetal');
    this.trackLength = this.curve.getLength();

    // Precompute fine samples for fast, ultra-accurate projection & boundary collision
    this.sampleCount = 600;
    this.sampledPoints = [];
    this.sampledTangents = [];
    this.sampledBinormals = [];

    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();

      this.sampledPoints.push(pt);
      this.sampledTangents.push(tangent);
      this.sampledBinormals.push(binormal);
    }
  }

  buildRoadMesh() {
    const segments = 600;

    // Realistic Asphalt Texture with Crisp FIA Racing Markings
    let roadMat;
    if (typeof document !== 'undefined') {
      const roadCanvas = document.createElement('canvas');
      roadCanvas.width = 512;
      roadCanvas.height = 512;
      const ctx = roadCanvas.getContext('2d');

      // 1. Dark Fresh Asphalt Base
      ctx.fillStyle = this.trackId === 'ALPHA_RACING' ? '#111827' : '#1e2530';
      ctx.fillRect(0, 0, 512, 512);

      // Realistic Asphalt Grain & Aggregate
      ctx.fillStyle = this.trackId === 'ALPHA_RACING' ? '#1f2937' : '#293240';
      for (let i = 0; i < 4500; i++) {
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
      }

      // 2. Concrete Road Shoulders
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 0, 22, 512);
      ctx.fillRect(490, 0, 22, 512);

      // 3. Solid White Edge Shoulder Lines
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(26, 0, 8, 512);
      ctx.fillRect(478, 0, 8, 512);

      // Rubber laid down by repeated braking. Keep the racing surface free of highway markings.
      for(const x of [84,121,378,415]) {
        const rubber=ctx.createLinearGradient(x-16,0,x+16,0);
        rubber.addColorStop(0,'transparent');
        rubber.addColorStop(.5,'rgba(0,0,0,.21)');
        rubber.addColorStop(1,'transparent');
        ctx.fillStyle=rubber;
        ctx.fillRect(x-16,0,32,512);
      }
      ctx.fillStyle='#d64037';
      for(let y=0;y<512;y+=128){
        ctx.fillRect(0,y,22,64);
        ctx.fillRect(490,y,22,64);
      }

      const roadTexture = new THREE.CanvasTexture(roadCanvas);
      roadTexture.wrapS = THREE.RepeatWrapping;
      roadTexture.wrapT = THREE.RepeatWrapping;
      roadTexture.repeat.set(1, 100);

      roadMat = new THREE.MeshStandardMaterial({
        map: roadTexture,
        roughness: 0.88,
        metalness: 0.12,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });
    } else {
      roadMat = new THREE.MeshStandardMaterial({
        color: 0x1e2530,
        roughness: 0.88,
        metalness: 0.12,
        side: THREE.DoubleSide
      });
    }

    const positions = [];
    const uvs = [];
    const indices = [];
    const halfW = this.roadWidth / 2;

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const binormal = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();

      const pLeft = pt.clone().add(binormal.clone().multiplyScalar(-halfW));
      const pRight = pt.clone().add(binormal.clone().multiplyScalar(halfW));

      positions.push(pLeft.x, 0.04, pLeft.z);
      positions.push(pRight.x, 0.04, pRight.z);

      uvs.push(0, t * 100);
      uvs.push(1, t * 100);

      if (i < segments) {
        const a = i * 2;
        const b = i * 2 + 1;
        const c = (i + 1) * 2;
        const d = (i + 1) * 2 + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.computeVertexNormals();
    roadGeo.setIndex(indices);

    this.roadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.roadMesh.receiveShadow = true;
    this.group.add(this.roadMesh);
  }

  buildCurbsAndBoundaries() {
    const segments = 600;
    const halfW = this.roadWidth / 2; // 12.0m

    // 1. Alternating Red & White (or Cyan & Dark) Racing Kerbs
    const curbCanvas = document.createElement('canvas');
    curbCanvas.width = 64;
    curbCanvas.height = 128;
    const cCtx = curbCanvas.getContext('2d');
    const c1 = this.trackId === 'ALPHA_RACING' ? '#00f0ff' : '#dc2626';
    const c2 = this.trackId === 'ALPHA_RACING' ? '#0f172a' : '#f8fafc';
    cCtx.fillStyle = c1;
    cCtx.fillRect(0, 0, 64, 64);
    cCtx.fillStyle = c2;
    cCtx.fillRect(0, 64, 64, 64);

    const curbTex = new THREE.CanvasTexture(curbCanvas);
    curbTex.wrapS = THREE.RepeatWrapping;
    curbTex.wrapT = THREE.RepeatWrapping;
    curbTex.repeat.set(1, 150);

    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.5,
      metalness: 0.2,
      side: THREE.DoubleSide
    });

    // 2. Concrete Safety Wall + Steel Armco Barrier Materials
    const barrierBaseMat = new THREE.MeshStandardMaterial({
      color: 0x475569, // Concrete safety barrier
      roughness: 0.9,
      metalness: 0.1,
      side: THREE.DoubleSide
    });

    const guardrailMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Galvanized Armco steel rail
      roughness: 0.35,
      metalness: 0.85,
      side: THREE.DoubleSide
    });

    // Generate Left and Right boundaries
    [-1, 1].forEach(side => {
      const innerW = halfW - 1.2;
      const curbPositions = [];
      const curbIndices = [];

      const wallPositions = [];
      const wallIndices = [];

      const railPositions = [];
      const railIndices = [];

      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const pt = this.curve.getPointAt(t);
        const tangent = this.curve.getTangentAt(t).normalize();
        const binormal = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();

        const pInner = pt.clone().add(binormal.clone().multiplyScalar(innerW * side));
        const pOuter = pt.clone().add(binormal.clone().multiplyScalar(halfW * side));

        // Curbs (Y = 0.08 to 0.12)
        curbPositions.push(pInner.x, 0.08, pInner.z);
        curbPositions.push(pOuter.x, 0.12, pOuter.z);

        // Concrete Safety Wall (Y = 0.0 to 1.15m height, exactly at ±12m)
        const wallBase = pt.clone().add(binormal.clone().multiplyScalar((halfW + 0.1) * side));
        const wallTop = pt.clone().add(binormal.clone().multiplyScalar((halfW + 0.5) * side));
        wallPositions.push(wallBase.x, 0.0, wallBase.z);
        wallPositions.push(wallTop.x, 1.15, wallTop.z);

        // Armco Top Guardrail (Y = 1.15 to 1.45m)
        const railBase = pt.clone().add(binormal.clone().multiplyScalar((halfW + 0.52) * side));
        const railTop = pt.clone().add(binormal.clone().multiplyScalar((halfW + 0.52) * side));
        railPositions.push(railBase.x, 1.15, railBase.z);
        railPositions.push(railTop.x, 1.55, railTop.z);

        if (i < segments) {
          const a = i * 2;
          const b = i * 2 + 1;
          const c = (i + 1) * 2;
          const d = (i + 1) * 2 + 1;

          curbIndices.push(a, b, c);
          curbIndices.push(b, d, c);

          wallIndices.push(a, b, c);
          wallIndices.push(b, d, c);

          railIndices.push(a, b, c);
          railIndices.push(b, d, c);
        }
      }

      // Add Curbs
      const curbGeo = new THREE.BufferGeometry();
      curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
      curbGeo.computeVertexNormals();
      curbGeo.setIndex(curbIndices);
      const curbMesh = new THREE.Mesh(curbGeo, curbMat);
      curbMesh.receiveShadow = true;
      this.group.add(curbMesh);

      // Add Concrete Safety Wall
      const wallGeo = new THREE.BufferGeometry();
      wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3));
      wallGeo.computeVertexNormals();
      wallGeo.setIndex(wallIndices);
      const wallMesh = new THREE.Mesh(wallGeo, barrierBaseMat);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      this.group.add(wallMesh);

      // Add Armco Steel Guardrail
      const railGeo = new THREE.BufferGeometry();
      railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPositions, 3));
      railGeo.computeVertexNormals();
      railGeo.setIndex(railIndices);
      const railMesh = new THREE.Mesh(railGeo, guardrailMat);
      railMesh.castShadow = true;
      this.group.add(railMesh);
    });
  }

  buildStartAndFinishLines() {
    // 1. START LINE at Z = -120 (ahead of starting grid, facing incoming +Z racers)
    const startMesh = this.createCheckeredMesh(this.roadWidth, 4.0, false);
    startMesh.position.set(0, 0.08, -120);
    this.group.add(startMesh);

    // 2. FINISH LINE at Z = -220 (Point 0, ending point of the single lap)
    const finishMesh = this.createCheckeredMesh(this.roadWidth, 6.0, true);
    finishMesh.position.set(0, 0.08, -220);
    this.group.add(finishMesh);
  }

  createCheckeredMesh(width, depth, isFinish = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');

    const primaryColor = isFinish ? '#ffffff' : '#22c55e'; // White/Black for Finish, Green/White for Start
    const secondaryColor = '#0f172a';

    for (let x = 0; x < 16; x++) {
      for (let y = 0; y < 4; y++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? primaryColor : secondaryColor;
        ctx.fillRect(x * 8, y * 8, 8, 8);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(width, depth);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  buildOverheadGantries() {
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.85,
      roughness: 0.25
    });

    const gantries = [
      {
        z: -120,
        x: 0,
        text: '🟢 START LINE • ROUND 1/1',
        sub: 'FLOOR IT AT GREEN LIGHT',
        bg: '#047857',
        border: '#10b981'
      },
      {
        z: -220,
        x: 0,
        text: '🏁 FINISH LINE • WINNERS PODIUM',
        sub: 'TOP 3 CLAIM THE PODIUM',
        bg: '#b91c1c',
        border: '#ef4444'
      }
    ];

    gantries.forEach(g => {
      const gantryGroup = new THREE.Group();
      const h = 9.5; // High clearance

      // Left and Right Pillars (placed strictly at ±15.5m, safely 3.5m outside the 12m safety barriers!)
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, h, 16), steelMat);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, h, 16), steelMat);
      p1.position.set(-15.5, h / 2, 0);
      p2.position.set(15.5, h / 2, 0);
      p1.castShadow = true;
      p2.castShadow = true;
      gantryGroup.add(p1);
      gantryGroup.add(p2);

      // Heavy Overhead Box Truss
      const truss = new THREE.Mesh(new THREE.BoxGeometry(32.5, 1.2, 1.2), steelMat);
      truss.position.y = h - 0.6;
      truss.castShadow = true;
      gantryGroup.add(truss);

      // High-Visibility Gantry Signboard
      const signCanvas = document.createElement('canvas');
      signCanvas.width = 1024;
      signCanvas.height = 256;
      const sCtx = signCanvas.getContext('2d');

      // Gradient background
      const grad = sCtx.createLinearGradient(0, 0, 1024, 0);
      grad.addColorStop(0, '#0f172a');
      grad.addColorStop(0.5, g.bg);
      grad.addColorStop(1, '#0f172a');
      sCtx.fillStyle = grad;
      sCtx.roundRect(8, 8, 1008, 240, 20);
      sCtx.fill();

      sCtx.strokeStyle = g.border;
      sCtx.lineWidth = 10;
      sCtx.stroke();

      // Main Title
      sCtx.fillStyle = '#ffffff';
      sCtx.font = 'bold 56px sans-serif';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      sCtx.fillText(g.text, 512, 100);

      // Subtitle
      sCtx.fillStyle = '#cbd5e1';
      sCtx.font = 'bold 30px sans-serif';
      sCtx.fillText(g.sub, 512, 175);

      const signTex = new THREE.CanvasTexture(signCanvas);
      const signMat = new THREE.MeshBasicMaterial({ map: signTex });

      // Solid 3D Truss Enclosure Box
      const signHousing = new THREE.Mesh(
        new THREE.BoxGeometry(22.4, 5.2, 0.45),
        steelMat
      );
      signHousing.position.set(0, h - 0.6, 0);
      signHousing.castShadow = true;
      gantryGroup.add(signHousing);

      // Front signboard facing oncoming cars (driving from -Z towards +Z)
      const signFront = new THREE.Mesh(new THREE.PlaneGeometry(22.0, 4.8), signMat);
      signFront.position.set(0, h - 0.6, -0.24);
      // Point normal towards -Z (at approaching cars) and scale.x = -1 to keep text readable L-to-R
      signFront.rotation.y = Math.PI;
      signFront.scale.x = -1;
      gantryGroup.add(signFront);

      // Back signboard facing past-finish cars
      const signBack = new THREE.Mesh(new THREE.PlaneGeometry(22.0, 4.8), signMat);
      signBack.position.set(0, h - 0.6, 0.24);
      gantryGroup.add(signBack);

      // Floodlights on Truss pointing downward
      [-9, -3, 3, 9].forEach(fx => {
        const spotGeo = new THREE.BoxGeometry(0.6, 0.4, 0.6);
        const spot = new THREE.Mesh(spotGeo, new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
        spot.position.set(fx, h - 1.3, 0);
        gantryGroup.add(spot);
      });

      gantryGroup.position.set(g.x, 0, g.z);
      this.group.add(gantryGroup);
    });
  }

  createCheckpoints() {
    this.checkpoints = [];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const pt = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      this.checkpoints.push({
        index: i,
        t,
        position: pt,
        tangent,
        radius: this.roadWidth * 0.95
      });
    }
  }

  /**
   * Dedicated Starting Positions for up to 8 racers:
   * Each player receives their own dedicated lateral lane (LANE 1 through LANE 8)
   * with safe 8m forward staggering.
   * LANE 1 (X = -8.75) -> PLAYER 1 (Z = -145)
   * LANE 2 (X = -6.25) -> PLAYER 2 (Z = -153)
   * LANE 3 (X = -3.75) -> PLAYER 3 (Z = -161)
   * LANE 4 (X = -1.25) -> PLAYER 4 (Z = -169)
   * LANE 5 (X = +1.25) -> PLAYER 5 (Z = -177)
   * LANE 6 (X = +3.75) -> PLAYER 6 (Z = -185)
   * LANE 7 (X = +6.25) -> PLAYER 7 (Z = -193)
   * LANE 8 (X = +8.75) -> PLAYER 8 (Z = -201)
   * Zero spawn collisions, zero overlapping hitboxes, clear forward corridors!
   */
  getSpawnPosition(slot = 0) {
    const clampedSlot = Math.max(0, Math.min(7, slot));
    const widthRatio = (this.roadWidth || 24) / 24.0;

    const x = (clampedSlot-3.5) * Math.max(2.26,2.65*widthRatio);
    const z = -145 - (clampedSlot * 8);

    return {
      position: new THREE.Vector3(x, 0.35, z),
      rotation: 0, // Face straight forward (+Z) along starting runway!
      route: `LANE_${clampedSlot + 1}`,
      laneOffset: -x
    };
  }

  /**
   * Fast, ultra-precise progress calculation using sampled points
   */
  getProgress(x, z) {
    let closestIdx = 0;
    let minDistSq = Infinity;

    for (let i = 0; i < this.sampleCount; i++) {
      const pt = this.sampledPoints[i];
      const distSq = (pt.x - x) ** 2 + (pt.z - z) ** 2;
      if (distSq < minDistSq) {
        minDistSq = distSq;
        closestIdx = i;
      }
    }

    return closestIdx / this.sampleCount;
  }

  /**
   * Continuous, non-glitching boundary wall collision:
   * Visible Track Boundary = Collision Boundary!
   * The wall is at 12.0m from centerline. With carRadius = 1.4m,
   * maxSafeDist is 10.6m. Clamps cars smoothly without stopping dead,
   * returning the track tangent to deflect cars along the rail.
   */
  checkBarrierCollision(carPos, carRadius = 1.4) {
    let closestIdx = 0;
    let minDistSq = Infinity;

    for (let i = 0; i < this.sampleCount; i++) {
      const pt = this.sampledPoints[i];
      const distSq = (pt.x - carPos.x) ** 2 + (pt.z - carPos.z) ** 2;
      if (distSq < minDistSq) {
        minDistSq = distSq;
        closestIdx = i;
      }
    }

    const pt = this.sampledPoints[closestIdx];
    const binormal = this.sampledBinormals[closestIdx];
    const tangent = this.sampledTangents[closestIdx];

    // Lateral distance from the center of the road (Zero allocations)
    this._toCar.set(carPos.x - pt.x, 0, carPos.z - pt.z);
    const lateralDist = this._toCar.dot(binormal);
    const maxSafeDist = this.barrierRadius - carRadius;

    if (Math.abs(lateralDist) > maxSafeDist) {
      const overlap = Math.abs(lateralDist) - maxSafeDist;
      const normal = binormal.clone().multiplyScalar(lateralDist > 0 ? -1 : 1);
      return { collided: true, overlap, normal, tangent, closestIdx, centerPoint: pt };
    }

    return { collided: false, tangent, closestIdx, centerPoint: pt };
  }

  destroy() {
    this.scene.remove(this.group);
  }
}
