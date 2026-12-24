import * as THREE from 'three';

export interface BoulderItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  radius: number;
  username: string;
  life: number;
}

export interface OilSlickItem {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  radius: number;
  username: string;
  life: number;
  triggered: boolean;
}

export class HazardEntities {
  private readonly scene: THREE.Scene;
  public readonly boulders: BoulderItem[] = [];
  public readonly oilSlicks: OilSlickItem[] = [];

  private readonly boulderGeo = new THREE.DodecahedronGeometry(1.75, 0);
  private readonly boulderMat = new THREE.MeshStandardMaterial({
    color: 0x6b3f2b,
    roughness: 0.9,
    flatShading: true,
    emissive: 0x2a0f05,
  });
  private readonly oilGeo: THREE.CircleGeometry;
  private readonly oilMat = new THREE.MeshStandardMaterial({
    color: 0x09090b,
    roughness: 0.12,
    metalness: 0.85,
  });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.oilGeo = new THREE.CircleGeometry(4.2, 20);
    this.oilGeo.rotateX(-Math.PI / 2);
  }

  public spawnBoulder(targetX: number, targetZ: number, groundY: number, username: string, count = 3): void {
    for (let i = 0; i < count; i++) {
      if (this.boulders.length >= 14) break;
      const mesh = new THREE.Mesh(this.boulderGeo, this.boulderMat);
      const scale = 0.85 + Math.random() * 0.7;
      mesh.scale.setScalar(scale);
      mesh.castShadow = true;

      const x = targetX + (Math.random() - 0.5) * 18;
      const z = targetZ + 38 + i * 16 + Math.random() * 10;
      mesh.position.set(x, groundY + 18 + Math.random() * 12, z);
      this.scene.add(mesh);

      this.boulders.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 8, -14, -8 - Math.random() * 8),
        radius: 1.75 * scale,
        username,
        life: 0,
      });
    }
  }

  public spawnOilSlick(x: number, z: number, groundY: number, username: string): void {
    if (this.oilSlicks.length >= 8) {
      const oldest = this.oilSlicks.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(this.oilGeo, this.oilMat);
    mesh.position.set(x, groundY + 0.18, z);
    this.scene.add(mesh);

    this.oilSlicks.push({
      mesh,
      position: new THREE.Vector3(x, groundY, z),
      radius: 4.3,
      username,
      life: 0,
      triggered: false,
    });
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    groundHeightFn: (x: number, z: number) => number
  ): {
    boulderHit: { hit: boolean; impulse: THREE.Vector3; username: string };
    oilHit: { hit: boolean; username: string };
  } {
    let boulderHit = { hit: false, impulse: new THREE.Vector3(), username: '' };
    let oilHit = { hit: false, username: '' };

    for (let i = this.boulders.length - 1; i >= 0; i--) {
      const b = this.boulders[i];
      b.life += dt;
      b.vel.y -= 26 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.rotation.x += dt * 3.5;
      b.mesh.rotation.z += dt * 2.2;

      const gy = groundHeightFn(b.mesh.position.x, b.mesh.position.z) + b.radius * 0.8;
      if (b.mesh.position.y < gy) {
        b.mesh.position.y = gy;
        b.vel.y = Math.abs(b.vel.y) * 0.42;
      }

      const dist = b.mesh.position.distanceTo(playerPos);
      if (dist < b.radius + 1.85) {
        const push = playerPos.clone().sub(b.mesh.position).normalize();
        boulderHit = {
          hit: true,
          impulse: new THREE.Vector3(push.x * 13, 6.5, -11),
          username: b.username,
        };
        this.scene.remove(b.mesh);
        this.boulders.splice(i, 1);
        continue;
      }

      if (b.life > 10 || b.mesh.position.z < playerPos.z - 55) {
        this.scene.remove(b.mesh);
        this.boulders.splice(i, 1);
      }
    }

    for (let i = this.oilSlicks.length - 1; i >= 0; i--) {
      const o = this.oilSlicks[i];
      o.life += dt;
      if (!o.triggered) {
        const d = Math.hypot(playerPos.x - o.position.x, playerPos.z - o.position.z);
        if (d < o.radius + 1.3 && Math.abs(playerPos.y - o.position.y) < 2.2) {
          o.triggered = true;
          oilHit = { hit: true, username: o.username };
        }
      }
      if (o.life > 18 || o.position.z < playerPos.z - 50) {
        this.scene.remove(o.mesh);
        this.oilSlicks.splice(i, 1);
      }
    }

    return { boulderHit, oilHit };
  }

  public clearAll(): void {
    for (const b of this.boulders) this.scene.remove(b.mesh);
    for (const o of this.oilSlicks) this.scene.remove(o.mesh);
    this.boulders.length = 0;
    this.oilSlicks.length = 0;
  }
}
