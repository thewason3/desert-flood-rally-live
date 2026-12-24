import * as THREE from 'three';

const FUNNEL_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float h = clamp(uv.y, 0.0, 1.0);
    // S-curve swaying funnel
    pos.x += sin(uTime * 3.2 + h * 5.0) * (1.2 + h * 4.5) * uStrength;
    pos.z += cos(uTime * 2.7 + h * 4.5) * (1.2 + h * 4.2) * uStrength;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FUNNEL_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float swirl = sin(vUv.x * 24.0 + vUv.y * 18.0 - uTime * 9.0) * 0.5 + 0.5;
    float bands = sin(vUv.y * 30.0 - uTime * 6.5) * 0.5 + 0.5;
    vec3 darkDust = vec3(0.11, 0.1, 0.14);
    vec3 col = mix(darkDust, uColor, swirl * 0.65 + bands * 0.25);
    float alpha = (0.35 + swirl * 0.42) * smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y) * 0.35);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface DebrisPiece {
  mesh: THREE.Mesh;
  angle: number;
  height: number;
  radius: number;
  speed: number;
}

export class TornadoEntity {
  public readonly group: THREE.Group;
  public position = new THREE.Vector3();
  public username: string;
  public tier = 1; // 1 = Violet, 2 = Crimson, 3 = F5 Cyan/Gold
  public life = 0;
  public maxLife = 13;
  public active = true;

  private readonly uniforms: {
    uTime: { value: number };
    uStrength: { value: number };
    uColor: { value: THREE.Color };
  };
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly debris: DebrisPiece[] = [];
  private readonly labelSprite: THREE.Sprite;
  private readonly scene: THREE.Scene;
  private wanderPhase = Math.random() * Math.PI * 2;
  private damageCooldown = 0;

  constructor(scene: THREE.Scene, startPos: THREE.Vector3, username: string, tier = 1) {
    this.scene = scene;
    this.username = username;
    this.tier = tier;
    this.maxLife = tier >= 3 ? 16 : 12.5;
    this.position.copy(startPos);

    this.group = new THREE.Group();
    this.group.position.copy(startPos);

    this.uniforms = {
      uTime: { value: 0 },
      uStrength: { value: 0.75 + tier * 0.25 },
      uColor: { value: this.getTierColor(tier) },
    };

    // Outer swirling funnel
    const outerGeo = new THREE.CylinderGeometry(13.5, 2.6, 56, 24, 18, true);
    outerGeo.translate(0, 28, 0);
    const outerMat = new THREE.ShaderMaterial({
      vertexShader: FUNNEL_VERTEX_SHADER,
      fragmentShader: FUNNEL_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const outerFunnel = new THREE.Mesh(outerGeo, outerMat);
    this.group.add(outerFunnel);

    // Inner darker core funnel
    const innerGeo = new THREE.CylinderGeometry(6.8, 1.3, 54, 16, 12, true);
    innerGeo.translate(0, 27, 0);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x17141f,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.group.add(new THREE.Mesh(innerGeo, innerMat));

    // Glowing ground vortex ring (iconic Too Close visual cue)
    const ringGeo = new THREE.RingGeometry(4.2, 9.2, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: this.getTierColor(tier),
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.position.y = 0.35;
    this.group.add(ring);

    // 28 orbiting debris pieces (planks, sheet metal, dust chunks)
    const plankGeo = new THREE.BoxGeometry(1.5, 0.16, 0.48);
    const debrisMat = new THREE.MeshStandardMaterial({ color: 0x5c4a3a, roughness: 0.85 });
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(plankGeo, debrisMat);
      this.group.add(mesh);
      this.debris.push({
        mesh,
        angle: Math.random() * Math.PI * 2,
        height: 1.5 + Math.random() * 28,
        radius: 3.5 + Math.random() * 9.5,
        speed: 4.5 + Math.random() * 5.0,
      });
    }

    // Floating 3D @username sprite
    this.labelSprite = this.createLabelSprite(`🌪️ @${username}`);
    this.labelSprite.position.set(0, 17, 0);
    this.group.add(this.labelSprite);

    this.applyScale();
    scene.add(this.group);
  }

  public upgrade(newUsername: string): void {
    this.tier = Math.min(3, this.tier + 1);
    this.username = newUsername;
    this.maxLife = Math.max(this.maxLife, this.life + 8);
    const col = this.getTierColor(this.tier);
    this.uniforms.uColor.value.copy(col);
    this.uniforms.uStrength.value = 0.75 + this.tier * 0.28;
    this.ringMat.color.copy(col);
    this.applyScale();

    this.group.remove(this.labelSprite);
    const updated = this.createLabelSprite(`🌪️ F${this.tier + 2} @${newUsername}`);
    updated.position.set(0, 19, 0);
    this.group.add(updated);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    trackCenterXFn: (z: number) => number,
    groundHeightFn: (x: number, z: number) => number
  ): { force: THREE.Vector3; damage: number; spin: number } {
    this.life += dt;
    if (this.damageCooldown > 0) this.damageCooldown -= dt;

    if (this.life >= this.maxLife || this.position.z < playerPos.z - 75) {
      this.destroy();
      return { force: new THREE.Vector3(), damage: 0, spin: 0 };
    }

    this.uniforms.uTime.value += dt;
    this.wanderPhase += dt * (1.5 + this.tier * 0.35);

    // Sweeps across the rally road ahead of the player
    const desiredZ = playerPos.z + 24 + Math.sin(this.wanderPhase * 0.6) * 16;
    const roadX = trackCenterXFn(this.position.z);
    const desiredX = roadX + Math.sin(this.wanderPhase) * 14;

    this.position.x += (desiredX - this.position.x) * Math.min(1, dt * 1.6);
    this.position.z += (desiredZ - this.position.z) * Math.min(1, dt * 1.15);
    this.position.y = groundHeightFn(this.position.x, this.position.z);

    this.group.position.copy(this.position);

    // Orbit debris
    for (const d of this.debris) {
      d.angle += d.speed * dt;
      d.height += dt * 4.5;
      if (d.height > 32) d.height = 1.2;
      const r = d.radius * (0.45 + d.height / 24);
      d.mesh.position.set(Math.cos(d.angle) * r, d.height, Math.sin(d.angle) * r);
      d.mesh.rotation.set(d.angle * 1.4, d.angle, d.angle * 0.7);
    }

    // Physical radial suction + tangential swirl + upward lift on player car
    const toTornado = new THREE.Vector3(
      this.position.x - playerPos.x,
      0,
      this.position.z - playerPos.z
    );
    const dist = toTornado.length();
    const pullRadius = 21 + this.tier * 4.5;

    const force = new THREE.Vector3();
    let damage = 0;
    let spin = 0;

    if (dist < pullRadius && dist > 0.1) {
      const factor = 1 - dist / pullRadius;
      const dir = toTornado.clone().normalize();
      const tangent = new THREE.Vector3(-dir.z, 0, dir.x);
      const power = (26 + this.tier * 11) * factor * factor;

      force.addScaledVector(dir, power * dt);
      force.addScaledVector(tangent, power * 0.9 * dt);

      if (dist < 10.5) {
        force.y += (18 + this.tier * 7) * factor * dt;
        spin = (2.2 + this.tier * 0.8) * factor * dt;
        if (this.damageCooldown <= 0) {
          damage = 8 + this.tier * 4;
          this.damageCooldown = 0.85;
        }
      }
    }

    return { force, damage, spin };
  }

  public destroy(): void {
    if (!this.active) return;
    this.active = false;
    this.scene.remove(this.group);
  }

  private applyScale(): void {
    const s = 0.85 + this.tier * 0.22;
    this.group.scale.set(s, 1, s);
  }

  private getTierColor(tier: number): THREE.Color {
    if (tier >= 3) return new THREE.Color(0x22d3ee); // F5 electric cyan
    if (tier === 2) return new THREE.Color(0xef4444); // Crimson rage
    return new THREE.Color(0xa855f7); // Storm violet
  }

  private createLabelSprite(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 112;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(12, 14, 488, 84, 20);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 38px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 22), 256, 56);

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false })
    );
    sprite.scale.set(13, 2.8, 1);
    return sprite;
  }
}
