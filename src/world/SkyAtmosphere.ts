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
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 6; i++) {
      v += a * noise(p);
      p = rot * p * 2.03;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDirection);
    float h = clamp(dir.y, 0.0, 1.0);

    // Realistic storm-chaser gradient: dusty amber break at horizon -> slate-steel thunderhead above
    vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));
    sky = mix(sky, uTopColor, smoothstep(0.18, 0.72, h));

    // Detailed billowing storm deck
    vec2 cloudUv = dir.xz / (max(dir.y, 0.06) + 0.14) * 1.15 + vec2(uTime * 0.018, -uTime * 0.032);
    float cloud = fbm(cloudUv * 2.0);
    float detail = fbm(cloudUv * 5.2 + vec2(cloud * 1.3));
    float density = smoothstep(0.32, 0.74, cloud * 0.72 + detail * 0.28);

    float stormDeck = smoothstep(0.03, 0.42, h);
    vec3 darkThunderhead = mix(vec3(0.11, 0.14, 0.19), vec3(0.24, 0.07, 0.06), uApocalypse);
    vec3 warmUnderside = mix(vec3(0.88, 0.62, 0.36), vec3(0.95, 0.28, 0.16), uApocalypse);

    sky = mix(sky, darkThunderhead, density * stormDeck * 0.86);
    float rim = smoothstep(0.38, 0.58, cloud) * (1.0 - smoothstep(0.05, 0.34, h));
    sky += warmUnderside * rim * 0.32;

    // Low golden-hour sun break
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    sky += vec3(0.98, 0.72, 0.42) * pow(sunAmt, 10.0) * 0.45;
    sky += vec3(1.0, 0.94, 0.82) * pow(sunAmt, 120.0) * 0.85;

    // Atmospheric dusty haze near ground
    sky = mix(sky, uHorizonColor * 0.92, pow(1.0 - h, 6.0) * 0.55);

    // Apocalypse crimson storm overlay
    sky = mix(sky, sky * vec3(1.25, 0.58, 0.52) + vec3(0.14, 0.02, 0.02), uApocalypse * 0.55);

    // Lightning flash
    sky += vec3(0.85, 0.92, 1.0) * uFlash * 0.75;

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

  // Desaturated, realistic storm-chaser palette (Too Close aesthetic)
  private targetTop = new THREE.Color(0x1e2938);
  private targetMid = new THREE.Color(0x4a5564);
  private targetHorizon = new THREE.Color(0xdba067);
  private targetFog = new THREE.Color(0xb39476);
  private targetFogDensity = 0.0017;
  private flashIntensity = 0;
  private apocalypseIntensity = 0;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.uniforms = {
      uTopColor: { value: this.targetTop.clone() },
      uMidColor: { value: this.targetMid.clone() },
      uHorizonColor: { value: this.targetHorizon.clone() },
      uSunDir: { value: new THREE.Vector3(0.62, 0.19, 0.76).normalize() },
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uApocalypse: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(560, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(this.skyMesh);

    // Generate realistic IBL Environment Map for metallic paint & glass reflections
    this.bakeEnvironmentIBL(scene, renderer);

    this.fog = new THREE.FogExp2(0xb39476, 0.0017);
    scene.fog = this.fog;

    this.hemiLight = new THREE.HemisphereLight(0xd9c3a9, 0x45382c, 0.95);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffd4a3, 2.65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const d = 58;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);
  }

  private bakeEnvironmentIBL(scene: THREE.Scene, renderer: THREE.WebGLRenderer): void {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();

      // Simple sunlit storm dome for metallic reflections
      const envDome = new THREE.Mesh(
        new THREE.SphereGeometry(20, 24, 16),
        new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader: `
            varying vec3 vDir;
            void main() {
              vDir = normalize(position);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            varying vec3 vDir;
            void main() {
              float y = vDir.y;
              vec3 ground = vec3(0.32, 0.24, 0.17);
              vec3 horizon = vec3(0.95, 0.72, 0.45);
              vec3 zenith = vec3(0.20, 0.28, 0.38);
              vec3 col = y < 0.0 ? mix(horizon, ground, smoothstep(0.0, -0.4, y))
                                 : mix(horizon, zenith, smoothstep(0.0, 0.65, y));
              float sun = max(dot(normalize(vDir), normalize(vec3(0.6, 0.25, 0.75))), 0.0);
              col += vec3(1.0, 0.9, 0.7) * pow(sun, 16.0) * 1.4;
              gl_FragColor = vec4(col, 1.0);
            }
          `,
        })
      );
      envScene.add(envDome);
      const envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      pmrem.dispose();
    } catch {
      // Fallback if PMREM unavailable
    }
  }

  public triggerFlash(amount = 1.0): void {
    this.flashIntensity = Math.max(this.flashIntensity, amount);
  }

  public setApocalypse(active: boolean): void {
    this.apocalypseIntensity = active ? 1 : 0;
  }

  public setBiome(biome: BiomeDef): void {
    // Keep sky realistic & desaturated across biomes
    this.targetTop.setHex(biome.skyTopColor).lerp(new THREE.Color(0x1f2b3a), 0.35);
    this.targetMid.setHex(biome.skyMidColor).lerp(new THREE.Color(0x4c5664), 0.4);
    this.targetHorizon.setHex(biome.skyHorizonColor).lerp(new THREE.Color(0xdba56e), 0.35);
    this.targetFog.setHex(biome.fogColor).lerp(new THREE.Color(0xb89c80), 0.35);
    this.targetFogDensity = Math.min(0.0021, biome.fogDensity * 0.78);
  }

  public update(dt: number, playerPos: THREE.Vector3): void {
    this.uniforms.uTime.value += dt;
    this.flashIntensity = Math.max(0, this.flashIntensity - dt * 3.8);
    this.uniforms.uFlash.value = this.flashIntensity;

    const currentApoc = this.uniforms.uApocalypse.value;
    this.uniforms.uApocalypse.value += (this.apocalypseIntensity - currentApoc) * Math.min(1, dt * 2.0);

    const lerpAmt = Math.min(1, dt * 1.2);
    this.uniforms.uTopColor.value.lerp(this.targetTop, lerpAmt);
    this.uniforms.uMidColor.value.lerp(this.targetMid, lerpAmt);
    this.uniforms.uHorizonColor.value.lerp(this.targetHorizon, lerpAmt);

    this.fog.color.lerp(this.targetFog, lerpAmt);
    if (this.uniforms.uApocalypse.value > 0.05) {
      this.fog.color.lerp(new THREE.Color(0x61241c), this.uniforms.uApocalypse.value * 0.4);
    }
    this.fog.density += (this.targetFogDensity - this.fog.density) * lerpAmt;

    this.skyMesh.position.set(playerPos.x, 0, playerPos.z);
    this.sunLight.position.set(playerPos.x + 62, playerPos.y + 32, playerPos.z + 72);
    this.sunLight.target.position.set(playerPos.x, playerPos.y, playerPos.z + 18);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.intensity = 2.65 + this.flashIntensity * 3.0;
  }
}
