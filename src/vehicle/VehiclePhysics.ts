import * as THREE from 'three';
import { getBiomeForZ } from '../config/gameConfig';
import type { DesertTrack } from '../world/DesertTrack';

export interface VehicleInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
  boost: boolean;
  slamLeft: boolean;
  slamRight: boolean;
}

export class VehiclePhysics {
  public position = new THREE.Vector3(0, 2, 10);
  public velocity = new THREE.Vector3(0, 0, 0);
  public heading = 0; // 0 = +Z forward
  public pitch = 0;
  public roll = 0;
  public steerAngle = 0;
  public grounded = true;

  public speed = 0;
  public nitro = 100; // 0..100
  public health = 100; // 0..100
  public isBoosting = false;
  public isDrifting = false;
  public driftAmount = 0;

  public shieldTimer = 0;
  public oilSlipTimer = 0;
  public crosswindForce = 0;
  public crosswindTimer = 0;
  public flipRecoveryTimer = 0;
  public slamCooldown = 0;

  private angularVelY = 0;
  private flipSpin = 0;

  public reset(track: DesertTrack): void {
    const startZ = 14;
    const startX = track.getTrackCenterX(startZ);
    const startY = track.getGroundHeight(startX, startZ);

    this.position.set(startX, startY + 0.1, startZ);
    this.velocity.set(0, 0, 0);
    this.heading = 0;
    this.pitch = 0;
    this.roll = 0;
    this.steerAngle = 0;
    this.grounded = true;
    this.speed = 0;
    this.nitro = 100;
    this.health = 100;
    this.isBoosting = false;
    this.isDrifting = false;
    this.driftAmount = 0;
    this.shieldTimer = 0;
    this.oilSlipTimer = 0;
    this.crosswindForce = 0;
    this.crosswindTimer = 0;
    this.flipRecoveryTimer = 0;
    this.slamCooldown = 0;
    this.angularVelY = 0;
    this.flipSpin = 0;
  }

  public applyImpulse(impulse: THREE.Vector3, damage: number, causeSpin = 0): boolean {
    if (this.shieldTimer > 0 && damage > 0) {
      // Shield absorbs damage and reduces knockback dramatically
      this.velocity.addScaledVector(impulse, 0.25);
      return false;
    }
    this.velocity.add(impulse);
    if (impulse.y > 4) {
      this.grounded = false;
    }
    this.angularVelY += causeSpin;
    if (damage > 0) {
      this.health = Math.max(0, this.health - damage);
    }
    if (impulse.length() > 19 && Math.random() < 0.45) {
      this.flipRecoveryTimer = Math.max(this.flipRecoveryTimer, 1.55);
      this.flipSpin = (Math.random() > 0.5 ? 1 : -1) * 5.2;
    }
    return true;
  }

  public applyAllyNitro(amount = 55): void {
    this.nitro = Math.min(100, this.nitro + amount);
    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    this.velocity.addScaledVector(forward, 12);
  }

  public applyAllyRepair(amount = 45): void {
    this.health = Math.min(100, this.health + amount);
  }

  public applyAllyShield(seconds = 6): void {
    this.shieldTimer = Math.max(this.shieldTimer, seconds);
  }

  public applyOilSlip(seconds = 2.6): void {
    if (this.shieldTimer > 0) return;
    this.oilSlipTimer = Math.max(this.oilSlipTimer, seconds);
    this.angularVelY += (Math.random() > 0.5 ? 1 : -1) * 2.8;
  }

  public applyCrosswind(forceX: number, seconds: number): void {
    this.crosswindForce = forceX;
    this.crosswindTimer = Math.max(this.crosswindTimer, seconds);
  }

  public update(dt: number, input: VehicleInput, track: DesertTrack): { slammed: boolean } {
    let slammed = false;
    const clampedDt = Math.min(dt, 0.05);

    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - clampedDt);
    if (this.oilSlipTimer > 0) this.oilSlipTimer = Math.max(0, this.oilSlipTimer - clampedDt);
    if (this.crosswindTimer > 0) {
      this.crosswindTimer = Math.max(0, this.crosswindTimer - clampedDt);
      if (this.crosswindTimer <= 0) this.crosswindForce = 0;
    }
    if (this.slamCooldown > 0) this.slamCooldown = Math.max(0, this.slamCooldown - clampedDt);

    const biome = getBiomeForZ(this.position.z, track.getTrackLength());
    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));

    // Lateral Q/E Slam dodge (homage to Too Close)
    if ((input.slamLeft || input.slamRight) && this.slamCooldown <= 0 && this.flipRecoveryTimer <= 0) {
      const dir = input.slamLeft ? 1 : -1;
      this.velocity.addScaledVector(right, dir * 13.5);
      this.roll += dir * 0.25;
      this.slamCooldown = 1.15;
      slammed = true;
    }

    // Flip recovery state (costs ~1.6s so Flood closes in!)
    if (this.flipRecoveryTimer > 0) {
      this.flipRecoveryTimer = Math.max(0, this.flipRecoveryTimer - clampedDt);
      this.roll += this.flipSpin * clampedDt;
      this.velocity.x *= 1 - clampedDt * 1.4;
      this.velocity.z *= 1 - clampedDt * 1.4;
      if (this.flipRecoveryTimer <= 0) {
        this.roll = 0;
        this.flipSpin = 0;
      }
    } else {
      // Steering
      const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      this.steerAngle += (steerInput - this.steerAngle) * Math.min(1, clampedDt * 11);

      const forwardSpeed = this.velocity.dot(forward);
      const speedFactor = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 14, 0.25, 1.0);
      const oilMult = this.oilSlipTimer > 0 ? 1.75 : 1.0;
      const driftTurnBonus = input.drift ? 1.45 : 1.0;
      const dirSign = forwardSpeed >= -1 ? 1 : -1;

      this.heading +=
        (this.steerAngle * 2.15 * speedFactor * driftTurnBonus * dirSign + this.angularVelY) * clampedDt;
      this.angularVelY *= Math.max(0, 1 - clampedDt * (this.oilSlipTimer > 0 ? 1.5 : 5.5));

      // Acceleration & Nitro
      const healthPerf = 0.68 + (this.health / 100) * 0.32;
      const canBoost = input.boost && this.nitro > 2 && input.forward;
      this.isBoosting = canBoost;

      if (canBoost) {
        this.nitro = Math.max(0, this.nitro - clampedDt * 27);
      } else {
        const regen = input.drift && Math.abs(forwardSpeed) > 18 ? 16 : 7.5;
        this.nitro = Math.min(100, this.nitro + clampedDt * regen);
      }

      const maxSpeed = (canBoost ? 64 : 49) * healthPerf;
      const accel = (canBoost ? 54 : 33) * healthPerf;

      if (this.grounded) {
        if (input.forward) {
          this.velocity.addScaledVector(forward, accel * clampedDt);
        } else if (input.backward) {
          this.velocity.addScaledVector(forward, -36 * clampedDt);
        }

        // Lateral traction / Drift
        const lateralSpeed = this.velocity.dot(right);
        this.isDrifting = input.drift && Math.abs(forwardSpeed) > 14;
        this.driftAmount = Math.abs(lateralSpeed) / 16;

        let grip = 7.2 * biome.gripMultiplier;
        if (this.isDrifting) grip *= 0.34;
        if (this.oilSlipTimer > 0) grip *= 0.16;

        this.velocity.addScaledVector(right, -lateralSpeed * Math.min(1, grip * clampedDt));

        // Off-road sand drag
        const distFromRoad = Math.abs(this.position.x - track.getTrackCenterX(this.position.z));
        const roadHalf = track.getRoadHalfWidth(this.position.z);
        const drag = distFromRoad > roadHalf + 2 ? 0.65 : 0.28;
        this.velocity.x *= Math.max(0, 1 - drag * clampedDt);
        this.velocity.z *= Math.max(0, 1 - drag * clampedDt);

        // Clamp horizontal speed
        const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
        if (horizSpeed > maxSpeed) {
          const ratio = maxSpeed / horizSpeed;
          this.velocity.x *= ratio;
          this.velocity.z *= ratio;
        }
      }
    }

    // Crosswind lateral force
    if (this.crosswindTimer > 0) {
      this.velocity.x += this.crosswindForce * clampedDt;
    }

    // Gravity
    this.velocity.y -= 28 * clampedDt;

    // Integrate position
    this.position.addScaledVector(this.velocity, clampedDt);

    // Keep within outer desert canyon boundary
    const trackCenter = track.getTrackCenterX(this.position.z);
    const maxOffset = track.getRoadHalfWidth(this.position.z) + 32;
    if (this.position.x > trackCenter + maxOffset) {
      this.position.x = trackCenter + maxOffset;
      this.velocity.x = Math.min(0, this.velocity.x * -0.4);
    } else if (this.position.x < trackCenter - maxOffset) {
      this.position.x = trackCenter - maxOffset;
      this.velocity.x = Math.max(0, this.velocity.x * -0.4);
    }

    // Ground collision & terrain slope alignment
    const groundY = track.getGroundHeight(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      const impactY = -this.velocity.y;
      this.position.y = groundY;
      this.velocity.y = impactY > 14 ? impactY * 0.18 : 0;
      this.grounded = true;
    } else if (this.position.y > groundY + 0.45) {
      this.grounded = false;
    }

    // Visual pitch & roll suspension tilt
    if (this.flipRecoveryTimer <= 0) {
      const normal = track.getGroundNormal(this.position.x, this.position.z);
      const targetPitch = -normal.dot(forward) * 0.85 + (this.isBoosting ? -0.05 : 0);
      const targetRoll = normal.dot(right) * 0.85 - this.steerAngle * (this.isDrifting ? 0.18 : 0.1);
      this.pitch += (targetPitch - this.pitch) * Math.min(1, clampedDt * 8);
      this.roll += (targetRoll - this.roll) * Math.min(1, clampedDt * 8);
    }

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    return { slammed };
  }
}
