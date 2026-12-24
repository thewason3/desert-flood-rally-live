import * as THREE from 'three';

const FLOOD_VERTEX_SHADER = `
  uniform float uTime;
  uniform float uSurge;
  varying vec2 vUv;
  varying float vCrest;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Towering curling tsunami crest profile
    float h = clamp(uv.y, 0.0, 1.0);
    float waveCurl = sin(h * 3.14159) * 7.5 + pow(h, 2.0) * 6.0;
    float turbulence =
      sin(pos.x * 0.09 + uTime * 3.2) * 2.4 +
      cos(pos.x * 0.21 - uTime * 4.5 + h * 5.0) * 1.4;

    pos.z += waveCurl + turbulence * (0.4 + h * 0.8);
    pos.y += sin(pos.x * 0.06 + uTime * 2.6) * (1.8 + uSurge * 2.5) * h;

    vCrest = smoothstep(0.62, 0.98, h) + clamp(turbulence * 0.12, 0.0, 0.3);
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
    float n1 = noise(vec2(uv.x * 18.0 + uTime * 0.6, uv.y * 8.0 - uTime * 2.2));
    float n2 = noise(vec2(uv.x * 36.0 - uTime * 1.2, uv.y * 16.0 - uTime * 3.4));
    float foamNoise = n1 * 0.6 + n2 * 0.4;

    vec3 muddyBase = vec3(0.08, 0.17, 0.21);
    vec3 deepTeal = vec3(0.05, 0.27, 0.34);
    vec3 surgeTint = vec3(0.12, 0.45, 0.56);
    vec3 foamColor = vec3(0.84, 0.91, 0.94);

    vec3 col = mix(muddyBase, deepTeal, uv.y);
    col = mix(col, surgeTint, uSurge * 0.45);

    // Churning whitewater foam at base & crest
    float baseFoam = (1.0 - smoothstep(0.0, 0.22, uv.y)) * smoothstep(0.32, 0.72, foamNoise);
    float topFoam = smoothstep(0.55, 0.95, vCrest) * smoothstep(0.25, 0.75, foamNoise);
    float streaks = smoothstep(0.68, 0.9, foamNoise) * 0.4;

    col = mix(col, foamColor, clamp(baseFoam + topFoam + streaks, 0.0, 0.95));
    gl_FragColor = vec4(col, 0.96);
  }
`;

export class FloodWall {
  public readonly group: THREE.Group;
  public z = -85;
  public currentSpeed = 35;
  public surgeTimer = 0;

  private readonly uniforms: {
    uTime: { value: number };
    uSurge: { value: number };
  };
  private readonly sprayPoints: THREE.Points;
  private readonly sprayPositions: Float32Array;

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();

    this.uniforms = {
      uTime: { value: 0 },
      uSurge: { value: 0 },
    };

    const wallGeo = new THREE.PlaneGeometry(180, 42, 48, 22);
    const wallMat = new THREE.ShaderMaterial({
      vertexShader: FLOOD_VERTEX_SHADER,
      fragmentShader: FLOOD_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      transparent: true,
      side: THREE.DoubleSide,
    });

    const wallMesh = new THREE.Mesh(wallGeo, wallMat);
    wallMesh.position.y = 18;
    this.group.add(wallMesh);

    // Trailing dark water plane behind the wall
    const trailingWater = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 140),
      new THREE.MeshStandardMaterial({
        color: 0x0d2b36,
        roughness: 0.2,
        metalness: 0.35,
      })
    );
    trailingWater.rotation.x = -Math.PI / 2;
    trailingWater.position.set(0, 3.2, -70);
    this.group.add(trailingWater);

    // Spray & mist particles along wave base
    const sprayCount = 120;
    this.sprayPositions = new Float32Array(sprayCount * 3);
    for (let i = 0; i < sprayCount; i++) {
      this.sprayPositions[i * 3] = (Math.random() - 0.5) * 140;
      this.sprayPositions[i * 3 + 1] = Math.random() * 24;
      this.sprayPositions[i * 3 + 2] = Math.random() * 14;
    }
    const sprayGeo = new THREE.BufferGeometry();
    sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPositions, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: 0xd9edf2,
      size: 2.2,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(sprayGeo, sprayMat);
    this.group.add(this.sprayPoints);

    scene.add(this.group);
  }

  public reset(): void {
    this.z = -85;
    this.surgeTimer = 0;
    this.currentSpeed = 35;
    this.group.position.set(0, 0, this.z);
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
      // Gentle rubber-banding so tension stays alive without cheating
      targetSpeed = Math.max(targetSpeed, rubberBandSpeed);
    }
    if (isSurging) {
      targetSpeed += 12.5;
    }

    this.currentSpeed += (targetSpeed - this.currentSpeed) * Math.min(1, dt * 2.5);
    this.z += this.currentSpeed * dt;

    this.group.position.set(playerX, 0, this.z);

    // Animate spray particles
    for (let i = 0; i < this.sprayPositions.length; i += 3) {
      this.sprayPositions[i + 1] += dt * (7 + (i % 5));
      this.sprayPositions[i + 2] += dt * 9;
      if (this.sprayPositions[i + 1] > 28 || this.sprayPositions[i + 2] > 18) {
        this.sprayPositions[i] = (Math.random() - 0.5) * 140;
        this.sprayPositions[i + 1] = Math.random() * 5;
        this.sprayPositions[i + 2] = Math.random() * 5;
      }
    }
    this.sprayPoints.geometry.attributes.position.needsUpdate = true;
  }
}
