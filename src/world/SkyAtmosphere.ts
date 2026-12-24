import * as THREE from 'three';
import type { BiomeDef } from '../types/events';

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDirection;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDirection = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 uTopColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uFlash;
  uniform float uApocalypse;
  varying vec3 vWorldDirection;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDirection);
    float h = clamp(dir.y, 0.0, 1.0);

    vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
    sky = mix(sky, uTopColor, smoothstep(0.22, 0.78, h));

    // Dramatic moving storm cloud deck
    vec2 cloudUv = dir.xz / (max(dir.y, 0.08) + 0.15) * 1.4 + vec2(uTime * 0.025, -uTime * 0.04);
    float cloud = fbm(cloudUv * 2.2);
    float stormMask = smoothstep(0.04, 0.55, h);
    vec3 cloudDark = mix(vec3(0.07, 0.08, 0.13), vec3(0.22, 0.04, 0.05), uApocalypse);
    vec3 cloudRim = mix(vec3(1.0, 0.58, 0.25), vec3(1.0, 0.2, 0.12), uApocalypse);

    sky = mix(sky, cloudDark, smoothstep(0.36, 0.76, cloud) * stormMask * 0.78);
    sky += cloudRim * smoothstep(0.42, 0.62, cloud) * (1.0 - smoothstep(0.05, 0.35, h)) * 0.38;

    // Low golden-hour sun glow breaking through storm
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    sky += vec3(1.0, 0.68, 0.34) * pow(sunAmt, 14.0) * 0.65;
    sky += vec3(1.0, 0.92, 0.75) * pow(sunAmt, 140.0) * 1.1;

    // Apocalypse crimson tint
    sky = mix(sky, sky * vec3(1.35, 0.5, 0.45) + vec3(0.18, 0.02, 0.02), uApocalypse * 0.65);

    // Lightning flash illumination
    sky += vec3(0.85, 0.92, 1.0) * uFlash * 0.85;

    gl_FragColor = vec4(sky, 1.0);
  }
`;

export class SkyAtmosphere {
  public readonly skyMesh: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fog: THREE.FogExp2;

  private readonly uniforms: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uFlash: { value: number };
    uApocalypse: { value: number };
  };

  private targetTop = new THREE.Color(0x161b2e);
  private targetMid = new THREE.Color(0x3b2c42);
  private targetHorizon = new THREE.Color(0xe6843c);
  private targetFog = new THREE.Color(0xc27b48);
  private targetFogDensity = 0.0022;
  private flashIntensity = 0;
  private apocalypseIntensity = 0;

  constructor(scene: THREE.Scene) {
    this.uniforms = {
      uTopColor: { value: this.targetTop.clone() },
      uMidColor: { value: this.targetMid.clone() },
      uHorizonColor: { value: this.targetHorizon.clone() },
      uSunDir: { value: new THREE.Vector3(0.55, 0.22, 0.8).normalize() },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uApocalypse: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(520, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(this.skyMesh);

    this.fog = new THREE.FogExp2(0xc27b48, 0.0022);
    scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight(0xffb878, 0x3b291e, 0.85);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffbe7a, 2.35);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 210;
    const d = 65;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
  }

  public triggerFlash(amount = 1.0): void {
    this.flashIntensity = Math.max(this.flashIntensity, amount);
  }

  public setApocalypse(active: boolean): void {
    this.apocalypseIntensity = active ? 1 : 0;
  }

  public setBiome(biome: BiomeDef): void {
    this.targetTop.setHex(biome.skyTopColor);
    this.targetMid.setHex(biome.skyMidColor);
    this.targetHorizon.setHex(biome.skyHorizonColor);
    this.targetFog.setHex(biome.fogColor);
    this.targetFogDensity = biome.fogDensity;
  }

  public update(dt: number, playerPos: THREE.Vector3): void {
    this.uniforms.uTime.value += dt;
    this.flashIntensity = Math.max(0, this.flashIntensity - dt * 3.6);
    this.uniforms.uFlash.value = this.flashIntensity;

    const currentApoc = this.uniforms.uApocalypse.value;
    this.uniforms.uApocalypse.value += (this.apocalypseIntensity - currentApoc) * Math.min(1, dt * 2.0);

    const lerpAmt = Math.min(1, dt * 1.4);
    this.uniforms.uTopColor.value.lerp(this.targetTop, lerpAmt);
    this.uniforms.uMidColor.value.lerp(this.targetMid, lerpAmt);
    this.uniforms.uHorizonColor.value.lerp(this.targetHorizon, lerpAmt);

    this.fog.color.lerp(this.targetFog, lerpAmt);
    if (this.uniforms.uApocalypse.value > 0.05) {
      this.fog.color.lerp(new THREE.Color(0x6b1714), this.uniforms.uApocalypse.value * 0.45);
    }
    this.fog.density += (this.targetFogDensity - this.fog.density) * lerpAmt;

    // Follow player so skybox & shadows stay crisp over the 10 km track
    this.skyMesh.position.set(playerPos.x, 0, playerPos.z);
    this.sunLight.position.set(playerPos.x + 55, playerPos.y + 38, playerPos.z + 65);
    this.sunLight.target.position.set(playerPos.x, playerPos.y, playerPos.z + 18);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.intensity = 2.35 + this.flashIntensity * 3.2;
  }
}
