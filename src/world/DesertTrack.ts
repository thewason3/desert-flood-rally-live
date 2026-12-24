import * as THREE from 'three';
import { getBiomeForZ } from '../config/gameConfig';

const CHUNK_LENGTH = 80;
const CHUNK_WIDTH = 190;
const SEGMENTS_X = 36;
const SEGMENTS_Z = 20;
const CHUNKS_BEHIND = 3;
const CHUNKS_AHEAD = 11;

interface TerrainChunk {
  index: number;
  mesh: THREE.Mesh;
  roadMesh: THREE.Mesh;
  propsGroup: THREE.Group;
}

export class DesertTrack {
  private readonly scene: THREE.Scene;
  private trackLength: number;
  private chunks = new Map<number, TerrainChunk>();

  private readonly terrainMat: THREE.MeshStandardMaterial;
  private readonly roadMat: THREE.MeshStandardMaterial;
  private readonly poleMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.94 });
  private readonly wireMat = new THREE.LineBasicMaterial({ color: 0x18181b, transparent: true, opacity: 0.75 });
  private readonly rockMat: THREE.MeshStandardMaterial;
  private readonly steelMat = new THREE.MeshStandardMaterial({ color: 0x5c646d, roughness: 0.55, metalness: 0.55 });
  private readonly rustMat = new THREE.MeshStandardMaterial({ color: 0x6b4430, roughness: 0.82, metalness: 0.35 });
  private readonly grassMat: THREE.MeshStandardMaterial;
  private readonly rampMat: THREE.MeshStandardMaterial;
  private readonly finishGate: THREE.Group;
  private readonly recordBeacon: THREE.Group;

  private readonly poleGeo = new THREE.CylinderGeometry(0.14, 0.21, 9.2, 6);
  private readonly crossbarGeo = new THREE.BoxGeometry(2.6, 0.16, 0.16);
  private readonly rockGeo = new THREE.DodecahedronGeometry(1.7, 1);
  private readonly grassGeo = new THREE.PlaneGeometry(1.6, 1.1);
  private readonly rampGeo = new THREE.BoxGeometry(7.5, 1.8, 12);

  constructor(scene: THREE.Scene, trackLength: number) {
    this.scene = scene;
    this.trackLength = trackLength;

    const { map: groundMap, bumpMap: groundBump } = this.createGrittyDesertPBR();
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: groundMap,
      bumpMap: groundBump,
      bumpScale: 0.65,
      roughness: 0.95,
      metalness: 0.02,
    });

    const { map: roadMap, bumpMap: roadBump } = this.createWeatheredHighwayPBR();
    this.roadMat = new THREE.MeshStandardMaterial({
      map: roadMap,
      bumpMap: roadBump,
      bumpScale: 0.18,
      roughness: 0.84,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x7d5d47,
      bumpMap: groundBump,
      bumpScale: 0.8,
      roughness: 0.96,
      flatShading: true,
    });

    this.grassMat = new THREE.MeshStandardMaterial({
      map: this.createDryGrassTuftTexture(),
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.95,
    });

    this.rampMat = new THREE.MeshStandardMaterial({
      map: this.createHazardTexture(),
      roughness: 0.72,
      metalness: 0.25,
    });

    this.finishGate = this.createFinishGate();
    this.positionFinishGate();
    this.scene.add(this.finishGate);

    this.recordBeacon = this.createRecordBeacon();
    this.recordBeacon.visible = false;
    this.scene.add(this.recordBeacon);
  }

  public setTrackLength(length: number): void {
    this.trackLength = length;
    this.positionFinishGate();
    this.clearChunks();
  }

  public getTrackLength(): number {
    return this.trackLength;
  }

  public updateRecordBeacon(bestMeters: number): void {
    if (bestMeters > 120 && bestMeters < this.trackLength - 50) {
      this.recordBeacon.visible = true;
      const rx = this.getTrackCenterX(bestMeters);
      const ry = this.getGroundHeight(rx, bestMeters);
      this.recordBeacon.position.set(rx, ry, bestMeters);
    } else {
      this.recordBeacon.visible = false;
    }
  }

  public getTrackCenterX(z: number): number {
    const biome = getBiomeForZ(z, this.trackLength);
    const amp = biome.curveAmplitude;
    return (
      Math.sin(z * 0.0042) * amp +
      Math.sin(z * 0.0115 + 1.3) * (amp * 0.34) +
      Math.cos(z * 0.0019) * 9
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

    const baseRoller =
      Math.sin(z * 0.015) * (biome.duneHeight * 0.52) +
      Math.cos(z * 0.036) * (biome.duneHeight * 0.24);

    const offRoadFactor = THREE.MathUtils.smoothstep(distFromCenter, roadHalf * 0.92, roadHalf + 28);
    const duneNoise =
      (Math.sin(x * 0.06 + z * 0.026) * 3.0 + Math.cos(x * 0.11 - z * 0.038) * 1.8) *
      (biome.isSaltFlat ? 0.28 : 1.0);

    let height = baseRoller + offRoadFactor * (2.2 + duneNoise);

    if (biome.canyonWalls) {
      const wallFactor = THREE.MathUtils.smoothstep(distFromCenter, roadHalf + 11, roadHalf + 36);
      height += wallFactor * (18 + Math.sin(z * 0.065 + x * 0.05) * 4.5);
    }

    const rampPeriod = 460;
    const localZ = ((z % rampPeriod) + rampPeriod) % rampPeriod;
    if (z > 240 && z < this.trackLength - 200 && localZ > 200 && localZ < 214 && distFromCenter < 4.5) {
      const t = (localZ - 200) / 14;
      height += Math.sin(t * Math.PI) * 2.0;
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

    for (const [idx, chunk] of this.chunks.entries()) {
      if (idx < minChunk || idx > maxChunk) {
        this.scene.remove(chunk.mesh);
        this.scene.remove(chunk.roadMesh);
        this.scene.remove(chunk.propsGroup);
        chunk.mesh.geometry.dispose();
        chunk.roadMesh.geometry.dispose();
        this.chunks.delete(idx);
      }
    }

    for (let idx = minChunk; idx <= maxChunk; idx++) {
      if (!this.chunks.has(idx)) {
        const chunk = this.createChunk(idx);
        this.chunks.set(idx, chunk);
        this.scene.add(chunk.mesh);
        this.scene.add(chunk.roadMesh);
        this.scene.add(chunk.propsGroup);
      }
    }
  }

  public clearChunks(): void {
    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.mesh);
      this.scene.remove(chunk.roadMesh);
      this.scene.remove(chunk.propsGroup);
      chunk.mesh.geometry.dispose();
      chunk.roadMesh.geometry.dispose();
    }
    this.chunks.clear();
  }

  private createChunk(chunkIndex: number): TerrainChunk {
    const zStart = chunkIndex * CHUNK_LENGTH;
    const centerZ = zStart + CHUNK_LENGTH * 0.5;
    const baseCenterX = this.getTrackCenterX(centerZ);

    // 1. Gritty dry desert plains terrain mesh
    const geo = new THREE.PlaneGeometry(CHUNK_WIDTH, CHUNK_LENGTH, SEGMENTS_X, SEGMENTS_Z);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tempColor = new THREE.Color();
    const dryPlains = new THREE.Color(0x8e7758); // Natural desaturated dry golden-brown plains
    const shoulderDirt = new THREE.Color(0x6b5842);

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const wx = baseCenterX + lx;
      const wz = centerZ + lz;
      const wy = this.getGroundHeight(wx, wz);

      pos.setXYZ(i, wx, wy, wz);

      const biome = getBiomeForZ(wz, this.trackLength);
      tempColor.setHex(biome.sandColor).lerp(dryPlains, 0.52);

      const trackX = this.getTrackCenterX(wz);
      const dist = Math.abs(wx - trackX);
      const roadHalf = biome.roadWidth * 0.5;

      // Packed gravel shoulder around the highway
      const shoulderBlend = 1.0 - THREE.MathUtils.smoothstep(dist, roadHalf * 0.9, roadHalf + 7.5);
      tempColor.lerp(shoulderDirt, shoulderBlend * 0.65);

      if (wy > 6) {
        tempColor.multiplyScalar(0.8);
      }

      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, this.terrainMat);
    mesh.receiveShadow = true;

    // 2. Curved 2-lane weathered asphalt highway ribbon layered cleanly on terrain
    const roadMesh = this.createHighwayRibbon(zStart);

    // 3. Grounded roadside storytelling props
    const propsGroup = this.buildChunkProps(chunkIndex, zStart);
    return { index: chunkIndex, mesh, roadMesh, propsGroup };
  }

  private createHighwayRibbon(zStart: number): THREE.Mesh {
    const segsZ = 20;
    const roadWidth = 14.5;
    const halfW = roadWidth * 0.5;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segsZ; i++) {
      const t = i / segsZ;
      const wz = zStart + t * CHUNK_LENGTH;
      const cx = this.getTrackCenterX(wz);
      const yL = this.getGroundHeight(cx - halfW, wz) + 0.08;
      const yR = this.getGroundHeight(cx + halfW, wz) + 0.08;

      positions.push(cx - halfW, yL, wz);
      positions.push(cx + halfW, yR, wz);

      const v = (wz / 16) % 1000;
      uvs.push(0, v);
      uvs.push(1, v);

      if (i < segsZ) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
    roadMesh.receiveShadow = true;
    return roadMesh;
  }

  private buildChunkProps(chunkIndex: number, zStart: number): THREE.Group {
    const group = new THREE.Group();
    const seed = Math.abs(chunkIndex * 7919 + 1337);
    const rand = (n: number) => {
      const x = Math.sin(seed + n * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };

    // 1. Wooden utility poles + sagging catenary power lines (Too Close signature!)
    const poleTopsL: THREE.Vector3[] = [];
    const poleTopsR: THREE.Vector3[] = [];
    const poleZs = [zStart, zStart + 40, zStart + 80];

    for (let i = 0; i < poleZs.length; i++) {
      const pz = poleZs[i];
      const px = this.getTrackCenterX(pz) + 12.2;
      const py = this.getGroundHeight(px, pz);

      if (i < 2) {
        const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
        pole.position.set(px, py + 4.3, pz);
        pole.rotation.z = (rand(i + 1) - 0.5) * 0.06;
        pole.castShadow = true;
        group.add(pole);

        const bar = new THREE.Mesh(this.crossbarGeo, this.poleMat);
        bar.position.set(px, py + 8.3, pz);
        group.add(bar);
      }

      poleTopsL.push(new THREE.Vector3(px - 1.05, py + 8.3, pz));
      poleTopsR.push(new THREE.Vector3(px + 1.05, py + 8.3, pz));
    }

    // Sagging catenary power wires between poles
    for (let s = 0; s < 2; s++) {
      this.addCatenaryWire(group, poleTopsL[s], poleTopsL[s + 1]);
      this.addCatenaryWire(group, poleTopsR[s], poleTopsR[s + 1]);
    }

    // 2. Instanced dry golden grass & desert scrub tufts along road shoulders
    const grassCount = 42;
    const grassInst = new THREE.InstancedMesh(this.grassGeo, this.grassMat, grassCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < grassCount; i++) {
      const gz = zStart + rand(i * 4 + 20) * CHUNK_LENGTH;
      const side = i % 2 === 0 ? 1 : -1;
      const gx = this.getTrackCenterX(gz) + side * (8.4 + rand(i * 4 + 21) * 28);
      const gy = this.getGroundHeight(gx, gz);
      const s = 0.75 + rand(i * 4 + 22) * 0.9;
      dummy.position.set(gx, gy + 0.45 * s, gz);
      dummy.rotation.set(0, rand(i * 4 + 23) * Math.PI, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      grassInst.setMatrixAt(i, dummy.matrix);
    }
    group.add(grassInst);

    // 3. Realistic weathered desert rock outcrops
    for (let i = 0; i < 6; i++) {
      const rz = zStart + rand(i * 3 + 50) * CHUNK_LENGTH;
      const side = i % 2 === 0 ? -1 : 1;
      const rx = this.getTrackCenterX(rz) + side * (16 + rand(i * 3 + 51) * 52);
      const ry = this.getGroundHeight(rx, rz);
      const rock = new THREE.Mesh(this.rockGeo, this.rockMat);
      const s = 1.1 + rand(i * 3 + 52) * 3.0;
      rock.scale.set(s * 1.4, s * 0.75, s * 1.1);
      rock.position.set(rx, ry + s * 0.25, rz);
      rock.rotation.set(rand(i) * 2, rand(i + 5) * 3, 0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);
    }

    // 4. Distant rural storm-chaser Water Tower every 6 chunks (~480m)
    if (chunkIndex > 0 && chunkIndex % 6 === 2) {
      const tz = zStart + 40;
      const side = chunkIndex % 12 === 2 ? -1 : 1;
      const tx = this.getTrackCenterX(tz) + side * 46;
      const ty = this.getGroundHeight(tx, tz);
      const tower = this.createWaterTower();
      tower.position.set(tx, ty, tz);
      group.add(tower);
    }

    // 5. Rally jump ramp marker
    const rampPeriod = 460;
    const firstRamp = Math.ceil(zStart / rampPeriod) * rampPeriod + 207;
    if (firstRamp >= zStart && firstRamp < zStart + CHUNK_LENGTH && firstRamp > 240 && firstRamp < this.trackLength - 200) {
      const rx = this.getTrackCenterX(firstRamp);
      const ry = this.getGroundHeight(rx, firstRamp);
      const ramp = new THREE.Mesh(this.rampGeo, this.rampMat);
      ramp.position.set(rx, ry - 0.5, firstRamp);
      ramp.rotation.x = -0.14;
      group.add(ramp);
    }

    // 6. Weathered highway kilometer sign every 1,000m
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

  private addCatenaryWire(group: THREE.Group, a: THREE.Vector3, b: THREE.Vector3): void {
    const pts: THREE.Vector3[] = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = new THREE.Vector3().lerpVectors(a, b, t);
      p.y -= Math.sin(t * Math.PI) * 1.15;
      pts.push(p);
    }
    const wireGeo = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Line(wireGeo, this.wireMat));
  }

  private createWaterTower(): THREE.Group {
    const group = new THREE.Group();
    const legGeo = new THREE.CylinderGeometry(0.22, 0.3, 18, 6);
    const offsets: [number, number][] = [
      [-2.4, -2.4],
      [2.4, -2.4],
      [-2.4, 2.4],
      [2.4, 2.4],
    ];
    for (const [lx, lz] of offsets) {
      const leg = new THREE.Mesh(legGeo, this.steelMat);
      leg.position.set(lx, 9, lz);
      group.add(leg);
    }
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 5.2, 14), this.rustMat);
    tank.position.y = 19.5;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.4, 14), this.steelMat);
    roof.position.y = 23.3;
    group.add(tank, roof);
    return group;
  }

  private createMilestoneArch(meters: number): THREE.Group {
    const group = new THREE.Group();
    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.38, 10.5, 8);
    const left = new THREE.Mesh(pillarGeo, this.steelMat);
    left.position.set(-9.5, 5.25, 0);
    const right = new THREE.Mesh(pillarGeo, this.steelMat);
    right.position.set(9.5, 5.25, 0);

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0f3d28';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`KM ${meters / 1000} · EL ARCA`, 256, 66);

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(20, 2.6, 0.45),
      new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(canvas), roughness: 0.55, metalness: 0.2 })
    );
    banner.position.set(0, 9.4, 0);
    group.add(left, right, banner);
    return group;
  }

  private createRecordBeacon(): THREE.Group {
    const group = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.45, 36, 8),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.32 })
    );
    beam.position.set(10.5, 18, 0);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(20, 15, 10, 0.85)';
    ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 88);
    ctx.fillStyle = '#fde047';
    ctx.font = '900 36px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★ RÉCORD', 128, 48);

    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas) }));
    sign.scale.set(6.5, 2.4, 1);
    sign.position.set(10.5, 7, 0);

    group.add(beam, sign);
    return group;
  }

  private createFinishGate(): THREE.Group {
    const group = new THREE.Group();
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.8,
    });

    const leftTower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 28, 4.5), this.steelMat);
    leftTower.position.set(-13, 14, 0);
    const rightTower = new THREE.Mesh(new THREE.BoxGeometry(3.5, 28, 4.5), this.steelMat);
    rightTower.position.set(13, 14, 0);

    const beaconL = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 38, 8), glowMat);
    beaconL.position.set(-13, 25, 0);
    const beaconR = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 38, 8), glowMat);
    beaconR.position.set(13, 25, 0);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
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

    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(29, 6.0, 1.4),
      new THREE.MeshStandardMaterial({
        map: new THREE.CanvasTexture(canvas),
        emissive: 0x166534,
        emissiveIntensity: 0.65,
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

  private createWeatheredHighwayPBR(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d')!;

    // Base weathered dark-gray asphalt
    ctx.fillStyle = '#383a3e';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Asphalt grain & aggregate noise
    for (let i = 0; i < 16000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const g = 42 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${g},${g},${g + 2})`;
      ctx.fillRect(x, y, 2, 2);

      const bg = 95 + Math.floor(Math.random() * 65);
      bctx.fillStyle = `rgb(${bg},${bg},${bg})`;
      bctx.fillRect(x, y, 2, 2);
    }

    // Tire wear ruts in both lanes
    ctx.fillStyle = 'rgba(20, 21, 24, 0.28)';
    ctx.fillRect(105, 0, 56, size);
    ctx.fillRect(351, 0, 56, size);

    // Drifted desert sand dusting the outer shoulders
    const sandL = ctx.createLinearGradient(0, 0, 68, 0);
    sandL.addColorStop(0, 'rgba(154, 126, 92, 0.92)');
    sandL.addColorStop(1, 'rgba(154, 126, 92, 0)');
    ctx.fillStyle = sandL;
    ctx.fillRect(0, 0, 68, size);

    const sandR = ctx.createLinearGradient(size, 0, size - 68, 0);
    sandR.addColorStop(0, 'rgba(154, 126, 92, 0.92)');
    sandR.addColorStop(1, 'rgba(154, 126, 92, 0)');
    ctx.fillStyle = sandR;
    ctx.fillRect(size - 68, 0, 68, size);

    // Faded white shoulder lines
    ctx.fillStyle = 'rgba(232, 226, 212, 0.72)';
    ctx.fillRect(42, 0, 10, size);
    ctx.fillRect(size - 52, 0, 10, size);

    // Dashed yellow center highway stripes
    ctx.fillStyle = 'rgba(234, 179, 52, 0.85)';
    for (let y = 18; y < size; y += 128) {
      ctx.fillRect(size / 2 - 5, y, 10, 68);
    }

    // Subtle asphalt cracks
    ctx.strokeStyle = 'rgba(18, 18, 20, 0.55)';
    ctx.lineWidth = 2;
    for (let c = 0; c < 6; c++) {
      ctx.beginPath();
      let cx = 70 + Math.random() * 370;
      let cy = Math.random() * size;
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += (Math.random() - 0.5) * 34;
        cy += 18 + Math.random() * 24;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.ClampToEdgeWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 8;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.ClampToEdgeWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    return { map, bumpMap };
  }

  private createGrittyDesertPBR(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d')!;

    ctx.fillStyle = '#dcd5c7';
    ctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    // Wind-rippled sand & dry earth patches
    for (let i = 0; i < 40; i++) {
      const y = (i / 40) * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(165, 145, 118, 0.14)' : 'rgba(225, 215, 195, 0.12)';
      ctx.fillRect(0, y, size, 7);
      bctx.fillStyle = i % 2 === 0 ? 'rgba(60, 60, 60, 0.25)' : 'rgba(195, 195, 195, 0.25)';
      bctx.fillRect(0, y, size, 6);
    }

    // Pebbles & dry soil grain
    for (let i = 0; i < 14000; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const v = 165 + Math.floor(Math.random() * 75);
      ctx.fillStyle = `rgb(${v},${v - 5},${v - 14})`;
      ctx.fillRect(x, y, 2, 2);

      const bv = 80 + Math.floor(Math.random() * 95);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, 2, 2);
    }

    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(10, 6);
    map.anisotropy = 8;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(10, 6);
    return { map, bumpMap };
  }

  private createDryGrassTuftTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);

    for (let i = 0; i < 18; i++) {
      const baseX = 24 + Math.random() * 80;
      const tipX = baseX + (Math.random() - 0.5) * 44;
      const tipY = 18 + Math.random() * 52;
      ctx.strokeStyle = i % 3 === 0 ? '#78653c' : '#9c834c';
      ctx.lineWidth = 3 + Math.random() * 3;
      ctx.beginPath();
      ctx.moveTo(baseX, 124);
      ctx.quadraticCurveTo((baseX + tipX) * 0.5, 80, tipX, tipY);
      ctx.stroke();
    }
    return new THREE.CanvasTexture(canvas);
  }

  private createHazardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ca8a04';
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
