import * as THREE from 'three';

interface DustParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class RallyCar {
  public readonly root: THREE.Group;
  public readonly bodyGroup: THREE.Group;
  public readonly shieldMesh: THREE.Mesh;

  private readonly bodyGeo: THREE.BoxGeometry;
  private readonly originalBodyPositions: Float32Array;
  private readonly wheels: THREE.Group[] = [];
  private readonly frontWheelPivots: THREE.Group[] = [];
  private readonly anemometer: THREE.Group;
  private readonly lightbarL: THREE.Mesh;
  private readonly lightbarR: THREE.Mesh;
  private readonly nitroFlameL: THREE.Mesh;
  private readonly nitroFlameR: THREE.Mesh;
  private readonly brakeLightMat: THREE.MeshStandardMaterial;

  private readonly scene: THREE.Scene;
  private readonly dustPool: DustParticle[] = [];
  private readonly dustGeo = new THREE.DodecahedronGeometry(0.45, 0);
  private readonly dustMat = new THREE.MeshStandardMaterial({
    color: 0xd9a86c,
    transparent: true,
    opacity: 0.65,
    roughness: 1,
  });
  private readonly smokeMat = new THREE.MeshStandardMaterial({
    color: 0x262626,
    transparent: true,
    opacity: 0.75,
    roughness: 1,
  });
  private dustTimer = 0;
  private smokeTimer = 0;
  private lightTimer = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    const redPaint = new THREE.MeshStandardMaterial({
      color: 0xd92626,
      roughness: 0.42,
      metalness: 0.28,
      map: this.createNumberDecalTexture(),
    });
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1e2229,
      roughness: 0.6,
      metalness: 0.65,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.15,
      metalness: 0.85,
    });

    // Subdivided main chassis so real-time vertex denting looks visceral!
    this.bodyGeo = new THREE.BoxGeometry(2.15, 0.92, 4.4, 6, 4, 10);
    this.originalBodyPositions = new Float32Array(this.bodyGeo.attributes.position.array);
    const mainChassis = new THREE.Mesh(this.bodyGeo, redPaint);
    mainChassis.position.y = 0.95;
    mainChassis.castShadow = true;
    mainChassis.receiveShadow = true;
    this.bodyGroup.add(mainChassis);

    // Cabin / greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.78, 2.3), redPaint);
    cabin.position.set(0, 1.72, -0.25);
    cabin.castShadow = true;
    this.bodyGroup.add(cabin);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.6, 2.36), glassMat);
    windshield.position.set(0, 1.74, -0.25);
    this.bodyGroup.add(windshield);

    // Heavy off-road bullbar & rear bumper
    const frontBullbar = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.42, 0.35), darkMetal);
    frontBullbar.position.set(0, 0.78, 2.3);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.36, 0.28), darkMetal);
    rearBumper.position.set(0, 0.75, -2.28);
    this.bodyGroup.add(frontBullbar, rearBumper);

    // Rear spare off-road tire
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.46, 0.3, 14),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 })
    );
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 1.15, -2.35);
    this.bodyGroup.add(spareTire);

    // Roof rack + storm-chaser spinning anemometer mast (Too Close homage!)
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 1.85), darkMetal);
    rack.position.set(0, 2.16, -0.25);
    this.bodyGroup.add(rack);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 6), darkMetal);
    mast.position.set(0.55, 2.58, -0.65);
    this.bodyGroup.add(mast);

    this.anemometer = new THREE.Group();
    this.anemometer.position.set(0.55, 3.02, -0.65);
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.03), darkMetal);
      arm.position.set(Math.cos(angle) * 0.16, 0, Math.sin(angle) * 0.16);
      arm.rotation.y = -angle;
      const cup = new THREE.Mesh(
        new THREE.SphereGeometry(0.065, 6, 6),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
      );
      cup.position.set(Math.cos(angle) * 0.32, 0, Math.sin(angle) * 0.32);
      this.anemometer.add(arm, cup);
    }
    this.bodyGroup.add(this.anemometer);

    // Amber storm lightbar on roof
    this.lightbarL = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.16, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.5 })
    );
    this.lightbarL.position.set(-0.36, 2.28, 0.48);
    this.lightbarR = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.16, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 })
    );
    this.lightbarR.position.set(0.36, 2.28, 0.48);
    this.bodyGroup.add(this.lightbarL, this.lightbarR);

    // Headlights & brake lights
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff3c4,
      emissiveIntensity: 2.0,
    });
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.1), headMat);
    hl.position.set(-0.72, 1.08, 2.22);
    const hr = hl.clone();
    hr.position.x = 0.72;
    this.bodyGroup.add(hl, hr);

    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.6,
    });
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.1), this.brakeLightMat);
    bl.position.set(-0.75, 1.08, -2.22);
    const br = bl.clone();
    br.position.x = 0.75;
    this.bodyGroup.add(bl, br);

    // Twin Nitro exhaust flames
    const flameGeo = new THREE.ConeGeometry(0.22, 1.7, 8);
    flameGeo.rotateX(-Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xffae19,
      transparent: true,
      opacity: 0.9,
    });
    this.nitroFlameL = new THREE.Mesh(flameGeo, flameMat);
    this.nitroFlameL.position.set(-0.52, 0.62, -2.95);
    this.nitroFlameL.visible = false;
    this.nitroFlameR = new THREE.Mesh(flameGeo, flameMat);
    this.nitroFlameR.position.set(0.52, 0.62, -2.95);
    this.nitroFlameR.visible = false;
    this.bodyGroup.add(this.nitroFlameL, this.nitroFlameR);

    // 4 articulated off-road wheels
    const wheelOffsets: [number, number, number, boolean][] = [
      [-1.18, 0.5, 1.38, true],
      [1.18, 0.5, 1.38, true],
      [-1.18, 0.5, -1.38, false],
      [1.18, 0.5, -1.38, false],
    ];
    const tireGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.42, 16);
    tireGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x16161a, roughness: 0.92 });
    const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.45, 8);
    rimGeo.rotateZ(Math.PI / 2);
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.8, roughness: 0.3 });

    for (const [wx, wy, wz, isFront] of wheelOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, wy, wz);
      const spinGroup = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      spinGroup.add(tire, rim);
      pivot.add(spinGroup);
      this.root.add(pivot);
      this.wheels.push(spinGroup);
      if (isFront) this.frontWheelPivots.push(pivot);
    }

    // Ally Lightning Shield sphere
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.95, 20, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.26,
        wireframe: true,
      })
    );
    this.shieldMesh.position.y = 1.25;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    scene.add(this.root);
  }

  public dentAt(localImpact: THREE.Vector3, strength: number): void {
    const pos = this.bodyGeo.attributes.position;
    const radius = 1.45;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const dx = vx - localImpact.x;
      const dy = vy - localImpact.y;
      const dz = vz - localImpact.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < radius) {
        const factor = (1 - dist / radius) * strength * 0.28;
        // Crumple vertices inward toward chassis center
        pos.setXYZ(
          i,
          vx * (1 - factor * 0.65),
          vy - factor * 0.25,
          vz * (1 - factor * 0.45)
        );
      }
    }
    pos.needsUpdate = true;
    this.bodyGeo.computeVertexNormals();
  }

  public repairChassis(): void {
    const pos = this.bodyGeo.attributes.position;
    (pos.array as Float32Array).set(this.originalBodyPositions);
    pos.needsUpdate = true;
    this.bodyGeo.computeVertexNormals();
  }

  public updateVisuals(
    dt: number,
    speed: number,
    steerAngle: number,
    isBoosting: boolean,
    isBraking: boolean,
    isDrifting: boolean,
    health: number,
    shieldActive: boolean,
    grounded: boolean
  ): void {
    // Spin wheels & anemometer
    const wheelSpin = speed * dt * 2.1;
    for (const w of this.wheels) {
      w.rotation.x += wheelSpin;
    }
    for (const p of this.frontWheelPivots) {
      p.rotation.y = steerAngle * 0.55;
    }
    this.anemometer.rotation.y += dt * (4 + Math.abs(speed) * 0.45);

    // Flashing storm-chaser lightbar
    this.lightTimer += dt * 9;
    const flash = Math.sin(this.lightTimer) > 0;
    (this.lightbarL.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 2.4 : 0.3;
    (this.lightbarR.material as THREE.MeshStandardMaterial).emissiveIntensity = flash ? 0.3 : 2.4;

    // Brake lights
    this.brakeLightMat.emissiveIntensity = isBraking ? 2.8 : 0.5;

    // Nitro jets
    this.nitroFlameL.visible = isBoosting;
    this.nitroFlameR.visible = isBoosting;
    if (isBoosting) {
      const flicker = 0.8 + Math.random() * 0.55;
      this.nitroFlameL.scale.set(1, 1, flicker);
      this.nitroFlameR.scale.set(1, 1, flicker);
    }

    // Shield pulse
    this.shieldMesh.visible = shieldActive;
    if (shieldActive) {
      this.shieldMesh.rotation.y += dt * 1.6;
      this.shieldMesh.rotation.x += dt * 0.7;
    }

    // Spawn dust plumes behind rear tires when moving on ground
    if (grounded && Math.abs(speed) > 8) {
      this.dustTimer += dt;
      const rate = isDrifting ? 0.025 : 0.055;
      if (this.dustTimer >= rate) {
        this.dustTimer = 0;
        this.spawnParticle(false, isDrifting ? 1.5 : 1.0);
      }
    }

    // Spawn dark engine smoke when damaged (<55% health)
    if (health < 55) {
      this.smokeTimer += dt;
      const rate = health < 25 ? 0.04 : 0.09;
      if (this.smokeTimer >= rate) {
        this.smokeTimer = 0;
        this.spawnParticle(true, 1.1);
      }
    }

    // Update particles
    for (let i = this.dustPool.length - 1; i >= 0; i--) {
      const p = this.dustPool[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.dustPool.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      const s = 0.6 + t * 2.4;
      p.mesh.scale.setScalar(s);
      p.mesh.rotation.x += dt * 2;
      p.mesh.rotation.y += dt * 1.6;
    }
  }

  private spawnParticle(isSmoke: boolean, scale: number): void {
    if (this.dustPool.length > 55) return;
    const mesh = new THREE.Mesh(this.dustGeo, isSmoke ? this.smokeMat : this.dustMat);
    const localOffset = isSmoke
      ? new THREE.Vector3((Math.random() - 0.5) * 0.6, 1.4, 1.5)
      : new THREE.Vector3((Math.random() > 0.5 ? 1 : -1) * 1.05, 0.35, -1.9);

    const worldPos = localOffset.applyMatrix4(this.root.matrixWorld);
    mesh.position.copy(worldPos);
    mesh.scale.setScalar(scale * 0.55);
    this.scene.add(mesh);

    this.dustPool.push({
      mesh,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 3.5,
        isSmoke ? 4.5 + Math.random() * 2.5 : 1.8 + Math.random() * 2.2,
        (Math.random() - 0.5) * 2.5
      ),
      life: 0,
      maxLife: isSmoke ? 0.75 : 0.55,
    });
  }

  private createNumberDecalTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#d92626';
    ctx.fillRect(0, 0, 256, 256);

    // Racing stripe + #17 badge
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(0, 106, 256, 44);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(88, 78, 80, 100);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('17', 128, 128);

    return new THREE.CanvasTexture(canvas);
  }
}
