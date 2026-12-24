import * as THREE from 'three';

export class LightningStrike {
  public readonly group: THREE.Group;
  public readonly position: THREE.Vector3;
  public readonly username: string;
  public active = true;

  private readonly scene: THREE.Scene;
  private readonly warningRing: THREE.Mesh;
  private readonly innerDisk: THREE.Mesh;
  private boltMesh: THREE.Line | null = null;
  private craterMesh: THREE.Mesh | null = null;

  private timer = 0;
  private readonly warnDuration = 0.85;
  private readonly lingerDuration = 1.6;
  private struck = false;

  constructor(scene: THREE.Scene, targetPos: THREE.Vector3, username: string) {
    this.scene = scene;
    this.position = targetPos.clone();
    this.username = username;

    this.group = new THREE.Group();
    this.group.position.copy(this.position);

    // Pulsing warning ring on the ground
    const ringGeo = new THREE.RingGeometry(4.0, 5.2, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.warningRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.warningRing.position.y = 0.35;

    const diskGeo = new THREE.CircleGeometry(4.0, 24);
    diskGeo.rotateX(-Math.PI / 2);
    this.innerDisk = new THREE.Mesh(
      diskGeo,
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.innerDisk.position.y = 0.3;

    this.group.add(this.warningRing, this.innerDisk);
    scene.add(this.group);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3
  ): { justStruck: boolean; hitPlayer: boolean; impulse: THREE.Vector3 } {
    this.timer += dt;
    let justStruck = false;
    let hitPlayer = false;
    const impulse = new THREE.Vector3();

    if (!this.struck) {
      const t = Math.min(1, this.timer / this.warnDuration);
      const pulse = 1 + Math.sin(t * 28) * 0.14;
      this.warningRing.scale.setScalar(pulse * (1.25 - t * 0.25));
      this.innerDisk.scale.setScalar(t);

      if (this.timer >= this.warnDuration) {
        this.struck = true;
        justStruck = true;
        this.warningRing.visible = false;
        this.innerDisk.visible = false;
        this.spawnBoltAndCrater();

        const dx = playerPos.x - this.position.x;
        const dz = playerPos.z - this.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 7.2) {
          hitPlayer = true;
          const push = new THREE.Vector3(dx || 1, 0, dz || -1).normalize();
          impulse.set(push.x * 16, 10.5, push.z * 14 - 8);
        }
      }
    } else {
      const elapsedAfter = this.timer - this.warnDuration;
      if (this.boltMesh && elapsedAfter > 0.28) {
        this.boltMesh.visible = false;
      }
      if (elapsedAfter >= this.lingerDuration) {
        this.destroy();
      }
    }

    return { justStruck, hitPlayer, impulse };
  }

  private spawnBoltAndCrater(): void {
    // Jagged vertical lightning bolt from storm deck to ground
    const pts: THREE.Vector3[] = [];
    const segments = 14;
    for (let i = 0; i <= segments; i++) {
      const frac = i / segments;
      const jitter = i === 0 || i === segments ? 0 : 2.6;
      pts.push(
        new THREE.Vector3(
          (Math.random() - 0.5) * jitter,
          frac * 65,
          (Math.random() - 0.5) * jitter
        )
      );
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0xe0f2fe, linewidth: 2 });
    this.boltMesh = new THREE.Line(geo, mat);

    // Bright core column for visibility in WebGL
    const glowCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.9, 65, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
    );
    glowCol.position.y = 32.5;
    this.boltMesh.add(glowCol);
    this.group.add(this.boltMesh);

    // Scorched ground crater
    const craterGeo = new THREE.CircleGeometry(3.8, 16);
    craterGeo.rotateX(-Math.PI / 2);
    this.craterMesh = new THREE.Mesh(
      craterGeo,
      new THREE.MeshBasicMaterial({ color: 0x18181b, transparent: true, opacity: 0.78 })
    );
    this.craterMesh.position.y = 0.25;
    this.group.add(this.craterMesh);
  }

  public destroy(): void {
    if (!this.active) return;
    this.active = false;
    this.scene.remove(this.group);
  }
}
