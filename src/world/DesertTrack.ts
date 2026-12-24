import * as THREE from 'three';
import { getBiomeForZ } from '../config/gameConfig';

const CHUNK_LENGTH = 80;
const CHUNK_WIDTH = 170;
const SEGMENTS_X = 34;
const SEGMENTS_Z = 20;
const CHUNKS_BEHIND = 3;
const CHUNKS_AHEAD = 11;

interface TerrainChunk {
  index: number;
  mesh: THREE.Mesh;
  propsGroup: THREE.Group;
}

export class DesertTrack {
  private readonly scene: THREE.Scene;
  private trackLength: number;
  private chunks = new Map<number, TerrainChunk>();
  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly poleMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.92 });
  private readonly rockMat = new THREE.MeshStandardMaterial({ color: 0x8f5d3e, roughness: 0.95, flatShading: true });
  private readonly shrubMat = new THREE.MeshStandardMaterial({ color: 0x566335, roughness: 0.9, flatShading: true });
  private readonly rampMat: THREE.MeshStandardMaterial;
  private readonly finishGate: THREE.Group;

  private readonly poleGeo = new THREE.CylinderGeometry(0.16, 0.22, 8.5, 6);
  private readonly crossbarGeo = new THREE.BoxGeometry(2.4, 0.18, 0.18);
  private readonly rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
  private readonly shrubGeo = new THREE.DodecahedronGeometry(0.9, 0);
  private readonly rampGeo = new THREE.BoxGeometry(7.5, 1.8, 12);

  constructor(scene: THREE.Scene, trackLength: number) {
    this.scene = scene;
    this.trackLength = trackLength;

    const desertTex = this.createDesertTexture();
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: desertTex,
      roughness: 0.92,
      metalness: 0.04,
    });

    this.rampMat = new THREE.MeshStandardMaterial({
      map: this.createHazardTexture(),
      roughness: 0.7,
      metalness: 0.2,
    });

    this.finishGate = this.createFinishGate();
    this.positionFinishGate();
    this.scene.add(this.finishGate);
  }

  public setTrackLength(length: number): void {
    this.trackLength = length;
    this.positionFinishGate();
    this.clearChunks();
  }

  public getTrackLength(): number {
    return this.trackLength;
  }

  public getTrackCenterX(z: number): number {
    const biome = getBiomeForZ(z, this.trackLength);
    const amp = biome.curveAmplitude;
    return (
      Math.sin(z * 0.0042) * amp +
      Math.sin(z * 0.0115 + 1.3) * (amp * 0.36) +
      Math.cos(z * 0.0019) * 10
    );
  }

  public getRoadHalfWidth(z: number): number {
    return getBiomeForZ(z, this.trackLength).roadWidth * 0.5;
  }

  public getGroundHeight(x: number, z: number): number {
    const biome = getBiomeForZ(z, this.trackLength);
    const centerX = this.getTrackCenterX(z);
    const distFromCenter = Math.abs(x - centerX);
    const roadHalf = biome.roadWidth * 0.5;

    // Gentle rally roller undulations along Z
    const baseRoller =
      Math.sin(z * 0.016) * (biome.duneHeight * 0.55) +
      Math.cos(z * 0.039) * (biome.duneHeight * 0.25);

    // Side dunes outside the road
    const offRoadFactor = THREE.MathUtils.smoothstep(distFromCenter, roadHalf * 0.85, roadHalf + 26);
    const duneNoise =
      (Math.sin(x * 0.065 + z * 0.028) * 3.1 + Math.cos(x * 0.11 - z * 0.04) * 1.9) *
      (biome.isSaltFlat ? 0.3 : 1.0);

    let height = baseRoller + offRoadFactor * (2.6 + duneNoise);

    // Canyon walls in Red Canyon & Ark Crater
    if (biome.canyonWalls) {
      const wallFactor = THREE.MathUtils.smoothstep(distFromCenter, roadHalf + 10, roadHalf + 34);
      height += wallFactor * (17 + Math.sin(z * 0.07 + x * 0.05) * 4.5);
    }

    // Periodic rally jump ramps on track every 420m
    const rampPeriod = 420;
    const localZ = ((z % rampPeriod) + rampPeriod) % rampPeriod;
    if (z > 240 && z < this.trackLength - 200 && localZ > 200 && localZ < 214 && distFromCenter < 4.5) {
      const t = (localZ - 200) / 14;
      height += Math.sin(t * Math.PI) * 2.1;
    }

    return height;
  }

  public getGroundNormal(x: number, z: number): THREE.Vector3 {
    const eps = 0.8;
    const hL = this.getGroundHeight(x - eps, z);
    const hR = this.getGroundHeight(x + eps, z);
    const hD = this.getGroundHeight(x, z - eps);
    const hU = this.getGroundHeight(x, z + eps);
    return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public update(playerZ: number): void {
    const currentChunk = Math.floor(playerZ / CHUNK_LENGTH);
    const minChunk = currentChunk - CHUNKS_BEHIND;
    const maxChunk = currentChunk + CHUNKS_AHEAD;

    // Recycle out-of-range chunks
    for (const [idx, chunk] of this.chunks.entries()) {
      if (idx < minChunk || idx > maxChunk) {
        this.scene.remove(chunk.mesh);
        this.scene.remove(chunk.propsGroup);
        chunk.mesh.geometry.dispose();
        this.chunks.delete(idx);
      }
    }

    // Build needed chunks
    for (let idx = minChunk; idx <= maxChunk; idx++) {
      if (!this.chunks.has(idx)) {
        const chunk = this.createChunk(idx);
        this.chunks.set(idx, chunk);
        this.scene.add(chunk.mesh);
        this.scene.add(chunk.propsGroup);
      }
    }
  }

  public clearChunks(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.mesh);
      this.scene.remove(chunk.propsGroup);
      chunk.mesh.geometry.dispose();
    }
    this.chunks.clear();
  }

  private createChunk(chunkIndex: number): TerrainChunk {
    const zStart = chunkIndex * CHUNK_LENGTH;
    const centerZ = zStart + CHUNK_LENGTH * 0.5;
    const baseCenterX = this.getTrackCenterX(centerZ);

    const geo = new THREE.PlaneGeometry(CHUNK_WIDTH, CHUNK_LENGTH, SEGMENTS_X, SEGMENTS_Z);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tempColor = new THREE.Color();
    const roadColor = new THREE.Color();
    const sandColor = new THREE.Color();
    const lineColor = new THREE.Color(0xead7a7);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = baseCenterX + lx;
      const wz = centerZ + lz;
      const wy = this.getGroundHeight(wx, wz);

      pos.setXYZ(i, wx, wy, wz);

      const biome = getBiomeForZ(wz, this.trackLength);
      roadColor.setHex(biome.roadColor);
      sandColor.setHex(biome.sandColor);

      const trackX = this.getTrackCenterX(wz);
      const dist = Math.abs(wx - trackX);
      const roadHalf = biome.roadWidth * 0.5;

      const roadBlend = 1.0 - THREE.MathUtils.smoothstep(dist, roadHalf * 0.72, roadHalf * 1.15);
      tempColor.copy(sandColor).lerp(roadColor, roadBlend);

      // Subtle dashed center/shoulder markers on asphalt & desert track
      if (dist > roadHalf * 0.82 && dist < roadHalf * 0.98) {
        tempColor.lerp(lineColor, 0.25);
      } else if (biome.isAsphalt && dist < 0.85 && Math.floor(wz / 8) % 2 === 0) {
        tempColor.lerp(new THREE.Color(0xf5c842), 0.75);
      }

      // Elevation shading for dunes & canyon cliffs
      if (wy > 6) {
        tempColor.multiplyScalar(0.84);
      }

      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.receiveShadow = true;

    const propsGroup = this.buildChunkProps(chunkIndex, zStart);
    return { index: chunkIndex, mesh, propsGroup };
  }

  private buildChunkProps(chunkIndex: number, zStart: number): THREE.Group {
    const group = new THREE.Group();
    const seed = Math.abs(chunkIndex * 7919 + 1337);
    const rand = (n: number) => {
      const x = Math.sin(seed + n * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };

    // Wooden utility poles along right side of road (homage to Too Close)
    for (let i = 0; i < 2; i++) {
      const pz = zStart + 20 + i * 40;
      const roadHalf = this.getRoadHalfWidth(pz);
      const px = this.getTrackCenterX(pz) + roadHalf + 4.5;
      const py = this.getGroundHeight(px, pz);

      const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
      pole.position.set(px, py + 4.0, pz);
      pole.rotation.z = (rand(i + 1) - 0.5) * 0.08;
      pole.castShadow = true;
      group.add(pole);

      const bar = new THREE.Mesh(this.crossbarGeo, this.poleMat);
      bar.position.set(px, py + 7.6, pz);
      group.add(bar);
    }

    // Desert rocks & scrub bushes flanking the road
    for (let i = 0; i < 10; i++) {
      const rz = zStart + rand(i * 3 + 10) * CHUNK_LENGTH;
      const side = i % 2 === 0 ? 1 : -1;
      const roadHalf = this.getRoadHalfWidth(rz);
      const offset = roadHalf + 6 + rand(i * 3 + 11) * 45;
      const rx = this.getTrackCenterX(rz) + side * offset;
      const ry = this.getGroundHeight(rx, rz);

      if (i < 6) {
        const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
        const s = 0.8 + rand(i * 3 + 12) * 2.4;
        rock.scale.set(s * 1.2, s * 0.85, s);
        rock.position.set(rx, ry + s * 0.35, rz);
        rock.rotation.set(rand(i) * 3, rand(i + 5) * 3, 0);
        rock.castShadow = true;
        group.add(rock);
      } else {
        const shrub = new THREE.Mesh(this.shrubGeo, this.shrubMat);
        const s = 0.6 + rand(i * 3 + 12) * 1.1;
        shrub.scale.set(s * 1.3, s * 0.7, s * 1.2);
        shrub.position.set(rx, ry + s * 0.3, rz);
        group.add(shrub);
      }
    }

    // Visual rally ramp marker if a ramp falls in this chunk
    const rampPeriod = 420;
    const firstRamp = Math.ceil(zStart / rampPeriod) * rampPeriod + 207;
    if (firstRamp >= zStart && firstRamp < zStart + CHUNK_LENGTH && firstRamp > 240 && firstRamp < this.trackLength - 200) {
      const rx = this.getTrackCenterX(firstRamp);
      const ry = this.getGroundHeight(rx, firstRamp);
      const ramp = new THREE.Mesh(this.rampGeo, this.rampMat);
      ramp.position.set(rx, ry - 0.5, firstRamp);
      ramp.rotation.x = -0.14;
      group.add(ramp);
    }

    // Kilometer milestone arch every 1,000m
    const kmMark = Math.ceil((zStart + 1) / 1000) * 1000;
    if (kmMark >= zStart && kmMark < zStart + CHUNK_LENGTH && kmMark > 0 && kmMark < this.trackLength) {
      const arch = this.createMilestoneArch(kmMark);
      const ax = this.getTrackCenterX(kmMark);
      const ay = this.getGroundHeight(ax, kmMark);
      arch.position.set(ax, ay, kmMark);
      group.add(arch);
    }

    return group;
  }

  private createMilestoneArch(meters: number): THREE.Group {
    const group = new THREE.Group();
    const roadHalf = this.getRoadHalfWidth(meters);
    const pillarGeo = new THREE.BoxGeometry(1.1, 11, 1.1);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2a2d34, roughness: 0.6, metalness: 0.5 });

    const left = new THREE.Mesh(pillarGeo, pillarMat);
    left.position.set(-roadHalf - 1.2, 5.5, 0);
    const right = new THREE.Mesh(pillarGeo, pillarMat);
    right.position.set(roadHalf + 1.2, 5.5, 0);

    const bannerWidth = (roadHalf + 1.5) * 2;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 0, 512, 14);
      ctx.fillRect(0, 114, 512, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 58px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`CHECKPOINT ${meters / 1000} KM`, 256, 66);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(bannerWidth, 2.8, 0.7),
      new THREE.MeshStandardMaterial({ map: tex, emissive: 0x331c00, roughness: 0.4 })
    );
    banner.position.set(0, 9.8, 0);

    group.add(left, right, banner);
    return group;
  }

  private createFinishGate(): THREE.Group {
    const group = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.8,
    });

    const leftTower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 28, 4.5), steelMat);
    leftTower.position.set(-14, 14, 0);
    const rightTower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 28, 4.5), steelMat);
    rightTower.position.set(14, 14, 0);

    const beaconL = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.4, 34, 8), glowMat);
    beaconL.position.set(-14, 24, 0);
    const beaconR = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.4, 34, 8), glowMat);
    beaconR.position.set(14, 24, 0);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#052e16';
      ctx.fillRect(0, 0, 1024, 256);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 18;
      ctx.strokeRect(12, 12, 1000, 232);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 96px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EL ARCA — META', 512, 128);
    }
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(31, 6.2, 1.6),
      new THREE.MeshStandardMaterial({
        map: new THREE.CanvasTexture(canvas),
        emissive: 0x166534,
        emissiveIntensity: 0.7,
      })
    );
    sign.position.set(0, 22, 0);

    group.add(leftTower, rightTower, beaconL, beaconR, sign);
    return group;
  }

  private positionFinishGate(): void {
    const fx = this.getTrackCenterX(this.trackLength);
    const fy = this.getGroundHeight(fx, this.trackLength);
    this.finishGate.position.set(fx, fy, this.trackLength);
  }

  private createDesertTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e6e2da';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 4500; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const v = 185 + Math.floor(Math.random() * 65);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle tire track streaks
    ctx.fillStyle = 'rgba(130, 120, 105, 0.14)';
    for (let i = 0; i < 24; i++) {
      ctx.fillRect(Math.random() * 256, 0, 3, 256);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    return tex;
  }

  private createHazardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#18181b';
    for (let i = -128; i < 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i - 48, 128);
      ctx.lineTo(i - 64, 128);
      ctx.closePath();
      ctx.fill();
    }
    return new THREE.CanvasTexture(canvas);
  }
}
