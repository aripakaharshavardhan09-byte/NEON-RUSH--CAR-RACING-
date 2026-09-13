import * as THREE from 'three';

/**
 * Realistic Next-Generation Trackside Environment
 * Dynamically builds 3 distinct visual atmospheres:
 * 1. GRAND_PRIX: British GP European circuit with lush manicured grass, grandstands & sponsor hoardings.
 * 2. COASTAL: Scenic marine expressway with golden sunset sky, ocean water horizon & coastal palms.
 * 3. ALPHA_RACING: Championship dusk arena with stadium floodlights, architectural canopies & sleek grandstands.
 *
 * All buildings, grandstands, and props are placed strictly outside the 28m road corridor!
 */
export class Environment {
  constructor(scene, track, trackId = 'GRAND_PRIX') {
    this.scene = scene;
    this.track = track;
    this.trackId = trackId;
    this.group = new THREE.Group();
    this.spectatorArms = [];
    this.flags = [];

    this.setupLighting();
    this.setupSky();
    this.buildGround();
    this.buildScenery();

    this.scene.add(this.group);
  }

  setupLighting() {
    if (this.trackId === 'COASTAL') {
      // Warm Golden Hour Sunset
      const ambientLight = new THREE.AmbientLight(0xffedd5, 1.2);
      this.group.add(ambientLight);

      const hemiLight = new THREE.HemisphereLight(0xfb923c, 0x1e293b, 0.85);
      hemiLight.position.set(0, 150, 0);
      this.group.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xff7722, 2.8);
      sunLight.position.set(-250, 120, -180);
      sunLight.castShadow = true;
      this.configureShadows(sunLight);
      this.group.add(sunLight);
    } else if (this.trackId === 'ALPHA_RACING') {
      // Championship Dusk / Night Stadium Floodlights
      const ambientLight = new THREE.AmbientLight(0x38bdf8, 0.95);
      this.group.add(ambientLight);

      const hemiLight = new THREE.HemisphereLight(0x0284c7, 0x090d16, 0.9);
      hemiLight.position.set(0, 150, 0);
      this.group.add(hemiLight);

      const mainLight = new THREE.DirectionalLight(0xe0f2fe, 2.2);
      mainLight.position.set(160, 240, 120);
      mainLight.castShadow = true;
      this.configureShadows(mainLight);
      this.group.add(mainLight);
    } else {
      // GRAND_PRIX: Crisp European Afternoon Sun
      const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
      this.group.add(ambientLight);

      const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x334155, 0.95);
      hemiLight.position.set(0, 150, 0);
      this.group.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfffaed, 2.4);
      sunLight.position.set(180, 260, 150);
      sunLight.castShadow = true;
      this.configureShadows(sunLight);
      this.group.add(sunLight);
    }
  }

  configureShadows(light) {
    light.shadow.mapSize.width = 2048;
    light.shadow.mapSize.height = 2048;
    light.shadow.camera.near = 20;
    light.shadow.camera.far = 800;
    const d = 260;
    light.shadow.camera.left = -d;
    light.shadow.camera.right = d;
    light.shadow.camera.top = d;
    light.shadow.camera.bottom = -d;
    light.shadow.bias = -0.0003;
  }

  setupSky() {
    const skyGeo = new THREE.SphereGeometry(850, 32, 16);
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);

    if (this.trackId === 'COASTAL') {
      this.scene.background = new THREE.Color(0xfdba74);
      this.scene.fog = new THREE.FogExp2(0xfb923c, 0.0007);
      grad.addColorStop(0, '#7c2d12');    // Deep sunset violet-red
      grad.addColorStop(0.35, '#c2410c'); // Warm amber
      grad.addColorStop(0.7, '#ea580c');  // Vibrant orange horizon
      grad.addColorStop(1.0, '#fed7aa');  // Glowing ocean haze
    } else if (this.trackId === 'ALPHA_RACING') {
      this.scene.background = new THREE.Color(0x0a0f1d);
      this.scene.fog = new THREE.FogExp2(0x0f172a, 0.0009);
      grad.addColorStop(0, '#020617');    // Midnight zenith
      grad.addColorStop(0.4, '#0f172a');  // Deep indigo
      grad.addColorStop(0.75, '#1e293b'); // Neon haze
      grad.addColorStop(1.0, '#0284c7');  // Cyan skyline glow
    } else {
      this.scene.background = new THREE.Color(0x7ec0ee);
      this.scene.fog = new THREE.FogExp2(0x9bd0f5, 0.0007);
      grad.addColorStop(0, '#1d4ed8');    // Deep blue sky
      grad.addColorStop(0.5, '#60a5fa');  // Daylight midtone
      grad.addColorStop(0.85, '#bae6fd'); // Sunlit horizon
      grad.addColorStop(1.0, '#e0f2fe');  // Soft atmospheric haze
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 2, 256);

    const skyTex = new THREE.CanvasTexture(canvas);
    const skyMesh = new THREE.Mesh(
      skyGeo,
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide })
    );
    this.group.add(skyMesh);
  }

  buildGround() {
    const groundGeo = new THREE.PlaneGeometry(1600, 1600);

    let groundMat;
    if (this.trackId === 'COASTAL') {
      groundMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8, // Coastal sandy concrete & rock
        roughness: 0.9,
        metalness: 0.05
      });
      // Add adjacent Ocean Plane
      const oceanGeo = new THREE.PlaneGeometry(1400, 800);
      const oceanMat = new THREE.MeshStandardMaterial({
        color: 0x0284c7, // Azure sea
        metalness: 0.92,
        roughness: 0.15
      });
      const ocean = new THREE.Mesh(oceanGeo, oceanMat);
      ocean.rotation.x = -Math.PI / 2;
      ocean.position.set(380, -0.2, 0);
      ocean.receiveShadow = true;
      this.group.add(ocean);
    } else if (this.trackId === 'ALPHA_RACING') {
      groundMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a, // Dark futuristic paddock tarmac
        roughness: 0.85,
        metalness: 0.15
      });
    } else {
      groundMat = new THREE.MeshStandardMaterial({
        color: 0x15803d, // Silverstone lush green infield grass
        roughness: 0.95,
        metalness: 0.02
      });
    }

    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  buildScenery() {
    if (this.trackId === 'COASTAL') {
      this.buildCoastalScenery();
    } else if (this.trackId === 'ALPHA_RACING') {
      this.buildAlphaStadiumScenery();
    } else {
      this.buildGrandPrixScenery();
    }
  }

  buildGrandPrixScenery() {
    // Grandstand bleachers placed outside the starting runway (X = -36 to -46 and X = +36 to +46)
    const grandstandMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.7 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

    // Palette of diverse spectator race-day shirts
    const shirtColors = [
      0xdc2626, // Racing Red (Ferrari style)
      0x2563eb, // Alpine/Williams Blue
      0xfacc15, // Championship Gold/Yellow
      0x10b981, // Aston Martin Racing Green
      0x00f0ff, // Neon Cyan
      0xf97316, // McLaren Papaya Orange
      0xffffff, // Pure White
      0x1e293b, // Dark Carbon Navy
      0xa855f7  // Royal Purple
    ];
    const skinTones = [0xfbcfe8, 0xfde047, 0xd4a373, 0x8d5b4c, 0xa16207, 0x5b3829];

    [-36, 36].forEach(gx => {
      for (let gz = -180; gz <= 40; gz += 48) {
        const stand = new THREE.Group();

        // 5 Stepped Bleacher Tiers
        for (let row = 0; row < 5; row++) {
          const rowX = row * (gx > 0 ? 2.6 : -2.6);
          const rowY = (row + 1) * 1.1;

          const step = new THREE.Mesh(new THREE.BoxGeometry(7.5, 1.1, 36), grandstandMat);
          step.position.set(rowX, rowY, 0);
          step.castShadow = true;
          step.receiveShadow = true;
          stand.add(step);

          const seats = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 34), seatMat);
          seats.position.set(rowX, rowY + 0.55, 0);
          stand.add(seats);

          // Populate realistic 3D spectators along each row
          for (let zOffset = -15; zOffset <= 15; zOffset += 2.4) {
            // Randomize spectator presence (85% occupied for a lively crowd)
            if (Math.random() > 0.15) {
              const spectator = new THREE.Group();
              const shirtColor = shirtColors[Math.floor(Math.random() * shirtColors.length)];
              const skinTone = skinTones[Math.floor(Math.random() * skinTones.length)];
              const torsoMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.6 });
              const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.5 });
              const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

              const isStanding = row === 4 || Math.random() > 0.65;
              const personY = rowY + 0.7 + (isStanding ? 0.35 : 0);

              // Legs / Pants
              const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, isStanding ? 0.8 : 0.45, 0.36), pantsMat);
              legs.position.set(0, personY + (isStanding ? 0.4 : 0.22), 0);
              spectator.add(legs);

              // Torso / Shirt
              const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.34), torsoMat);
              torso.position.set(0, personY + (isStanding ? 1.05 : 0.75), 0);
              spectator.add(torso);

              // Head
              const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), skinMat);
              head.position.set(0, personY + (isStanding ? 1.55 : 1.25), 0);
              spectator.add(head);

              // Racing Cap (optional)
              if (Math.random() > 0.4) {
                const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 8), torsoMat);
                cap.position.set(0, personY + (isStanding ? 1.7 : 1.4), 0);
                spectator.add(cap);
              }

              // Waving / Cheering Arms
              const isCheering = Math.random() > 0.4;
              [-0.36, 0.36].forEach((armSide, aIdx) => {
                const armGeo = new THREE.BoxGeometry(0.14, 0.55, 0.14);
                const arm = new THREE.Mesh(armGeo, skinMat);
                arm.position.set(armSide, personY + (isStanding ? 1.25 : 0.95), 0);

                if (isCheering) {
                  arm.rotation.z = armSide > 0 ? -1.2 : 1.2;
                  arm.position.y += 0.2;
                  arm.userData = {
                    phase: Math.random() * Math.PI * 2,
                    speed: 3.5 + Math.random() * 2.0,
                    baseRotZ: arm.rotation.z,
                    armSide
                  };
                  this.spectatorArms.push(arm);

                  // 25% chance of holding a small spectator flag
                  if (aIdx === 0 && Math.random() > 0.75) {
                    const flagGroup = new THREE.Group();
                    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), grandstandMat);
                    pole.position.y = 0.45;
                    flagGroup.add(pole);

                    const flagCloth = new THREE.Mesh(
                      new THREE.PlaneGeometry(0.55, 0.35),
                      new THREE.MeshBasicMaterial({ color: shirtColor, side: THREE.DoubleSide })
                    );
                    flagCloth.position.set(0.28, 0.7, 0);
                    flagGroup.add(flagCloth);
                    flagGroup.position.set(armSide * 1.2, personY + 1.4, 0);

                    flagCloth.userData = { phase: Math.random() * Math.PI, speed: 5.0 };
                    this.flags.push(flagCloth);
                    spectator.add(flagGroup);
                  }
                } else {
                  arm.rotation.z = armSide > 0 ? -0.2 : 0.2;
                }

                spectator.add(arm);
              });

              spectator.position.set(rowX, 0, zOffset);
              // Face towards track (+X or -X)
              spectator.rotation.y = gx > 0 ? -Math.PI / 2 : Math.PI / 2;
              stand.add(spectator);
            }
          }
        }

        // Modern Cantilever Canopy Roof
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(18, 0.45, 38), roofMat);
        canopy.position.set((gx > 0 ? 4.5 : -4.5), 8.8, 0);
        stand.add(canopy);

        stand.position.set(gx, 0, gz);
        this.group.add(stand);
      }
    });

    // Team Pit Lane Garages & Paddock along Straightaway (X = +42m, safely outside track)
    this.buildPitLaneGarages(42);

    // Trackside Safety Marshal Posts with Green/Checkered Flags
    this.buildMarshalPosts();

    // High-Visibility Sponsor Billboards around Outer Perimeter
    this.placeSponsorBillboards([
      { x: -30, z: -100, text: 'SHELL V-POWER RACING', color: '#facc15' },
      { x: -30, z: 0, text: 'PIRELLI MOTORSPORT', color: '#ef4444' },
      { x: 30, z: -80, text: 'TAG HEUER OFFICIAL TIMEKEEPER', color: '#10b981' },
      { x: 30, z: 20, text: 'MOBIL 1 HYBRID FORMULA', color: '#3b82f6' }
    ]);
  }

  buildPitLaneGarages(posX) {
    const garageMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
    const rollerMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.9, roughness: 0.2 });

    const teams = [
      { name: 'APEX SCUDERIA', color: '#ef4444' },
      { name: 'RED RUSH RACING', color: '#dc2626' },
      { name: 'MCLAREN GT', color: '#f97316' },
      { name: 'MERCEDES HYBRID', color: '#00f0ff' },
      { name: 'ASTON AMR', color: '#10b981' }
    ];

    teams.forEach((t, i) => {
      const z = -140 + i * 28;
      const bay = new THREE.Group();

      // Garage Building Shell
      const shell = new THREE.Mesh(new THREE.BoxGeometry(14, 5.5, 24), garageMat);
      shell.position.set(0, 2.75, 0);
      shell.castShadow = true;
      bay.add(shell);

      // Roller Shutter Doors (Open looking into pit box)
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 4.2), rollerMat);
      door.position.set(-6.9, 2.1, 0);
      bay.add(door);

      // Overhead Team Logo Signboard
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 504, 120);

      ctx.fillStyle = t.color;
      ctx.font = 'bold 36px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.name, 256, 64);

      const signTex = new THREE.CanvasTexture(canvas);
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 3.0),
        new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide })
      );
      signMesh.position.set(-7.05, 4.0, 0);
      signMesh.rotation.y = -Math.PI / 2;
      bay.add(signMesh);

      bay.position.set(posX, 0, z);
      this.group.add(bay);
    });
  }

  buildMarshalPosts() {
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 }); // High-vis orange
    const marshalLocations = [
      { x: -16.5, z: -100, flag: '#22c55e' }, // Green flag (all clear)
      { x: 16.5, z: -40, flag: '#facc15' },  // Yellow flag (hazard warning)
      { x: -16.5, z: 40, flag: '#22c55e' },   // Green flag
      { x: 16.5, z: 90, flag: '#22c55e' }
    ];

    marshalLocations.forEach(m => {
      const g = new THREE.Group();

      // Raised marshal platform outside barriers
      const platform = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2.4), postMat);
      platform.position.y = 0.9;
      platform.castShadow = true;
      g.add(platform);

      // Marshal figure
      const figure = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.3), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
      torso.position.y = 2.15;
      figure.add(torso);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfde047 }));
      head.position.y = 2.65;
      figure.add(head);

      // Waving Flag
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0xffffff }));
      flagPole.position.set(0.4, 2.6, 0);
      figure.add(flagPole);

      const flagMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.8, 0.5),
        new THREE.MeshBasicMaterial({ color: m.flag, side: THREE.DoubleSide })
      );
      flagMesh.position.set(0.85, 3.0, 0);
      flagMesh.userData = { phase: Math.random() * Math.PI, speed: 6.0 };
      this.flags.push(flagMesh);
      figure.add(flagMesh);

      g.add(figure);
      g.position.set(m.x, 0, m.z);
      this.group.add(g);
    });
  }

  buildCoastalScenery() {
    // Coastal palm trees and marina balustrade safely placed in the runoff
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const frondMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 });

    // Scattered palms outside 28m clearance
    const palmLocations = [
      { x: -35, z: -160 }, { x: -38, z: -100 }, { x: -35, z: -30 }, { x: -38, z: 40 },
      { x: 35, z: -140 }, { x: 38, z: -60 }, { x: 42, z: 10 }, { x: 180, z: -80 },
      { x: 190, z: 0 }, { x: 160, z: 120 }, { x: 110, z: 180 }
    ];

    palmLocations.forEach(p => {
      const palm = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 9, 8), trunkMat);
      trunk.position.y = 4.5;
      trunk.castShadow = true;
      palm.add(trunk);

      for (let f = 0; f < 6; f++) {
        const frond = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.1, 1.2), frondMat);
        frond.rotation.y = (f / 6) * Math.PI * 2;
        frond.rotation.z = 0.25;
        frond.position.set(0, 8.8, 0);
        palm.add(frond);
      }

      palm.position.set(p.x, 0, p.z);
      this.group.add(palm);
    });

    this.placeSponsorBillboards([
      { x: -32, z: -110, text: 'RIVIERA GRAND TOUR', color: '#0284c7' },
      { x: -32, z: 10, text: 'BREMBO CARBON RACING', color: '#dc2626' },
      { x: 32, z: -70, text: 'ROLEX MARINE CHRONO', color: '#047857' }
    ]);
  }

  buildAlphaStadiumScenery() {
    // Futuristic floodlight stadium pylons casting dramatic beams
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.2 });
    const floodlightLocations = [
      { x: -35, z: -170 }, { x: -35, z: -70 }, { x: -35, z: 30 },
      { x: 35, z: -170 }, { x: 35, z: -70 }, { x: 35, z: 30 },
      { x: 180, z: -100 }, { x: 190, z: 60 }
    ];

    floodlightLocations.forEach(f => {
      const pylon = new THREE.Group();
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 22, 8), pylonMat);
      mast.position.y = 11;
      mast.castShadow = true;
      pylon.add(mast);

      // Light head array
      const head = new THREE.Mesh(new THREE.BoxGeometry(6, 2.5, 1.5), pylonMat);
      head.position.set(0, 22, 0);
      pylon.add(head);

      const lamp = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 2.1),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );
      lamp.position.set(0, 22, 0.8);
      pylon.add(lamp);

      pylon.position.set(f.x, 0, f.z);
      this.group.add(pylon);
    });

    this.placeSponsorBillboards([
      { x: -32, z: -120, text: 'ALPHA ZERO RACING LEAGUE', color: '#00f0ff' },
      { x: -32, z: -20, text: 'QUANTUM KERS RECHARGE', color: '#a855f7' },
      { x: 32, z: -90, text: 'NEON MATRIX ARENA', color: '#38bdf8' }
    ]);
  }

  placeSponsorBillboards(billboards) {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.8 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.9, roughness: 0.2 });

    billboards.forEach(b => {
      const g = new THREE.Group();
      const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 5.5), postMat);
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 5.5), postMat);
      p1.position.set(-6, 2.75, 0);
      p2.position.set(6, 2.75, 0);
      p1.castShadow = true;
      p2.castShadow = true;
      g.add(p1);
      g.add(p2);

      // 3D Billboard Housing Frame
      const frame = new THREE.Mesh(new THREE.BoxGeometry(14.4, 3.8, 0.4), frameMat);
      frame.position.set(0, 4.2, 0);
      frame.castShadow = true;
      g.add(frame);

      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, 504, 120);

      ctx.fillStyle = b.color;
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, 256, 64);

      const tex = new THREE.CanvasTexture(canvas);
      // Front sign face (pointing toward oncoming cars)
      const signFront = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 3.5),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      signFront.position.set(0, 4.2, 0.22);
      g.add(signFront);

      // Back sign face
      const signBack = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 3.5),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      signBack.position.set(0, 4.2, -0.22);
      signBack.rotation.y = Math.PI;
      signBack.scale.x = -1; // Un-mirror text from back
      g.add(signBack);

      // Angle board 20 degrees towards the oncoming straightaway
      g.rotation.y = b.x > 0 ? -0.35 : 0.35;
      g.position.set(b.x, 0, b.z);
      this.group.add(g);
    });
  }

  update(time) {
    // Dynamic Spectator crowd cheering animation
    if (this.spectatorArms && this.spectatorArms.length > 0) {
      for (let i = 0; i < this.spectatorArms.length; i++) {
        const arm = this.spectatorArms[i];
        if (arm.userData) {
          const wave = Math.sin(time * arm.userData.speed + arm.userData.phase);
          arm.rotation.z = arm.userData.baseRotZ + (arm.userData.armSide > 0 ? -wave * 0.35 : wave * 0.35);
          arm.rotation.x = Math.cos(time * arm.userData.speed + arm.userData.phase) * 0.2;
        }
      }
    }

    // Dynamic Spectator & Marshal flags fluttering in the wind
    if (this.flags && this.flags.length > 0) {
      for (let j = 0; j < this.flags.length; j++) {
        const flag = this.flags[j];
        if (flag.userData) {
          flag.rotation.y = Math.sin(time * flag.userData.speed + flag.userData.phase) * 0.28;
        }
      }
    }
  }

  destroy() {
    this.scene.remove(this.group);
  }
}
