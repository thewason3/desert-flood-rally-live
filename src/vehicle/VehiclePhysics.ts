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
  public position = new THREE.Vector3(0, 2, 14);
  public velocity = new THREE.Vector3(0, 0, 0);
  public heading = 0;
  public pitch = 0;
  public roll = 0;
  public steerAngle = 0;
  public grounded = true;

  public speed = 0;
  public nitro = 100;
  public health = 100;
  public isBoosting = false;
  public isDrifting = false;
  public driftAmount = 0;

  public shieldTimer = 0;
  public oilSlipTimer = 0;
  public crosswindForce = 0;
  public crosswindTimer = 0;
  public overheatTimer = 0;
  public slamCooldown = 0;

  // Continuous Push-Back kinematic state (replaces constant death/Game Over!)
  public pushbackTimer = 0;
  public pushbackDuration = 1.6;
  public pushbackStartZ = 0;
  public pushbackTargetZ = 0;
  public pushbackType: 'none' | 'flood' | 'tornado' | 'lightning' = 'none';

  private angularVelY = 0;

  public isBeingPushedBack(): boolean {
    return this.pushbackTimer > 0;
  }

  public reset(track: DesertTrack): void {
    const startZ = 18;
    const startX = track.getTrackCenterX(startZ);
    const startY = track.getGroundHeight(startX, startZ);

    this.position.set(startX, startY + 0.05, startZ);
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
    this.overheatTimer = 0;
    this.slamCooldown = 0;
    this.pushbackTimer = 0;
    this.pushbackType = 'none';
    this.angularVelY = 0;
  }

  public startPushback(
    meters: number,
    durationSec: number,
    type: 'flood' | 'tornado' | 'lightning'
  ): number {
    if (this.shieldTimer > 0 && type !== 'flood') {
      // Shield absorbs non-flood pushbacks
      return 0;
    }
    const targetZ = Math.max(18, this.position.z - meters);
    const actualLoss = Math.max(0, Math.round(this.position.z - targetZ));
    this.pushbackStartZ = this.position.z;
    this.pushbackTargetZ = targetZ;
    this.pushbackDuration = durationSec;
    this.pushbackTimer = durationSec;
    this.pushbackType = type;
    this.velocity.set(0, 0, 0);
    return actualLoss;
  }

  public applyImpulse(impulse: THREE.Vector3, damage: number, causeSpin = 0): boolean {
    if (this.pushbackTimer > 0) return false;
    if (this.shieldTimer > 0 && damage > 0) {
      this.velocity.addScaledVector(impulse, 0.2);
      return false;
    }
    this.velocity.add(impulse);
    if (impulse.y > 4) this.grounded = false;
    this.angularVelY += causeSpin;

    if (damage > 0) {
      this.health = Math.max(0, this.health - damage);
      if (this.health <= 0 && this.overheatTimer <= 0) {
        // Temporary Engine Overheat instead of Death!
        this.overheatTimer = 2.4;
      }
    }
    return true;
  }

  public applyAllyNitro(amount = 60): void {
    this.nitro = Math.min(100, this.nitro + amount);
    if (this.pushbackTimer <= 0) {
      const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
      this.velocity.addScaledVector(forward, 13);
    }
  }

  public applyAllyRepair(amount = 55): void {
    this.health = Math.min(100, this.health + amount);
    this.overheatTimer = 0;
  }

  public applyAllyShield(seconds = 6.5): void {
    this.shieldTimer = Math.max(this.shieldTimer, seconds);
  }

  public applyOilSlip(seconds = 2.5): void {
    if (this.shieldTimer > 0 || this.pushbackTimer > 0) return;
    this.oilSlipTimer = Math.max(this.oilSlipTimer, seconds);
    this.angularVelY += (Math.random() > 0.5 ? 1 : -1) * 2.6;
  }

  public applyCrosswind(forceX: number, seconds: number): void {
    this.crosswindForce = forceX;
    this.crosswindTimer = Math.max(this.crosswindTimer, seconds);
  }

  public update(
    dt: number,
    input: VehicleInput,
    track: DesertTrack
  ): { slammed: boolean; pushbackJustEnded: boolean } {
    let slammed = false;
    let pushbackJustEnded = false;
    const clampedDt = Math.min(dt, 0.05);

    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - clampedDt);
    if (this.oilSlipTimer > 0) this.oilSlipTimer = Math.max(0, this.oilSlipTimer - clampedDt);
    if (this.crosswindTimer > 0) {
      this.crosswindTimer = Math.max(0, this.crosswindTimer - clampedDt);
      if (this.crosswindTimer <= 0) this.crosswindForce = 0;
    }
    if (this.slamCooldown > 0) this.slamCooldown = Math.max(0, this.slamCooldown - clampedDt);

    if (this.overheatTimer > 0) {
      this.overheatTimer = Math.max(0, this.overheatTimer - clampedDt);
      if (this.overheatTimer <= 0 && this.health < 65) {
        this.health = 65; // Auto-cools back so run never permanently stalls
      }
    }

    // Handle active Push-Back tumble/washback back down the road
    if (this.pushbackTimer > 0) {
      this.pushbackTimer = Math.max(0, this.pushbackTimer - clampedDt);
      const progress = 1 - this.pushbackTimer / this.pushbackDuration;
      const eased = 1 - Math.pow(1 - progress, 2.2);

      const newZ = THREE.MathUtils.lerp(this.pushbackStartZ, this.pushbackTargetZ, eased);
      const roadX = track.getTrackCenterX(newZ);
      const groundY = track.getGroundHeight(roadX, newZ);

      const arcHeight =
        this.pushbackType === 'tornado'
          ? Math.sin(progress * Math.PI) * 14
          : this.pushbackType === 'flood'
            ? Math.sin(progress * Math.PI) * 5.5
            : Math.sin(progress * Math.PI) * 3.8;

      this.position.set(
        THREE.MathUtils.lerp(this.position.x, roadX, Math.min(1, clampedDt * 5)),
        groundY + arcHeight,
        newZ
      );

      // Dramatic spin while tossed backward, then lands cleanly upright facing +Z!
      if (progress < 0.8) {
        this.heading += clampedDt * (this.pushbackType === 'tornado' ? 11 : 6.5);
        this.roll = Math.sin(progress * Math.PI * 3) * 0.55;
        this.pitch = Math.cos(progress * Math.PI * 2) * 0.3;
      } else {
        this.heading = THREE.MathUtils.lerp(this.heading % (Math.PI * 2), 0, Math.min(1, clampedDt * 14));
        this.roll *= 0.7;
        this.pitch *= 0.7;
      }

      this.speed = Math.abs(this.pushbackStartZ - this.pushbackTargetZ) / this.pushbackDuration;
      this.isBoosting = false;
      this.isDrifting = false;
      this.grounded = arcHeight < 0.35;

      if (this.pushbackTimer <= 0) {
        this.heading = 0;
        this.roll = 0;
        this.pitch = 0;
        this.position.x = track.getTrackCenterX(this.position.z);
        this.position.y = track.getGroundHeight(this.position.x, this.position.z);
        this.velocity.set(0, 0, 18); // Immediate forward momentum so driving resumes smoothly!
        this.health = Math.max(this.health, 75);
        this.overheatTimer = 0;
        this.pushbackType = 'none';
        pushbackJustEnded = true;
      }

      return { slammed: false, pushbackJustEnded };
    }

    const biome = getBiomeForZ(this.position.z, track.getTrackLength());
    const forward = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
    const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));

    // Lateral Q/E Slam dodge
    if ((input.slamLeft || input.slamRight) && this.slamCooldown <= 0) {
      const dir = input.slamLeft ? 1 : -1;
      this.velocity.addScaledVector(right, dir * 13.5);
      this.roll += dir * 0.22;
      this.slamCooldown = 1.1;
      slammed = true;
    }

    // Steering
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    this.steerAngle += (steerInput - this.steerAngle) * Math.min(1, clampedDt * 11);

    const forwardSpeed = this.velocity.dot(forward);
    const speedFactor = THREE.MathUtils.clamp(Math.abs(forwardSpeed) / 14, 0.25, 1.0);
    const driftTurnBonus = input.drift ? 1.45 : 1.0;
    const dirSign = forwardSpeed >= -1 ? 1 : -1;

    this.heading +=
      (this.steerAngle * 2.15 * speedFactor * driftTurnBonus * dirSign + this.angularVelY) * clampedDt;
    this.angularVelY *= Math.max(0, 1 - clampedDt * (this.oilSlipTimer > 0 ? 1.5 : 5.5));

    // Acceleration & Nitro
    const overheatMult = this.overheatTimer > 0 ? 0.45 : 1.0;
    const healthPerf = (0.72 + (this.health / 100) * 0.28) * overheatMult;
    const canBoost = input.boost && this.nitro > 2 && input.forward && this.overheatTimer <= 0;
    this.isBoosting = canBoost;

    if (canBoost) {
      this.nitro = Math.max(0, this.nitro - clampedDt * 26);
    } else {
      const regen = input.drift && Math.abs(forwardSpeed) > 18 ? 17 : 8.5;
      this.nitro = Math.min(100, this.nitro + clampedDt * regen);
    }

    const maxSpeed = (canBoost ? 65 : 50) * healthPerf;
    const accel = (canBoost ? 55 : 35) * healthPerf;

    if (this.grounded) {
      if (input.forward) {
        this.velocity.addScaledVector(forward, accel * clampedDt);
      } else if (input.backward) {
        this.velocity.addScaledVector(forward, -36 * clampedDt);
      }

      const lateralSpeed = this.velocity.dot(right);
      this.isDrifting = input.drift && Math.abs(forwardSpeed) > 14;
      this.driftAmount = Math.abs(lateralSpeed) / 16;

      let grip = 7.4 * biome.gripMultiplier;
      if (this.isDrifting) grip *= 0.34;
      if (this.oilSlipTimer > 0) grip *= 0.16;

      this.velocity.addScaledVector(right, -lateralSpeed * Math.min(1, grip * clampedDt));

      const distFromRoad = Math.abs(this.position.x - track.getTrackCenterX(this.position.z));
      const roadHalf = track.getRoadHalfWidth(this.position.z);
      const drag = distFromRoad > roadHalf + 2 ? 0.62 : 0.26;
      this.velocity.x *= Math.max(0, 1 - drag * clampedDt);
      this.velocity.z *= Math.max(0, 1 - drag * clampedDt);

      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (horizSpeed > maxSpeed) {
        const ratio = maxSpeed / horizSpeed;
        this.velocity.x *= ratio;
        this.velocity.z *= ratio;
      }
    }

    if (this.crosswindTimer > 0) {
      this.velocity.x += this.crosswindForce * clampedDt;
    }

    this.velocity.y -= 28 * clampedDt;
    this.position.addScaledVector(this.velocity, clampedDt);

    // Prevent backing past start
    if (this.position.z < 12) {
      this.position.z = 12;
      this.velocity.z = Math.max(0, this.velocity.z);
    }

    const trackCenter = track.getTrackCenterX(this.position.z);
    const maxOffset = track.getRoadHalfWidth(this.position.z) + 32;
    if (this.position.x > trackCenter + maxOffset) {
      this.position.x = trackCenter + maxOffset;
      this.velocity.x = Math.min(0, this.velocity.x * -0.4);
    } else if (this.position.x < trackCenter - maxOffset) {
      this.position.x = trackCenter - maxOffset;
      this.velocity.x = Math.max(0, this.velocity.x * -0.4);
    }

    const groundY = track.getGroundHeight(this.position.x, this.position.z);
    if (this.position.y <= groundY) {
      const impactY = -this.velocity.y;
      this.position.y = groundY;
      this.velocity.y = impactY > 14 ? impactY * 0.18 : 0;
      this.grounded = true;
    } else if (this.position.y > groundY + 0.45) {
      this.grounded = false;
    }

    const normal = track.getGroundNormal(this.position.x, this.position.z);
    const targetPitch = -normal.dot(forward) * 0.85 + (this.isBoosting ? -0.045 : 0);
    const targetRoll = normal.dot(right) * 0.85 - this.steerAngle * (this.isDrifting ? 0.16 : 0.09);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, clampedDt * 8);
    this.roll += (targetRoll - this.roll) * Math.min(1, clampedDt * 8);

    this.speed = Math.hypot(this.velocity.x, this.velocity.z);
    return { slammed, pushbackJustEnded };
  }
}
