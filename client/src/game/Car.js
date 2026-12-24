import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

// Shape the shoulder line, fenders and glass without loading external meshes.
function coachwork(w,h,l,cabin=false,hatch=false){
  const g=new RoundedBoxGeometry(w,h,l,4,Math.min(h*.42,.21));
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const t=z*2/l, upper=y/h+.5;
    if(cabin){
      const rake=t>0?.45:(hatch?.08:.38);
      p.setXYZ(i,x*(1-.21*upper),y,z*(1-upper*rake));
    }else{
      const arch=Math.exp(-Math.pow((Math.abs(t)-.65)*5,2));
      const flank=Math.abs(x)*2/w;
      p.setXYZ(i,x*(.955+.045*arch-.09*Math.pow(t,6)),
        y+upper*(.14*arch*flank*flank+.08-.13*Math.pow(Math.max(0,t),3)),z);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Realistic Next-Generation 3D Racing Vehicles
 * Supports 8 Distinct Automotive Classes:
 * 1. SUPERCAR: Low aerodynamic track wedge with carbon rear wing
 * 2. HYPERCAR: Le Mans prototype with dorsal fin, side pods & diffuser
 * 3. FORMULA: Open-wheel championship racer with front/rear wings & halo cockpit
 * 4. COUPE: Grand tourer sports coupe with sleek fastback proportions
 * 5. MUSCLE: Wide-body V8 muscle GT with hood scoop & aggressive splitter
 * 6. SEDAN: 4-door performance sports saloon with twin-turbo V6
 * 7. SUV: Rugged 4x4 off-road icon with tailgate spare wheel & high stance
 * 8. HATCH: Rally hot hatch with roof wing & front canards
 */
export class Car {
  constructor(scene, config = {}) {
    this.scene = scene;
    this.id = config.id || 'player';
    this.name = config.name || 'Racer';
    this.type = config.type || 'COUPE';
    this.primaryColor = config.color || '#0f172a';
    this.secondaryColor = config.secondaryColor || '#00f0ff';
    this.customization = config.customization || {};
    this.slot = config.slot || 0;

    this.group = new THREE.Group();
    this.frontLeftWheel = null;
    this.frontRightWheel = null;
    this.rearLeftWheel = null;
    this.rearRightWheel = null;
    this.brakeLights = [];
    this.headlights = [];
    this.exhausts = [];
    this.nitroFlames = [];
    this.wheelRotation = 0;
    this.hazardBlink = false;
    this.hazardTimer = 0;

    this.buildRealisticVehicle();
    this.scene.add(this.group);
  }

  buildRealisticVehicle() {
    const pColor = new THREE.Color(this.primaryColor);
    const sColor = new THREE.Color(this.secondaryColor);
    const finish = this.customization.finish || 'metallic';
    const isMatte = finish === 'matte';
    const isGloss = finish === 'gloss';

    // Premium Automotive Clearcoat / Metallic / Matte Materials
    const bodyMat = new THREE.MeshPhysicalMaterial({
      clearcoat: isMatte ? 0.05 : 1.0,
      clearcoatRoughness: isMatte ? 0.85 : (isGloss ? 0.08 : 0.19),
      color: pColor,
      metalness: isMatte ? 0.18 : (isGloss ? 0.35 : 0.65),
      roughness: isMatte ? 0.72 : (isGloss ? 0.12 : 0.16),
      envMapIntensity: isMatte ? 0.6 : 1.25
    });

    const accentMat = new THREE.MeshStandardMaterial({
      color: sColor,
      metalness: 0.88,
      roughness: 0.18
    });

    const matteBlackMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: this.customization.carbonDetails !== false ? 0.55 : 0.25,
      roughness: this.customization.carbonDetails !== false ? 0.38 : 0.8
    });

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x070d18,
      metalness: 0.98,
      roughness: 0.04,
      transparent: true,
      opacity: Math.max(0.35, Math.min(0.98, Number(this.customization.windowTint ?? 0.9)))
    });

    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.98,
      roughness: 0.05
    });

    if (this.type === 'FORMULA') {
      this.buildFormulaRacer(bodyMat, accentMat, matteBlackMat, glassMat, chromeMat);
    } else if (this.type === 'SUV') {
      this.buildSuv4x4(bodyMat, matteBlackMat, glassMat, chromeMat);
    } else {
      this.buildAerodynamicSportsCar(bodyMat, accentMat, matteBlackMat, glassMat, chromeMat);
    }

    // Optional contact shadow quad for grounded realism
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.75, 5.2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.07;
    this.group.add(shadow);

    // Optional Neon Underglow
    if (this.customization.underglowEnabled) {
      const glowColor = new THREE.Color(this.customization.underglowColor || '#00f0ff');
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.5, 4.9),
        new THREE.MeshBasicMaterial({ color: glowColor, transparent: true, opacity: 0.42, depthWrite: false })
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.085;
      this.group.add(glow);
    }

    // Optional Racing Stripes
    if (this.customization.stripes && this.type !== 'FORMULA') {
      const stripeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(this.customization.stripeColor || '#ffffff') });
      [-0.22, 0.22].forEach((sx) => {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 4.35), stripeMat);
        stripe.position.set(sx, this.type === 'SUV' ? 1.31 : 0.69, 0);
        this.group.add(stripe);
      });
    }

    // Optional Custom Headlight Tint
    if (this.customization.headlightColor && this.headlights.length > 0) {
      const hlCol = new THREE.Color(this.customization.headlightColor);
      this.headlights.forEach((h) => h.material.color.copy(hlCol));
    }

    // Optional Racing Number Door Decal
    if (this.customization.raceNumber && typeof document !== 'undefined') {
      const nc = document.createElement('canvas');
      nc.width = 128; nc.height = 128;
      const nctx = nc.getContext('2d');
      nctx.fillStyle = '#ffffff';
      nctx.beginPath(); nctx.arc(64, 64, 54, 0, Math.PI * 2); nctx.fill();
      nctx.fillStyle = '#0f172a';
      nctx.font = 'bold 58px sans-serif';
      nctx.textAlign = 'center'; nctx.textBaseline = 'middle';
      nctx.fillText(String(this.customization.raceNumber).slice(0, 3), 64, 68);
      const nTex = new THREE.CanvasTexture(nc);
      const decalMat = new THREE.MeshBasicMaterial({ map: nTex, transparent: true });
      [-1.09, 1.09].forEach((dx) => {
        const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), decalMat);
        decal.position.set(dx, this.type === 'SUV' ? 0.95 : 0.56, 0);
        decal.rotation.y = dx > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.group.add(decal);
      });
    }

    // Overhead Driver Initial Nameplate
    this.nameplate = this.createDriverBadge(this.name, pColor);
    this.nameplate.position.set(0, 2.5, 0);
    this.group.add(this.nameplate);
  }

  buildFormulaRacer(bodyMat, accentMat, matteBlackMat, glassMat, chromeMat) {
    const w = 1.9;
    const l = 4.8;
    const baseY = 0.35;

    // 1. Sleek Stepped Monocoque Chassis
    const noseGeo = new THREE.BoxGeometry(0.55, 0.28, 2.0);
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.position.set(0, baseY + 0.14, 1.3);
    nose.castShadow = true;
    this.group.add(nose);

    // Main Cockpit Tub & Sidepods
    const cockpitGeo = new THREE.BoxGeometry(1.25, 0.42, 2.4);
    const cockpit = new THREE.Mesh(cockpitGeo, bodyMat);
    cockpit.position.set(0, baseY + 0.21, -0.6);
    cockpit.castShadow = true;
    this.group.add(cockpit);

    // Left and Right Radiator Sidepods
    [-0.7, 0.7].forEach(x => {
      const podGeo = new THREE.BoxGeometry(0.48, 0.38, 1.8);
      const pod = new THREE.Mesh(podGeo, accentMat);
      pod.position.set(x, baseY + 0.18, -0.5);
      pod.castShadow = true;
      this.group.add(pod);
    });

    // 2. Halo Cockpit Protection Structure
    const haloGeo = new THREE.TorusGeometry(0.35, 0.04, 8, 16, Math.PI);
    haloGeo.rotateX(Math.PI / 2);
    const halo = new THREE.Mesh(haloGeo, matteBlackMat);
    halo.position.set(0, baseY + 0.65, -0.3);
    this.group.add(halo);

    // 3. Wide Aerodynamic Front Wing with Endplates
    const fWingGeo = new THREE.BoxGeometry(w + 0.2, 0.06, 0.5);
    const fWing = new THREE.Mesh(fWingGeo, matteBlackMat);
    fWing.position.set(0, baseY + 0.08, l / 2 + 0.1);
    this.group.add(fWing);

    [-w / 2 - 0.1, w / 2 + 0.1].forEach(x => {
      const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.6), bodyMat);
      endplate.position.set(x, baseY + 0.18, l / 2 + 0.1);
      this.group.add(endplate);
    });

    // 4. Bi-Plane Rear Wing & Center Pillar
    const rWingGeo = new THREE.BoxGeometry(1.5, 0.06, 0.45);
    const rWing = new THREE.Mesh(rWingGeo, bodyMat);
    rWing.position.set(0, baseY + 0.95, -l / 2 + 0.3);
    this.group.add(rWing);

    const rPillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.65, 0.2), matteBlackMat);
    rPillar.position.set(0, baseY + 0.65, -l / 2 + 0.3);
    this.group.add(rPillar);

    // 5. Open Wheels & Wishbones
    const wheelZ = l * 0.32;
    const wheelX = w * 0.58;
    this.frontLeftWheel = this.createWheel(wheelX, 0.42, wheelZ, 0.42, true);
    this.frontRightWheel = this.createWheel(-wheelX, 0.42, wheelZ, 0.42, true);
    this.rearLeftWheel = this.createWheel(wheelX, 0.46, -wheelZ, 0.46, true);
    this.rearRightWheel = this.createWheel(-wheelX, 0.46, -wheelZ, 0.46, true);

    // Rear Rain / Brake Light
    const rlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.06), new THREE.MeshBasicMaterial({ color: 0x880000 }));
    rlMesh.position.set(0, baseY + 0.28, -l / 2);
    this.group.add(rlMesh);
    this.brakeLights.push(rlMesh);

    this.addExhausts(0, baseY + 0.45, -l / 2 - 0.1, chromeMat);
  }

  buildSuv4x4(bodyMat, matteBlackMat, glassMat, chromeMat) {
    const suvWidth = 2.2;
    const suvLength = 4.4;
    const suvBaseY = 0.55;

    // 1. Boxy Tough Lower Body
    const bodyGeo = new RoundedBoxGeometry(suvWidth,.75,suvLength,3,.14);
    const lowerBody = new THREE.Mesh(bodyGeo, bodyMat);
    lowerBody.position.y = suvBaseY + 0.37;
    lowerBody.castShadow = true;
    this.group.add(lowerBody);

    // Black Rugged Fender Flares
    [-suvWidth * 0.48, suvWidth * 0.48].forEach(x => {
      const archGeo = new THREE.BoxGeometry(0.18, 0.26, suvLength * 0.88);
      const arch = new THREE.Mesh(archGeo, matteBlackMat);
      arch.position.set(x, suvBaseY + 0.18, 0);
      this.group.add(arch);
    });

    // 2. Upright Glass Cabin
    const cabinGeo = new THREE.BoxGeometry(suvWidth * 0.84, 0.72, 2.5);
    const cabin = new THREE.Mesh(cabinGeo, glassMat);
    cabin.position.set(0, suvBaseY + 1.05, -0.2);
    cabin.castShadow = true;
    this.group.add(cabin);

    // Hardtop Roof
    const roofGeo = new THREE.BoxGeometry(suvWidth * 0.86, 0.06, 2.55);
    const roof = new THREE.Mesh(roofGeo, matteBlackMat);
    roof.position.set(0, suvBaseY + 1.42, -0.2);
    this.group.add(roof);

    // Utility Roof Rails
    [-suvWidth * 0.38, suvWidth * 0.38].forEach(x => {
      const railGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8).rotateX(Math.PI / 2);
      const rail = new THREE.Mesh(railGeo, chromeMat);
      rail.position.set(x, suvBaseY + 1.48, -0.2);
      this.group.add(rail);
    });

    // 3. 7-Slot Front Grille
    const grilleGeo = new THREE.BoxGeometry(suvWidth * 0.72, 0.42, 0.1);
    const grille = new THREE.Mesh(grilleGeo, matteBlackMat);
    grille.position.set(0, suvBaseY + 0.45, suvLength / 2 + 0.02);
    this.group.add(grille);

    // Round Projector Headlights
    [-suvWidth * 0.32, suvWidth * 0.32].forEach(x => {
      const lampGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.08, 16).rotateX(Math.PI / 2);
      const lamp = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      lamp.position.set(x, suvBaseY + 0.48, suvLength / 2 + 0.06);
      this.group.add(lamp);
      this.headlights.push(lamp);
    });

    // 4. Tailgate-Mounted Full-Size Spare Wheel
    const spareGroup = new THREE.Group();
    spareGroup.position.set(0, suvBaseY + 0.65, -suvLength / 2 - 0.22);
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.35, 16).rotateZ(Math.PI / 2),
      matteBlackMat
    );
    const spareRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.37, 10).rotateZ(Math.PI / 2),
      chromeMat
    );
    spareGroup.add(spareTire);
    spareGroup.add(spareRim);
    this.group.add(spareGroup);

    // 5. Wheels
    const wheelZ = suvLength * 0.32;
    const wheelX = suvWidth * 0.54;
    this.frontLeftWheel = this.createWheel(wheelX, 0.48, wheelZ, 0.48);
    this.frontRightWheel = this.createWheel(-wheelX, 0.48, wheelZ, 0.48);
    this.rearLeftWheel = this.createWheel(wheelX, 0.48, -wheelZ, 0.48);
    this.rearRightWheel = this.createWheel(-wheelX, 0.48, -wheelZ, 0.48);

    // Vertical Taillamps
    [-suvWidth * 0.38, suvWidth * 0.38].forEach(x => {
      const tlGeo = new THREE.BoxGeometry(0.12, 0.32, 0.06);
      const tlMesh = new THREE.Mesh(tlGeo, new THREE.MeshBasicMaterial({ color: 0x880000 }));
      tlMesh.position.set(x, suvBaseY + 0.52, -suvLength / 2 - 0.02);
      this.group.add(tlMesh);
      this.brakeLights.push(tlMesh);
    });

    this.addExhausts(-0.55, 0.35, -suvLength / 2 - 0.1, chromeMat);
  }

  buildAerodynamicSportsCar(bodyMat, accentMat, matteBlackMat, glassMat, chromeMat) {
    let bodyWidth = 2.15;
    let bodyHeight = 0.44;
    let bodyLength = 4.65;
    let cabinHeight = 0.52;
    let cabinLength = 2.4;
    let cabinZ = -0.2;

    if (this.type === 'HYPERCAR') {
      bodyWidth = 2.22; bodyHeight = 0.36; bodyLength = 4.8;
      cabinHeight = 0.44; cabinLength = 2.2; cabinZ = -0.15;
    } else if (this.type === 'SUPERCAR') {
      bodyWidth = 2.18; bodyHeight = 0.40; bodyLength = 4.7;
      cabinHeight = 0.48; cabinLength = 2.3; cabinZ = -0.18;
    } else if (this.type === 'MUSCLE') {
      bodyWidth = 2.18; bodyHeight = 0.50; bodyLength = 4.75;
      cabinHeight = 0.54; cabinLength = 2.4; cabinZ = -0.3;
    } else if (this.type === 'SEDAN') {
      bodyWidth = 2.05; bodyHeight = 0.48; bodyLength = 4.8;
      cabinHeight = 0.60; cabinLength = 2.75; cabinZ = -0.22;
    } else if (this.type === 'HATCH') {
      bodyWidth = 2.0; bodyHeight = 0.52; bodyLength = 4.2;
      cabinHeight = 0.60; cabinLength = 2.55; cabinZ = -0.38;
    }

    // 1. Lower Aerodynamic Body
    const lowerBody = new THREE.Mesh(coachwork(bodyWidth, bodyHeight, bodyLength), bodyMat);
    lowerBody.position.y = bodyHeight;
    lowerBody.castShadow = true;
    this.group.add(lowerBody);

    // 2. Sculpted Greenhouse Cockpit
    const cabin = new THREE.Mesh(coachwork(bodyWidth * .84, cabinHeight, cabinLength,true,this.type==='HATCH'), glassMat);
    cabin.position.set(0, bodyHeight + cabinHeight * 0.85, cabinZ);
    cabin.castShadow = true;
    this.group.add(cabin);

    // Roof panel
    const roof = new THREE.Mesh(new RoundedBoxGeometry(bodyWidth*.62,.055,cabinLength*.52,2,.025), bodyMat);
    roof.position.set(0, bodyHeight + cabinHeight * 1.35, cabinZ);
    this.group.add(roof);

    // Side Mirrors
    [-bodyWidth * 0.44, bodyWidth * 0.44].forEach(x => {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.18), bodyMat);
      mirror.position.set(x, bodyHeight + cabinHeight * 0.5, cabinZ + cabinLength * 0.35);
      this.group.add(mirror);
    });

    // Front Splitter / Chin Spoiler
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.96, 0.16, 0.75), matteBlackMat);
    splitter.position.set(0, 0.26, bodyLength / 2 + 0.1);
    this.group.add(splitter);

    // Vented Hood Scoop for Muscle / Supercars
    if (this.type === 'MUSCLE' || this.type === 'SUPERCAR') {
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.8), matteBlackMat);
      scoop.position.set(0, bodyHeight + 0.24, 0.9);
      this.group.add(scoop);
    }

    // Dorsal Fin for Hypercar Le Mans prototype
    if (this.type === 'HYPERCAR') {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 1.8), accentMat);
      fin.position.set(0, bodyHeight + 0.8, -0.8);
      this.group.add(fin);
    }

    // Rear Spoiler / Aerodynamic Wing (respects garage spoiler style)
    const spoilerStyle = this.customization.spoiler || 'gt';
    if (spoilerStyle !== 'none') {
      if (this.type !== 'HATCH') {
        const wingH = spoilerStyle === 'low' ? 0.28 : 0.48;
        const wingPillarL = new THREE.Mesh(new THREE.BoxGeometry(0.06, wingH, 0.16), matteBlackMat);
        wingPillarL.position.set(0.7, bodyHeight + wingH * 0.8, -bodyLength / 2 + 0.3);
        const wingPillarR = new THREE.Mesh(new THREE.BoxGeometry(0.06, wingH, 0.16), matteBlackMat);
        wingPillarR.position.set(-0.7, bodyHeight + wingH * 0.8, -bodyLength / 2 + 0.3);

        const wingBlade = new THREE.Mesh(
          new THREE.BoxGeometry(bodyWidth + (spoilerStyle === 'low' ? -0.15 : 0.15), 0.06, spoilerStyle === 'carbon' ? 0.56 : 0.48),
          spoilerStyle === 'carbon' ? matteBlackMat : bodyMat
        );
        wingBlade.position.set(0, bodyHeight + wingH + 0.24, -bodyLength / 2 + 0.25);

        this.group.add(wingPillarL, wingPillarR, wingBlade);
      } else {
        const hatchWing = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.82, 0.08, 0.55), matteBlackMat);
        hatchWing.position.set(0, bodyHeight + cabinHeight * 1.35, cabinZ - cabinLength * 0.45);
        this.group.add(hatchWing);
      }
    }

    // Wheels
    const wheelZ = bodyLength * 0.33;
    const wheelX = bodyWidth * 0.52;
    this.frontLeftWheel = this.createWheel(wheelX, 0.42, wheelZ, 0.42);
    this.frontRightWheel = this.createWheel(-wheelX, 0.42, wheelZ, 0.42);
    this.rearLeftWheel = this.createWheel(wheelX, 0.44, -wheelZ, 0.44);
    this.rearRightWheel = this.createWheel(-wheelX, 0.44, -wheelZ, 0.44);

    // Projector Headlights
    [-bodyWidth * 0.34, bodyWidth * 0.34].forEach(x => {
      const hlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      hlMesh.position.set(x, bodyHeight + 0.1, bodyLength / 2 + 0.02);
      this.group.add(hlMesh);
      this.headlights.push(hlMesh);
    });

    // LED Taillight Bar
    const tlMesh = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.85, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: 0x880000 }));
    tlMesh.position.set(0, bodyHeight + 0.16, -bodyLength / 2 - 0.02);
    this.group.add(tlMesh);
    this.brakeLights.push(tlMesh);

    // Exhausts with Nitro Flares
    this.addExhausts(0, 0.32, -bodyLength / 2 - 0.1, chromeMat);
  }

  createWheel(x, y, z, radius = 0.42, isOpenWheel = false) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(x, y, z);

    // Wide Slick Rubber Tire
    const tireWidth = isOpenWheel ? 0.42 : 0.36;
    const tireGeo = new THREE.CylinderGeometry(radius, radius, tireWidth, 20).rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.9 }));
    tire.castShadow = true;

    // 5-Spoke Metallic Alloy Rim (respects custom rim color & wheel style)
    const rimGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, tireWidth + 0.02, 10).rotateZ(Math.PI / 2);
    const defaultRimHex = this.customization.wheelStyle === 'bronze' ? 0xb45309
      : (this.customization.wheelStyle === 'carbon' ? 0x1e293b : 0xd0d7de);
    const rimColor = this.customization.rimColor ? new THREE.Color(this.customization.rimColor) : new THREE.Color(defaultRimHex);
    const rim = new THREE.Mesh(rimGeo, new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.95, roughness: 0.12 }));

    // Ventilated Disc Rotor
    const discGeo = new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, 0.04, 16).rotateZ(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.9, roughness: 0.3 }));

    // High-Performance Painted Brake Caliper
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.18, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25 })
    );
    caliper.position.set(0, 0.14, 0.12);

    wheelGroup.add(tire);
    wheelGroup.add(rim);
    wheelGroup.add(disc);
    wheelGroup.add(caliper);
    this.group.add(wheelGroup);

    return { group: wheelGroup, tire, rim, caliper };
  }

  addExhausts(centerX, y, z, chromeMat) {
    const style = this.customization.exhaustStyle || 'dual';
    const offsets = style === 'center' ? [0] : (style === 'quad' ? [-0.6, -0.35, 0.35, 0.6] : [-0.45, 0.45]);
    offsets.forEach((x) => {
      const exhaust = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 0.3, 12).rotateX(Math.PI / 2),
        chromeMat
      );
      exhaust.position.set(centerX + x, y, z);
      this.group.add(exhaust);
      this.exhausts.push(exhaust);

      const flameGeo = new THREE.ConeGeometry(0.12, 0.65, 8).rotateX(-Math.PI / 2);
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0.0
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(centerX + x, y, z - 0.4);
      this.group.add(flame);
      this.nitroFlames.push(flame);
    });
  }

  createDriverBadge(text, color) {
    this.nameplateCanvas = document.createElement('canvas');
    this.nameplateCanvas.width = 384;
    this.nameplateCanvas.height = 112;
    this.nameplateCtx = this.nameplateCanvas.getContext('2d');
    this.nameplateTexture = new THREE.CanvasTexture(this.nameplateCanvas);
    this.nameplateTexture.minFilter = THREE.LinearFilter;

    const spriteMat = new THREE.SpriteMaterial({
      map: this.nameplateTexture,
      depthTest: false,
      transparent: true
    });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(3.8, 1.1, 1);

    this.badgeTimer = 0;
    this.lastBadgeKey = '';
    this.drawNameplate(`P${(this.slot || 0) + 1}`, this.name, 0, 100, false, false);

    return sprite;
  }

  drawNameplate(rankLabel, name, speedKmh, hp, isStopped, isEliminated) {
    const ctx = this.nameplateCtx;
    if (!ctx) return;

    const w = 384;
    const h = 112;
    ctx.clearRect(0, 0, w, h);

    // Rounded background card
    ctx.fillStyle = 'rgba(6, 11, 20, 0.92)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 14);
    ctx.fill();

    // Glowing border based on status or car color
    let strokeColor = this.primaryColor;
    if (isEliminated) strokeColor = '#ef4444';
    else if (isStopped) strokeColor = '#facc15';

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 1. Rank Tag Pill (e.g. [P1], [P2], or [OUT])
    const pillText = isEliminated ? 'OUT' : rankLabel;
    const pillBg = isEliminated ? '#ef4444' : strokeColor;
    ctx.fillStyle = pillBg;
    ctx.beginPath();
    ctx.roundRect(14, 14, 62, 32, 8);
    ctx.fill();

    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = isEliminated ? '#ffffff' : '#060b14';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, 45, 30);

    // 2. Driver Name Text
    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const displayName = (name || 'Driver').length > 14 ? (name.substring(0, 13) + '…') : name;
    ctx.fillText(displayName, 86, 30);

    // 3. Status & Speed Subtext
    ctx.textAlign = 'left';
    ctx.font = 'bold 20px monospace';
    if (isEliminated) {
      ctx.fillStyle = '#ef4444';
      ctx.fillText('🔴 CRASHED / OUT', 16, 68);
    } else if (isStopped) {
      ctx.fillStyle = '#facc15';
      ctx.fillText('⚠️ STOPPED (0 KM/H)', 16, 68);
    } else {
      ctx.fillStyle = '#00f0ff';
      ctx.fillText(`⚡ ${speedKmh} KM/H`, 16, 68);
    }

    // 4. HP Text on right side
    ctx.textAlign = 'right';
    ctx.font = 'bold 18px monospace';
    ctx.fillStyle = hp <= 30 ? '#ef4444' : (hp <= 60 ? '#facc15' : '#22c55e');
    ctx.fillText(`${hp}% HP`, w - 16, 68);

    // 5. Mini Bottom Health Bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.roundRect(14, h - 18, w - 28, 6, 3);
    ctx.fill();

    const hpWidth = Math.max(0, (w - 28) * (hp / 100));
    ctx.fillStyle = hp <= 30 ? '#ef4444' : (hp <= 60 ? '#facc15' : '#22c55e');
    ctx.beginPath();
    ctx.roundRect(14, h - 18, hpWidth, 6, 3);
    ctx.fill();

    if (this.nameplateTexture) {
      this.nameplateTexture.needsUpdate = true;
    }
  }

  update(physicsState, deltaTime, rank) {
    this.group.position.copy(physicsState.position);
    this.group.rotation.y = physicsState.rotation;

    // Body Roll on turning & Pitch dive on braking/acceleration
    const roll = -physicsState.steer * 0.06 * (physicsState.speed / 40);
    const pitch = (physicsState.throttle - physicsState.brake) * 0.03;
    this.group.rotation.z = roll;
    this.group.rotation.x = pitch;

    // Wheel spin rotation
    const spinDelta = (physicsState.speed / 0.42) * deltaTime;
    this.wheelRotation += spinDelta;

    if (this.frontLeftWheel) {
      this.frontLeftWheel.tire.rotation.x = this.wheelRotation;
      this.frontLeftWheel.rim.rotation.x = this.wheelRotation;
      this.frontLeftWheel.group.rotation.y = physicsState.steer * 0.45;
    }
    if (this.frontRightWheel) {
      this.frontRightWheel.tire.rotation.x = this.wheelRotation;
      this.frontRightWheel.rim.rotation.x = this.wheelRotation;
      this.frontRightWheel.group.rotation.y = physicsState.steer * 0.45;
    }
    if (this.rearLeftWheel) {
      this.rearLeftWheel.tire.rotation.x = this.wheelRotation;
      this.rearLeftWheel.rim.rotation.x = this.wheelRotation;
    }
    if (this.rearRightWheel) {
      this.rearRightWheel.tire.rotation.x = this.wheelRotation;
      this.rearRightWheel.rim.rotation.x = this.wheelRotation;
    }

    // High-intensity Brake Lights Glow
    const isBraking = physicsState.brake > 0.08;
    this.brakeLights.forEach(light => {
      light.material.color.setHex(isBraking ? 0xff0000 : 0x660000);
    });

    // Dynamic Nitro Flames
    const isNitro = (!!physicsState.isBoosting || !!physicsState.nitro) && Math.abs(physicsState.speed) > 5;
    this.nitroFlames.forEach(flame => {
      flame.material.opacity = isNitro ? 0.9 + Math.random() * 0.1 : 0.0;
      if (isNitro) {
        flame.scale.set(0.9 + Math.random() * 0.4, 0.9 + Math.random() * 0.5, 1.2 + Math.random() * 0.3);
      }
    });

    // Hazard flashers when eliminated
    if (physicsState.eliminated) {
      this.hazardTimer += deltaTime;
      if (this.hazardTimer > 0.35) {
        this.hazardTimer = 0;
        this.hazardBlink = !this.hazardBlink;
        this.brakeLights.forEach(light => {
          light.material.color.setHex(this.hazardBlink ? 0xffaa00 : 0x221100);
        });
      }
    }

    // Dynamic Overhead 3D In-World Nameplate Update (throttled to ~80ms for 60 FPS performance)
    if (this.nameplate && !this.nameplate.visible) {
      return;
    }
    this.badgeTimer = (this.badgeTimer || 0) + deltaTime;
    if (this.badgeTimer >= 0.08) {
      this.badgeTimer = 0;
      const speedKmh = Math.floor(Math.abs(physicsState.speed || 0) * 3.6);
      const isStopped = !physicsState.eliminated && !physicsState.finished && Math.abs(physicsState.speed || 0) < 0.35;
      const isEliminated = !!physicsState.eliminated;
      const hp = Math.max(0, Math.min(100, Math.round(physicsState.health ?? 100)));
      const rankLabel = rank ? `P${rank}` : `P${(this.slot || 0) + 1}`;
      const badgeKey = `${rankLabel}_${speedKmh}_${hp}_${isStopped}_${isEliminated}`;

      if (badgeKey !== this.lastBadgeKey) {
        this.lastBadgeKey = badgeKey;
        this.drawNameplate(rankLabel, this.name, speedKmh, hp, isStopped, isEliminated);
      }
    }
  }

  destroy() {
    this.scene.remove(this.group);
  }
}
