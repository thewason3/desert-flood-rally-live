import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import evoCarUrl from '../../evo_rally_car.glb?url';

interface SoftParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

export class RallyCar {
  public readonly root: THREE.Group;
  public readonly bodyGroup: THREE.Group;
  public readonly shieldMesh: THREE.Mesh;
  public modelLoaded = false;

  private readonly scene: THREE.Scene;
  private readonly modelContainer: THREE.Group;
  private readonly placeholder: THREE.Mesh;
  private readonly wheels: THREE.Object3D[] = [];
  private readonly frontWheels: THREE.Object3D[] = [];
  private readonly nitroFlameL: THREE.Mesh;
  private readonly nitroFlameR: THREE.Mesh;
  private readonly brakeGlowL: THREE.Sprite;
  private readonly brakeGlowR: THREE.Sprite;

  private readonly particles: SoftParticle[] = [];
  private readonly dustTex: THREE.CanvasTexture;
  private readonly smokeTex: THREE.CanvasTexture;
  private dustTimer = 0;
  private smokeTimer = 0;
  private wobbleTime = 0;
  private wobbleStrength = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.modelContainer = new THREE.Group();
    this.bodyGroup.add(this.modelContainer);
    this.root.add(this.bodyGroup);

    this.dustTex = this.createSoftCloudTexture('rgba(205, 165, 118, 0.85)', 'rgba(160, 120, 78, 0)');
    this.smokeTex = this.createSoftCloudTexture('rgba(42, 42, 46, 0.88)', 'rgba(20, 20, 22, 0)');

    // Sleek minimal placeholder visible only for <200ms while GLB loads
    this.placeholder = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.75, 4.4),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4, metalness: 0.5 })
    );
    this.placeholder.position.y = 0.65;
    this.placeholder.castShadow = true;
    this.modelContainer.add(this.placeholder);

    // Rally anti-lag / nitro exhaust flames (blue-white core + orange outer)
    const flameGeo = new THREE.ConeGeometry(0.16, 1.45, 10);
    flameGeo.rotateX(-Math.PI / 2);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nitroFlameL = new THREE.Mesh(flameGeo, flameMat);
    this.nitroFlameL.position.set(-0.56, 0.38, -2.55);
    this.nitroFlameL.visible = false;

    this.nitroFlameR = new THREE.Mesh(flameGeo, flameMat);
    this.nitroFlameR.position.set(0.56, 0.38, -2.55);
    this.nitroFlameR.visible = false;
    this.bodyGroup.add(this.nitroFlameL, this.nitroFlameR);

    // Subtle red tail-light / brake glow sprites
    const redGlowTex = this.createSoftCloudTexture('rgba(255, 40, 30, 0.95)', 'rgba(255, 20, 10, 0)');
    const glowMat = new THREE.SpriteMaterial({
      map: redGlowTex,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.brakeGlowL = new THREE.Sprite(glowMat);
    this.brakeGlowL.position.set(-0.68, 0.82, -2.26);
    this.brakeGlowL.scale.set(0.7, 0.4, 1);

    this.brakeGlowR = new THREE.Sprite(glowMat);
    this.brakeGlowR.position.set(0.68, 0.82, -2.26);
    this.brakeGlowR.scale.set(0.7, 0.4, 1);
    this.bodyGroup.add(this.brakeGlowL, this.brakeGlowR);

    // Subtle rally headlights illuminating desert road ahead
    const headLight = new THREE.SpotLight(0xfff1d0, 18, 48, Math.PI / 4.8, 0.55, 1.2);
    headLight.position.set(0, 1.0, 2.0);
    headLight.target.position.set(0, 0.2, 22);
    this.bodyGroup.add(headLight, headLight.target);

    // Ally Shield energy sphere
    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.85, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        wireframe: true,
      })
    );
    this.shieldMesh.position.y = 1.05;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);

    scene.add(this.root);
    this.loadEvoModel();
  }

  private loadEvoModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      evoCarUrl,
      (gltf) => {
        const model = gltf.scene;
        model.updateMatrixWorld(true);

        // Enable shadows & boost PBR metallic/env reflections; hide any oversized stray backdrop plane
        let frontWheelNode: THREE.Object3D | null = null;
        let rearWheelNode: THREE.Object3D | null = null;

        model.traverse((obj) => {
          const name = obj.name || '';
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.envMapIntensity = 1.45;
                if (m.name.toLowerCase().includes('window')) {
                  m.roughness = 0.08;
                  m.metalness = 0.9;
                }
              }
            }
          }

          if (name.startsWith('Mitsubishi.Wheel.Ft.L') && !this.wheels.includes(obj)) {
            frontWheelNode = obj;
            this.wheels.push(obj);
            this.frontWheels.push(obj);
          } else if (name.startsWith('Mitsubishi.Wheel.Ft.R') && !this.wheels.includes(obj)) {
            this.wheels.push(obj);
            this.frontWheels.push(obj);
          } else if (
            (name.startsWith('Mitsubishi.Wheel.Bk.L') || name.startsWith('Mitsubishi.Wheel.Bk.R')) &&
            !this.wheels.includes(obj)
          ) {
            if (name.startsWith('Mitsubishi.Wheel.Bk.L')) rearWheelNode = obj;
            this.wheels.push(obj);
          }
        });

        // Compute bounding box & normalize scale to 4.65m rally car length
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxHoriz = Math.max(size.x, size.z, 0.001);
        const targetLength = 4.65;
        const scale = targetLength / maxHoriz;

        const pivot = new THREE.Group();
        model.position.set(-center.x, -box.min.y, -center.z);
        pivot.add(model);
        pivot.scale.setScalar(scale);
        pivot.updateMatrixWorld(true);

        // Verify orientation so headlights face +Z (down the track)
        if (frontWheelNode && rearWheelNode) {
          const fPos = new THREE.Vector3();
          const rPos = new THREE.Vector3();
          (frontWheelNode as THREE.Object3D).getWorldPosition(fPos);
          (rearWheelNode as THREE.Object3D).getWorldPosition(rPos);
          const dx = fPos.x - rPos.x;
          const dz = fPos.z - rPos.z;
          if (Math.abs(dx) > Math.abs(dz)) {
            pivot.rotation.y = dx > 0 ? -Math.PI / 2 : Math.PI / 2;
          } else if (dz < 0) {
            pivot.rotation.y = Math.PI;
          }
        } else if (size.x > size.z) {
          pivot.rotation.y = Math.PI / 2;
        }

        this.modelContainer.remove(this.placeholder);
        this.modelContainer.add(pivot);
        this.modelLoaded = true;
      },
      undefined,
      (err) => {
        console.error('[RallyCar] Failed to load evo_rally_car.glb:', err);
      }
    );
  }

  public triggerImpactWobble(strength = 1.0): void {
    this.wobbleStrength = Math.min(1.5, Math.max(this.wobbleStrength, strength));
    this.wobbleTime = 0;
  }

  public repairChassis(): void {
    this.wobbleStrength = 0;
  }

  public updateVisuals(
    dt: number,
    speed: number,
    steerAngle: number,
    isBoosting: boolean,
    isBraking: boolean,
    isDrifting: boolean,
    health: number,
    overheated: boolean,
    shieldActive: boolean,
    grounded: boolean
  ): void {
    // Impact recoil body wobble
    if (this.wobbleStrength > 0.01) {
      this.wobbleTime += dt * 28;
      this.wobbleStrength = Math.max(0, this.wobbleStrength - dt * 2.8);
      this.modelContainer.rotation.z = Math.sin(this.wobbleTime) * 0.08 * this.wobbleStrength;
      this.modelContainer.rotation.x = Math.cos(this.wobbleTime * 0.8) * 0.05 * this.wobbleStrength;
    } else {
      this.modelContainer.rotation.z *= 0.85;
      this.modelContainer.rotation.x *= 0.85;
    }

    // Spin wheels proportionally to speed
    const wheelSpin = speed * dt * 2.2;
    for (const w of this.wheels) {
      w.rotation.x += wheelSpin;
    }
    for (const fw of this.frontWheels) {
      fw.rotation.y = steerAngle * 0.35;
    }

    // Brake light glow
    const brakeOpacity = isBraking ? 0.95 : 0.32;
    (this.brakeGlowL.material as THREE.SpriteMaterial).opacity = brakeOpacity;
    (this.brakeGlowR.material as THREE.SpriteMaterial).opacity = brakeOpacity;

    // Nitro exhaust flames
    this.nitroFlameL.visible = isBoosting;
    this.nitroFlameR.visible = isBoosting;
    if (isBoosting) {
      const flicker = 0.75 + Math.random() * 0.65;
      this.nitroFlameL.scale.set(1, 1, flicker);
      this.nitroFlameR.scale.set(1, 1, flicker);
    }

    // Shield pulse
    this.shieldMesh.visible = shieldActive;
    if (shieldActive) {
      this.shieldMesh.rotation.y += dt * 1.5;
    }

    // Volumetric soft desert dust rooster-tail behind rear tires
    if (grounded && Math.abs(speed) > 7) {
      this.dustTimer += dt;
      const interval = isDrifting ? 0.022 : 0.045;
      if (this.dustTimer >= interval) {
        this.dustTimer = 0;
        this.spawnSoftSprite(false, -0.85, isDrifting ? 1.5 : 1.0);
        this.spawnSoftSprite(false, 0.85, isDrifting ? 1.5 : 1.0);
      }
    }

    // Engine smoke when damaged or overheated
    if (health < 50 || overheated) {
      this.smokeTimer += dt;
      const interval = overheated ? 0.045 : 0.095;
      if (this.smokeTimer >= interval) {
        this.smokeTimer = 0;
        this.spawnSoftSprite(true, (Math.random() - 0.5) * 0.6, overheated ? 1.35 : 0.95);
      }
    }

    // Update soft sprites
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        (p.sprite.material as THREE.SpriteMaterial).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      p.sprite.position.addScaledVector(p.vel, dt);
      const s = THREE.MathUtils.lerp(p.startScale, p.endScale, t);
      p.sprite.scale.set(s, s, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = p.baseOpacity * (1 - t);
    }
  }

  private spawnSoftSprite(isSmoke: boolean, sideX: number, scaleMult: number): void {
    if (this.particles.length > 90) return;
    const mat = new THREE.SpriteMaterial({
      map: isSmoke ? this.smokeTex : this.dustTex,
      transparent: true,
      opacity: isSmoke ? 0.65 : 0.48,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);

    const localPos = isSmoke
      ? new THREE.Vector3(sideX, 1.15, 1.45)
      : new THREE.Vector3(sideX, 0.35, -1.95);
    localPos.applyMatrix4(this.root.matrixWorld);
    sprite.position.copy(localPos);

    const startScale = (isSmoke ? 0.85 : 1.1) * scaleMult;
    sprite.scale.set(startScale, startScale, 1);
    this.scene.add(sprite);

    this.particles.push({
      sprite,
      vel: new THREE.Vector3(
        (Math.random() - 0.5) * 2.8,
        isSmoke ? 3.8 + Math.random() * 2.0 : 1.4 + Math.random() * 1.8,
        (Math.random() - 0.5) * 2.2
      ),
      life: 0,
      maxLife: isSmoke ? 0.85 : 0.65,
      startScale,
      endScale: startScale * 3.1,
      baseOpacity: isSmoke ? 0.65 : 0.45,
    });
  }

  private createSoftCloudTexture(innerColor: string, outerColor: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.55, innerColor.replace(/[\d.]+\)$/, '0.35)'));
    grad.addColorStop(1, outerColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }
}
