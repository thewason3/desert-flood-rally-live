import * as THREE from 'three';

const FUNNEL_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uStrength;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec3 pos = position;
    float h = clamp(uv.y, 0.0, 1.0);
    // Natural turbulent bending vortex column
    pos.x += sin(uTime * 2.8 + h * 4.5) * (1.1 + h * 5.2) * uStrength;
    pos.z += cos(uTime * 2.3 + h * 4.0) * (1.1 + h * 4.8) * uStrength;
    // Slight organic width pulsation
    float pulse = 1.0 + sin(uTime * 6.0 - h * 14.0) * 0.06;
    pos.x *= pulse;
    pos.z *= pulse;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FUNNEL_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uAccentColor;
  varying vec2 vUv;
  varying vec3 vNormal;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    float n1 = noise(vec2(vUv.x * 16.0 - uTime * 3.8, vUv.y * 10.0 - uTime * 2.6));
    float n2 = noise(vec2(vUv.x * 32.0 - uTime * 6.2, vUv.y * 22.0 - uTime * 4.5));
    float cloud = n1 * 0.65 + n2 * 0.35;

    // Realistic gritty storm-gray & dusty earth brown funnel (NOT flat neon)
    vec3 earthDust = vec3(0.28, 0.22, 0.17);
    vec3 stormGray = vec3(0.16, 0.18, 0.22);
    vec3 sunlitRim = vec3(0.72, 0.56, 0.40);

    vec3 baseCol = mix(earthDust, stormGray, smoothstep(0.0, 0.45, vUv.y));
    baseCol = mix(baseCol, sunlitRim, smoothstep(0.45, 0.85, cloud) * 0.42);
    // Subtle tier storm-lightning core accent
    baseCol += uAccentColor * smoothstep(0.58, 0.92, cloud) * 0.32;

    float fresnel = pow(1.0 - abs(vNormal.z), 1.4);
    float alpha = (0.48 + cloud * 0.44) * (0.65 + fresnel * 0.35) * smoothstep(0.0, 0.05, vUv.y);
    gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.92));
  }
`;

interface DebrisPiece {
  mesh: THREE.Mesh;
  angle: number;
  height: number;
  radius: number;
  speed: number;
}

interface SkirtCloud {
  sprite: THREE.Sprite;
  angle: number;
  radius: number;
  speed: number;
  yOffset: number;
}

export class TornadoEntity {
  public readonly group: THREE.Group;
  public position = new THREE.Vector3();
  public username: string;
  public tier = 1;
  public life = 0;
  public maxLife = 14;
  public active = true;

  private readonly uniforms: {
    uTime: { value: number };
    uStrength: { value: number };
    uAccentColor: { value: THREE.Color };
  };
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly debris: DebrisPiece[] = [];
  private readonly skirtClouds: SkirtCloud[] = [];
  private labelSprite: THREE.Sprite;
  private readonly scene: THREE.Scene;
  private wanderPhase = Math.random() * Math.PI * 2;
  private captureCooldown = 0;

  constructor(scene: THREE.Scene, startPos: THREE.Vector3, username: string, tier = 1) {
    this.scene = scene;
    this.username = username;
    this.tier = tier;
    this.maxLife = tier >= 3 ? 17 : 13.5;
    this.position.copy(startPos);

    this.group = new THREE.Group();
    this.group.position.copy(startPos);

    this.uniforms = {
      uTime: { value: 0 },
      uStrength: { value: 0.75 + tier * 0.25 },
      uAccentColor: { value: this.getTierAccent(tier) },
    };

    // Main gritty swirling cloud funnel
    const outerGeo = new THREE.CylinderGeometry(16.0, 3.0, 62, 28, 22, true);
    outerGeo.translate(0, 31, 0);
    const outerMat = new THREE.ShaderMaterial({
      vertexShader: FUNNEL_VERTEX_SHADER,
      fragmentShader: FUNNEL_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.group.add(new THREE.Mesh(outerGeo, outerMat));

    // Dense dark dust core
    const innerGeo = new THREE.CylinderGeometry(7.8, 1.5, 58, 18, 14, true);
    innerGeo.translate(0, 29, 0);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x1a1715,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.group.add(new THREE.Mesh(innerGeo, innerMat));

    // Subtle glowing ground hazard boundary ring
    const ringGeo = new THREE.RingGeometry(5.5, 7.2, 36);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: this.getTierAccent(tier),
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, this.ringMat);
    ring.position.y = 0.28;
    this.group.add(ring);

    // Swirling volumetric ground dust skirt sprites
    const skirtTex = this.createDustSkirtTexture();
    for (let i = 0; i < 16; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: skirtTex,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        })
      );
      const scale = 9 + Math.random() * 6;
      sp.scale.set(scale, scale * 0.72, 1);
      this.group.add(sp);
      this.skirtClouds.push({
        sprite: sp,
        angle: (i / 16) * Math.PI * 2,
        radius: 3.5 + Math.random() * 5.5,
        speed: 2.6 + Math.random() * 1.8,
        yOffset: 2.5 + Math.random() * 4.5,
      });
    }

    // 38 tumbling realistic wood/metal debris pieces
    const plankGeo = new THREE.BoxGeometry(1.5, 0.14, 0.45);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.92 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x525860, roughness: 0.5, metalness: 0.65 });
    for (let i = 0; i < 38; i++) {
      const mesh = new THREE.Mesh(plankGeo, i % 3 === 0 ? metalMat : woodMat);
      this.group.add(mesh);
      this.debris.push({
        mesh,
        angle: Math.random() * Math.PI * 2,
        height: 1.5 + Math.random() * 34,
        radius: 4.0 + Math.random() * 11.0,
        speed: 4.5 + Math.random() * 5.2,
      });
    }

    this.labelSprite = this.createLabelSprite(`🌪️ @${username}`);
    this.labelSprite.position.set(0, 18, 0);
    this.group.add(this.labelSprite);

    this.applyScale();
    scene.add(this.group);
  }

  public upgrade(newUsername: string): void {
    this.tier = Math.min(3, this.tier + 1);
    this.username = newUsername;
    this.maxLife = Math.max(this.maxLife, this.life + 9);
    const col = this.getTierAccent(this.tier);
    this.uniforms.uAccentColor.value.copy(col);
    this.uniforms.uStrength.value = 0.75 + this.tier * 0.28;
    this.ringMat.color.copy(col);
    this.applyScale();

    this.group.remove(this.labelSprite);
    this.labelSprite = this.createLabelSprite(`🌪️ F${this.tier + 2} @${newUsername}`);
    this.labelSprite.position.set(0, 20, 0);
    this.group.add(this.labelSprite);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    trackCenterXFn: (z: number) => number,
    groundHeightFn: (x: number, z: number) => number
  ): { force: THREE.Vector3; captured: boolean; pushbackMeters: number } {
    this.life += dt;
    if (this.captureCooldown > 0) this.captureCooldown -= dt;

    if (this.life >= this.maxLife || this.position.z < playerPos.z - 80) {
      this.destroy();
      return { force: new THREE.Vector3(), captured: false, pushbackMeters: 0 };
    }

    this.uniforms.uTime.value += dt;
    this.wanderPhase += dt * (1.35 + this.tier * 0.3);

    const desiredZ = playerPos.z + 28 + Math.sin(this.wanderPhase * 0.6) * 16;
    const roadX = trackCenterXFn(this.position.z);
    const desiredX = roadX + Math.sin(this.wanderPhase) * 13.5;

    this.position.x += (desiredX - this.position.x) * Math.min(1, dt * 1.5);
    this.position.z += (desiredZ - this.position.z) * Math.min(1, dt * 1.05);
    this.position.y = groundHeightFn(this.position.x, this.position.z);
    this.group.position.copy(this.position);

    for (const c of this.skirtClouds) {
      c.angle += c.speed * dt;
      c.sprite.position.set(Math.cos(c.angle) * c.radius, c.yOffset, Math.sin(c.angle) * c.radius);
    }

    for (const d of this.debris) {
      d.angle += d.speed * dt;
      d.height += dt * 4.8;
      if (d.height > 36) d.height = 1.2;
      const r = d.radius * (0.45 + d.height / 24);
      d.mesh.position.set(Math.cos(d.angle) * r, d.height, Math.sin(d.angle) * r);
      d.mesh.rotation.set(d.angle * 1.4, d.angle, d.angle * 0.7);
    }

    const toTornado = new THREE.Vector3(this.position.x - playerPos.x, 0, this.position.z - playerPos.z);
    const dist = toTornado.length();
    const pullRadius = 22 + this.tier * 4.5;

    const force = new THREE.Vector3();
    let captured = false;
    let pushbackMeters = 0;

    if (dist < pullRadius && dist > 0.1) {
      const factor = 1 - dist / pullRadius;
      const dir = toTornado.clone().normalize();
      const tangent = new THREE.Vector3(-dir.z, 0, dir.x);
      const power = (24 + this.tier * 10) * factor * factor;

      force.addScaledVector(dir, power * dt);
      force.addScaledVector(tangent, power * 0.85 * dt);

      if (dist < 8.5 && this.captureCooldown <= 0) {
        captured = true;
        pushbackMeters = 140 + this.tier * 65;
        this.captureCooldown = 3.2;
      }
    }

    return { force, captured, pushbackMeters };
  }

  public destroy(): void {
    if (!this.active) return;
    this.active = false;
    this.scene.remove(this.group);
  }

  private applyScale(): void {
    const s = 0.88 + this.tier * 0.22;
    this.group.scale.set(s, 1, s);
  }

  private getTierAccent(tier: number): THREE.Color {
    if (tier >= 3) return new THREE.Color(0x38bdf8); // F5 storm cyan
    if (tier === 2) return new THREE.Color(0xdc2626); // Crimson rage
    return new THREE.Color(0xd97706); // Dusty amber-violet storm
  }

  private createDustSkirtTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(92, 74, 56, 0.85)');
    grad.addColorStop(0.5, 'rgba(72, 60, 48, 0.45)');
    grad.addColorStop(1, 'rgba(50, 44, 38, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  private createLabelSprite(text: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 104;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(16, 14, 480, 76, 18);
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 22), 256, 52);

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false })
    );
    sprite.scale.set(12, 2.5, 1);
    return sprite;
  }
}
