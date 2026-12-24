import * as THREE from 'three';
import { ACTION_META, DIFFICULTY_PRESETS, getBiomeForZ } from '../config/gameConfig';
import type {
  ChaosAction,
  DifficultyProfile,
  DisasterType,
  LiveEvent,
  SaboteurEntry,
} from '../types/events';
import type { SoundEngine } from '../audio/SoundEngine';
import type { DesertTrack } from '../world/DesertTrack';
import type { FloodWall } from '../world/FloodWall';
import type { SkyAtmosphere } from '../world/SkyAtmosphere';
import type { RallyCar } from '../vehicle/RallyCar';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import { TornadoEntity } from './TornadoEntity';
import { LightningStrike } from './LightningStrike';
import { HazardEntities } from './HazardEntities';

const BOT_USERNAMES = [
  'carlos_rally99',
  'sofi_troll',
  'el_rayo_vzla',
  'mateo_live',
  'valentina_gg',
  'diego_caos',
  'camila_turbo',
  'juancho_f5',
  'luisa_gifts',
  'santi_drift',
  'alex_tormenta',
  'fer_diluvio',
];

export interface ChaosCallbacks {
  onBanner: (action: ChaosAction) => void;
  onShake: (amount: number) => void;
  onEventLogged: (ev: LiveEvent) => void;
}

export class ChaosDirector {
  public difficulty: DifficultyProfile = 'medium_live';
  public botEnabled = false;
  public lastAttacker = 'El Diluvio';
  public apocalypseTimer = 0;

  private readonly scene: THREE.Scene;
  private readonly sound: SoundEngine;
  private readonly callbacks: ChaosCallbacks;

  private readonly tornadoes: TornadoEntity[] = [];
  private readonly lightnings: LightningStrike[] = [];
  private readonly hazards: HazardEntities;
  private readonly queue: ChaosAction[] = [];
  private readonly saboteurMap = new Map<string, SaboteurEntry>();

  private processCooldown = 0;
  private botTimer = 2.0;
  private ambientTimer = 5.0;
  private recentLightningCombo = 0;
  private recentLightningTimer = 0;

  constructor(scene: THREE.Scene, sound: SoundEngine, callbacks: ChaosCallbacks) {
    this.scene = scene;
    this.sound = sound;
    this.callbacks = callbacks;
    this.hazards = new HazardEntities(scene);
  }

  public reset(): void {
    for (const t of this.tornadoes) t.destroy();
    for (const l of this.lightnings) l.destroy();
    this.tornadoes.length = 0;
    this.lightnings.length = 0;
    this.hazards.clearAll();
    this.queue.length = 0;
    this.apocalypseTimer = 0;
    this.lastAttacker = 'El Diluvio';
    this.botTimer = 2.0;
    this.ambientTimer = 4.5;
  }

  public getTopSaboteurs(limit = 3): SaboteurEntry[] {
    return Array.from(this.saboteurMap.values())
      .sort((a, b) => b.points - a.points)
      .slice(0, limit);
  }

  public enqueueLiveEvent(ev: LiveEvent): void {
    this.callbacks.onEventLogged(ev);
    const meta = ACTION_META[ev.action];

    // Merge rapid identical lightning gifts into chain lightning
    if (ev.action === 'lightning' && this.recentLightningTimer > 0) {
      this.recentLightningCombo++;
    } else if (ev.action === 'lightning') {
      this.recentLightningCombo = 1;
      this.recentLightningTimer = 3.2;
    }

    const intensity =
      ev.action === 'lightning' && this.recentLightningCombo >= 4
        ? 2
        : ev.repeatCount && ev.repeatCount >= 5
          ? 2
          : 1;

    const action: ChaosAction = {
      id: ev.id,
      type: ev.action,
      username: ev.username,
      label: ev.label || meta.label,
      intensity,
      isAlly: meta.isAlly,
      priority: meta.priority,
      coinValue: ev.coinValue || 0,
      timestamp: Date.now(),
    };

    // Cap queue to prevent backlog lag during massive gift storms
    if (this.queue.length >= 16) {
      this.queue.sort((a, b) => b.priority - a.priority);
      this.queue.pop();
    }
    this.queue.push(action);
    this.queue.sort((a, b) => b.priority - a.priority);

    // Track sabotage leaderboard (non-ally events)
    if (!meta.isAlly) {
      const pts = Math.max(10, (ev.coinValue || 1) * 5);
      const existing = this.saboteurMap.get(ev.username);
      if (existing) {
        existing.points += pts;
        existing.events += 1;
        existing.lastAction = meta.icon;
      } else {
        this.saboteurMap.set(ev.username, {
          username: ev.username,
          points: pts,
          events: 1,
          lastAction: meta.icon,
        });
      }
    }
  }

  public triggerManual(type: DisasterType, username = 'Simulador'): void {
    const meta = ACTION_META[type];
    this.enqueueLiveEvent({
      id: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source: 'simulator',
      username,
      action: type,
      label: meta.label,
      isAlly: meta.isAlly,
      coinValue: type === 'apocalypse_f5' ? 500 : type === 'tsunami_surge' ? 100 : type === 'tornado' ? 20 : 5,
    });
  }

  public update(
    dt: number,
    isPlaying: boolean,
    physics: VehiclePhysics,
    car: RallyCar,
    track: DesertTrack,
    flood: FloodWall,
    sky: SkyAtmosphere
  ): void {
    if (!isPlaying) return;

    const preset = DIFFICULTY_PRESETS[this.difficulty];
    if (this.recentLightningTimer > 0) this.recentLightningTimer -= dt;

    // Apocalypse F5 state
    if (this.apocalypseTimer > 0) {
      this.apocalypseTimer = Math.max(0, this.apocalypseTimer - dt);
      sky.setApocalypse(this.apocalypseTimer > 0);
      if (Math.random() < dt * 1.4 && this.lightnings.length < preset.maxLightnings + 1) {
        this.spawnLightningAhead(physics, track, this.lastAttacker);
      }
    } else {
      sky.setApocalypse(false);
    }

    // Optional Auto-Live Bot simulating realistic TikTok viewers
    if (this.botEnabled) {
      this.botTimer -= dt;
      if (this.botTimer <= 0) {
        this.botTimer =
          preset.botEventIntervalMin +
          Math.random() * (preset.botEventIntervalMax - preset.botEventIntervalMin);
        this.spawnBotEvent(physics.position.z / track.getTrackLength());
      }
    }

    // Natural biome hazards scaling toward the final 2 km (1-in-100 endgame intensity)
    const biome = getBiomeForZ(physics.position.z, track.getTrackLength());
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = Math.max(2.2, 6.8 - biome.ambientHazardRate * 14);
      if (Math.random() < biome.ambientHazardRate + 0.25) {
        const rand = Math.random();
        if (rand < 0.45) {
          this.spawnLightningAhead(physics, track, 'Tormenta');
        } else if (rand < 0.8) {
          this.hazards.spawnBoulder(
            track.getTrackCenterX(physics.position.z + 55),
            physics.position.z,
            physics.position.y,
            'Derrumbe',
            2
          );
        } else if (this.tornadoes.length < 1 && physics.position.z > 1200) {
          this.spawnOrUpgradeTornado(physics, track, 'Tormenta', 1);
        }
      }
    }

    // Process queued ChaosActions smoothly
    if (this.processCooldown > 0) this.processCooldown -= dt;
    if (this.queue.length > 0 && this.processCooldown <= 0) {
      const next = this.queue.shift()!;
      this.executeAction(next, physics, car, track, flood, sky, preset.maxTornadoes, preset.maxLightnings);
      this.processCooldown = 0.55;
    }

    // Update Tornadoes
    for (let i = this.tornadoes.length - 1; i >= 0; i--) {
      const t = this.tornadoes[i];
      if (!t.active) {
        this.tornadoes.splice(i, 1);
        continue;
      }
      const res = t.update(
        dt,
        physics.position,
        (z) => track.getTrackCenterX(z),
        (x, z) => track.getGroundHeight(x, z)
      );
      if (res.force.lengthSq() > 0.001) {
        physics.velocity.add(res.force);
        this.callbacks.onShake(0.18);
      }
      if (res.damage > 0) {
        const took = physics.applyImpulse(
          new THREE.Vector3((Math.random() - 0.5) * 9, 5.5, -5),
          res.damage * preset.damageMultiplier,
          res.spin * 10
        );
        if (took) {
          this.lastAttacker = `@${t.username} (Tornado)`;
          car.dentAt(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.9, (Math.random() - 0.5) * 2), 1.1);
          this.sound.playCrash(0.8);
          this.callbacks.onShake(0.65);
        }
      }
    }

    // Update Lightning Strikes
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      const l = this.lightnings[i];
      if (!l.active) {
        this.lightnings.splice(i, 1);
        continue;
      }
      const res = l.update(dt, physics.position);
      if (res.justStruck) {
        sky.triggerFlash(1.0);
        this.sound.playThunderStrike();
        this.callbacks.onShake(res.hitPlayer ? 1.15 : 0.35);
      }
      if (res.hitPlayer) {
        const took = physics.applyImpulse(res.impulse, 18 * preset.damageMultiplier, 2.4);
        if (took) {
          this.lastAttacker = `@${l.username} (Rayo)`;
          car.dentAt(new THREE.Vector3(0, 1.1, 0.8), 1.5);
          this.sound.playCrash(1.1);
        }
      }
    }

    // Update Boulders & Oil Slicks
    const hazRes = this.hazards.update(dt, physics.position, (x, z) => track.getGroundHeight(x, z));
    if (hazRes.boulderHit.hit) {
      const took = physics.applyImpulse(hazRes.boulderHit.impulse, 15 * preset.damageMultiplier, 1.8);
      if (took) {
        this.lastAttacker = `@${hazRes.boulderHit.username} (Roca)`;
        car.dentAt(new THREE.Vector3(0, 0.85, 1.9), 1.4);
        this.sound.playCrash(1.0);
        this.callbacks.onShake(0.85);
      }
    }
    if (hazRes.oilHit.hit) {
      physics.applyOilSlip(2.5);
      this.lastAttacker = `@${hazRes.oilHit.username} (Aceite)`;
      this.callbacks.onShake(0.35);
    }
  }

  private executeAction(
    action: ChaosAction,
    physics: VehiclePhysics,
    car: RallyCar,
    track: DesertTrack,
    flood: FloodWall,
    sky: SkyAtmosphere,
    maxTornadoes: number,
    maxLightnings: number
  ): void {
    this.callbacks.onBanner(action);

    switch (action.type) {
      case 'lightning': {
        const bolts = action.intensity >= 2 ? 3 : 1;
        for (let i = 0; i < bolts; i++) {
          if (this.lightnings.length < maxLightnings + 2) {
            this.spawnLightningAhead(physics, track, action.username, i * 16);
          }
        }
        break;
      }
      case 'tornado': {
        this.spawnOrUpgradeTornado(physics, track, action.username, 1, maxTornadoes);
        this.sound.playTornadoSpawn();
        break;
      }
      case 'boulder': {
        this.hazards.spawnBoulder(
          track.getTrackCenterX(physics.position.z + 45),
          physics.position.z,
          physics.position.y,
          action.username,
          action.intensity >= 2 ? 5 : 3
        );
        break;
      }
      case 'oil_slick': {
        const oz = physics.position.z + 36;
        const ox = track.getTrackCenterX(oz) + (Math.random() - 0.5) * 8;
        this.hazards.spawnOilSlick(ox, oz, track.getGroundHeight(ox, oz), action.username);
        break;
      }
      case 'crosswind': {
        const dir = Math.random() > 0.5 ? 1 : -1;
        physics.applyCrosswind(dir * 22, 3.6);
        this.callbacks.onShake(0.4);
        break;
      }
      case 'gust_surge': {
        const dir = Math.random() > 0.5 ? 1 : -1;
        physics.applyCrosswind(dir * 12, 2.2);
        flood.bumpForward(3.5);
        this.callbacks.onShake(0.25);
        break;
      }
      case 'tsunami_surge': {
        flood.triggerSurge(7.5);
        this.lastAttacker = `@${action.username} (Tsunami)`;
        this.callbacks.onShake(0.75);
        break;
      }
      case 'apocalypse_f5': {
        this.apocalypseTimer = 11;
        sky.setApocalypse(true);
        flood.triggerSurge(9.5);
        this.spawnOrUpgradeTornado(physics, track, action.username, 3, maxTornadoes);
        this.hazards.spawnBoulder(
          track.getTrackCenterX(physics.position.z + 50),
          physics.position.z,
          physics.position.y,
          action.username,
          5
        );
        this.sound.playTornadoSpawn();
        this.callbacks.onShake(1.2);
        this.lastAttacker = `@${action.username} (Apocalipsis F5)`;
        break;
      }
      case 'ally_nitro': {
        physics.applyAllyNitro(60);
        this.sound.playAllyBuff();
        break;
      }
      case 'ally_repair': {
        physics.applyAllyRepair(50);
        car.repairChassis();
        this.sound.playAllyBuff();
        break;
      }
      case 'ally_shield': {
        physics.applyAllyShield(6.5);
        this.sound.playAllyBuff();
        break;
      }
      case 'ally_supercharge': {
        physics.applyAllyNitro(80);
        physics.applyAllyRepair(60);
        physics.applyAllyShield(6.0);
        car.repairChassis();
        this.sound.playAllyBuff();
        break;
      }
    }
  }

  private spawnLightningAhead(
    physics: VehiclePhysics,
    track: DesertTrack,
    username: string,
    extraZ = 0
  ): void {
    const leadZ = physics.position.z + Math.max(24, physics.speed * 0.85) + extraZ;
    const targetX =
      THREE.MathUtils.lerp(physics.position.x, track.getTrackCenterX(leadZ), 0.45) +
      (Math.random() - 0.5) * 6;
    const gy = track.getGroundHeight(targetX, leadZ);
    const strike = new LightningStrike(this.scene, new THREE.Vector3(targetX, gy, leadZ), username);
    this.lightnings.push(strike);
    this.sound.playLightningWarning();
  }

  private spawnOrUpgradeTornado(
    physics: VehiclePhysics,
    track: DesertTrack,
    username: string,
    tier = 1,
    maxTornadoes = 2
  ): void {
    if (this.tornadoes.length >= maxTornadoes) {
      this.tornadoes[0].upgrade(username);
      return;
    }
    const tz = physics.position.z + 52;
    const tx = track.getTrackCenterX(tz) + (Math.random() > 0.5 ? 11 : -11);
    const ty = track.getGroundHeight(tx, tz);
    const t = new TornadoEntity(this.scene, new THREE.Vector3(tx, ty, tz), username, tier);
    this.tornadoes.push(t);
  }

  private spawnBotEvent(progress: number): void {
    const user = BOT_USERNAMES[Math.floor(Math.random() * BOT_USERNAMES.length)];
    const r = Math.random();
    let action: DisasterType = 'lightning';
    let source: LiveEvent['source'] = 'bot';
    let giftName: string | undefined;
    let coinValue = 1;

    // Endgame panic: viewers send bigger gifts when streamer nears 70%+!
    const panicBonus = progress > 0.65 ? 0.14 : 0;

    if (r < 0.14) {
      action = Math.random() < 0.55 ? 'ally_nitro' : 'ally_supercharge';
      giftName = 'Heart Me';
      coinValue = 10;
    } else if (r < 0.34) {
      action = 'gust_surge';
      source = 'like';
      coinValue = 1;
    } else if (r < 0.56) {
      action = 'lightning';
      giftName = 'Rosa';
      coinValue = 1;
    } else if (r < 0.72 - panicBonus * 0.5) {
      action = Math.random() < 0.5 ? 'boulder' : 'oil_slick';
      source = 'comment';
      coinValue = 2;
    } else if (r < 0.89 - panicBonus) {
      action = 'tornado';
      giftName = 'Dona';
      coinValue = 30;
    } else if (r < 0.97 - panicBonus * 0.5) {
      action = 'tsunami_surge';
      giftName = 'Corgi';
      coinValue = 299;
    } else {
      action = 'apocalypse_f5';
      giftName = 'Galaxia';
      coinValue = 1000;
    }

    const meta = ACTION_META[action];
    this.enqueueLiveEvent({
      id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      source,
      username: user,
      giftName,
      coinValue,
      action,
      label: giftName ? `${giftName} → ${meta.label}` : meta.label,
      isAlly: meta.isAlly,
    });
  }
}
