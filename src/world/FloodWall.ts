import * as THREE from 'three';

const FLOOD_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uSurge;
  varying vec2 vUv;
  varying float vCrest;

  void main() {
    vUv = uv;
    vec3 pos = position;

    float h = clamp(uv.y, 0.0, 1.0);
    float waveCurl = sin(h * 3.14159) * 8.5 + pow(h, 2.1) * 7.5;
    float turbulence =
      sin(pos.x * 0.08 + uTime * 3.2) * 2.6 +
      cos(pos.x * 0.19 - uTime * 4.4 + h * 5.0) * 1.6;

    pos.z += waveCurl + turbulence * (0.4 + h * 0.85);
    pos.y += sin(pos.x * 0.055 + uTime * 2.5) * (2.0 + uSurge * 2.8) * h;

    vCrest = smoothstep(0.58, 0.98, h) + clamp(turbulence * 0.12, 0.0, 0.3);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FLOOD_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uSurge;
  varying vec2 vUv;
  varying float vCrest;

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
    vec2 uv = vUv;
    float n1 = noise(vec2(uv.x * 20.0 + uTime * 0.65, uv.y * 9.0 - uTime * 2.4));
    float n2 = noise(vec2(uv.x * 42.0 - uTime * 1.3, uv.y * 18.0 - uTime * 3.8));
    float foamNoise = n1 * 0.58 + n2 * 0.42;

    // Realistic muddy desert flash-flood torrent (dark silty brown-teal + churning whitewater)
    vec3 muddyBase = vec3(0.14, 0.13, 0.11);
    vec3 deepTorrent = vec3(0.07, 0.19, 0.22);
    vec3 surgeTint = vec3(0.10, 0.30, 0.36);
    vec3 foamColor = vec3(0.84, 0.87, 0.88);

    vec3 col = mix(muddyBase, deepTorrent, smoothstep(0.05, 0.75, uv.y));
    col = mix(col, surgeTint, uSurge * 0.45);

    float baseFoam = (1.0 - smoothstep(0.0, 0.25, uv.y)) * smoothstep(0.28, 0.68, foamNoise);
    float topFoam = smoothstep(0.52, 0.94, vCrest) * smoothstep(0.22, 0.72, foamNoise);
    float streaks = smoothstep(0.66, 0.88, foamNoise) * 0.45;

    col = mix(col, foamColor, clamp(baseFoam + topFoam + streaks, 0.0, 0.95));
    gl_FragColor = vec4(col, 0.97);
  }
`;

export class FloodWall {
  public readonly group: THREE.Group;
  public z = -85;
  public currentSpeed = 34;
  public surgeTimer = 0;

  private readonly uniforms: {
    uTime: { value: number };
    uSurge: { value: number };
  };
  private readonly mistSprites: Array<{ sprite: THREE.Sprite; baseX: number; phase: number }> = [];

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();

    this.uniforms = {
      uTime: { value: 0 },
      uSurge: { value: 0 },
    };

    const wallGeo = new THREE.PlaneGeometry(190, 44, 52, 24);
    const wallMat = new THREE.ShaderMaterial({
      vertexShader: FLOOD_VERTEX_SHADER,
      fragmentShader: FLOOD_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      transparent: true,
      side: THREE.DoubleSide,
    });

    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.position.y = 19;
    this.group.add(wallMesh);

    const trailingWater = new THREE.Mesh(
      new THREE.PlaneGeometry(210, 150),
      new THREE.MeshStandardMaterial({
        color: 0x12262b,
        roughness: 0.18,
        metalness: 0.42,
      })
    );
    trailingWater.rotation.x = -Math.PI / 2;
    trailingWater.position.set(0, 3.5, -75);
    this.group.add(trailingWater);

    // Volumetric mist sprites rolling along the base of the flash flood
    const mistTex = this.createMistTexture();
    for (let i = 0; i < 20; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: mistTex,
          transparent: true,
          opacity: 0.46,
          depthWrite: false,
        })
      );
      const baseX = ((i / 19) - 0.5) * 145;
      const scale = 18 + (i % 4) * 5;
      sp.scale.set(scale, scale * 0.65, 1);
      sp.position.set(baseX, 6, 8);
      this.group.add(sp);
      this.mistSprites.push({ sprite: sp, baseX, phase: i * 1.1 });
    }

    scene.add(this.group);
  }

  public reset(behindZ = 14): void {
    this.z = behindZ - 90;
    this.surgeTimer = 0;
    this.currentSpeed = 34;
    this.group.position.set(0, 0, this.z);
  }

  public setBehindPlayer(playerZ: number, gapMeters = 80): void {
    this.z = playerZ - gapMeters;
    this.surgeTimer = 0;
  }

  public triggerSurge(durationSec: number): void {
    this.surgeTimer = Math.max(this.surgeTimer, durationSec);
  }

  public bumpForward(meters: number): void {
    this.z += meters;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    trackLength: number,
    baseSpeed: number,
    maxSpeed: number,
    rubberBandSpeed: number
  ): void {
    this.uniforms.uTime.value += dt;

    if (this.surgeTimer > 0) {
      this.surgeTimer = Math.max(0, this.surgeTimer - dt);
    }
    const isSurging = this.surgeTimer > 0;
    this.uniforms.uSurge.value += ((isSurging ? 1 : 0) - this.uniforms.uSurge.value) * Math.min(1, dt * 3);

    const progress = Math.max(0, Math.min(1, playerZ / trackLength));
    let targetSpeed = THREE.MathUtils.lerp(baseSpeed, maxSpeed, progress);

    const gap = playerZ - this.z;
    if (gap > 145) {
      targetSpeed = Math.max(targetSpeed, rubberBandSpeed);
    }
    if (isSurging) {
      targetSpeed += 12.0;
    }

    this.currentSpeed += (targetSpeed - this.currentSpeed) * Math.min(1, dt * 2.5);
    this.z += this.currentSpeed * dt;
    this.group.position.set(playerX, 0, this.z);

    const t = this.uniforms.uTime.value;
    for (const m of this.mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(t * 1.3 + m.phase) * 4;
      m.sprite.position.y = 6.5 + Math.cos(t * 2.1 + m.phase) * 2.4;
      m.sprite.position.z = 8 + Math.sin(t * 1.7 + m.phase) * 3;
    }
  }

  private createMistTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(215, 228, 232, 0.78)');
    grad.addColorStop(0.55, 'rgba(180, 200, 206, 0.35)');
    grad.addColorStop(1, 'rgba(160, 180, 190, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }
}
