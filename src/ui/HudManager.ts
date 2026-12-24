import { ACTION_META } from '../config/gameConfig';
import type { ChaosAction, GameStats, SaboteurEntry } from '../types/events';

const STORAGE_KEY = 'desert_flood_rally_stats_v1';

export class HudManager {
  public stats: GameStats;

  private readonly statAttempt = document.getElementById('stat-attempt')!;
  private readonly statBest = document.getElementById('stat-best')!;
  private readonly statWins = document.getElementById('stat-wins')!;
  private readonly biomeName = document.getElementById('biome-name')!;
  private readonly distanceText = document.getElementById('distance-text')!;
  private readonly floodFill = document.getElementById('flood-fill')!;
  private readonly floodMarker = document.getElementById('flood-marker')!;
  private readonly carMarker = document.getElementById('car-marker')!;
  private readonly floodMeter = document.getElementById('flood-meter')!;
  private readonly floodProxBar = document.getElementById('flood-proximity-bar')!;
  private readonly floodDist = document.getElementById('flood-distance')!;
  private readonly dangerVignette = document.getElementById('danger-vignette')!;
  private readonly speedVal = document.getElementById('speed-val')!;
  private readonly nitroBar = document.getElementById('nitro-bar')!;
  private readonly healthBar = document.getElementById('health-bar')!;
  private readonly saboteurBoard = document.getElementById('saboteur-board')!;
  private readonly saboteurList = document.getElementById('saboteur-list')!;
  private readonly alertBanner = document.getElementById('alert-banner')!;
  private readonly alertIcon = document.getElementById('alert-icon')!;
  private readonly alertUser = document.getElementById('alert-user')!;
  private readonly alertAction = document.getElementById('alert-action')!;

  private readonly startOverlay = document.getElementById('start-overlay')!;
  private readonly endOverlay = document.getElementById('end-overlay')!;
  private readonly endKicker = document.getElementById('end-kicker')!;
  private readonly endTitle = document.getElementById('end-title')!;
  private readonly endReason = document.getElementById('end-reason')!;
  private readonly endDist = document.getElementById('end-dist')!;
  private readonly endBest = document.getElementById('end-best')!;
  private readonly endAttempt = document.getElementById('end-attempt')!;
  private readonly autoRestartMsg = document.getElementById('auto-restart-msg')!;

  private bannerTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.stats = this.loadStats();
    this.renderStats();
  }

  public recordNewAttempt(): void {
    this.stats.attempts += 1;
    this.saveStats();
    this.renderStats();
  }

  public updateBestDistance(meters: number): void {
    const rounded = Math.floor(meters);
    if (rounded > this.stats.bestDistance) {
      this.stats.bestDistance = rounded;
      this.saveStats();
      this.renderStats();
    }
  }

  public recordWin(): void {
    this.stats.wins += 1;
    this.saveStats();
    this.renderStats();
  }

  public hideStartScreen(): void {
    this.startOverlay.classList.add('hidden');
  }

  public hideEndScreen(): void {
    this.endOverlay.classList.add('hidden');
    this.autoRestartMsg.classList.add('hidden');
  }

  public showEndScreen(params: {
    victory: boolean;
    distance: number;
    reason: string;
    autoRestart: boolean;
  }): void {
    this.updateBestDistance(params.distance);
    this.endOverlay.classList.remove('hidden');

    if (params.victory) {
      this.endKicker.textContent = '¡1 EN 100 LOGRADO! LLEGASTE AL ARCA';
      this.endKicker.className = 'modal-kicker victory';
      this.endTitle.textContent = '¡VICTORIA ÉPICA!';
    } else {
      this.endKicker.textContent = 'TRAGADO POR EL DILUVIO';
      this.endKicker.className = 'modal-kicker danger';
      this.endTitle.textContent = 'INTENTO FALLIDO';
    }

    this.endReason.textContent = params.reason;
    this.endDist.textContent = `${Math.floor(params.distance).toLocaleString()} m`;
    this.endBest.textContent = `${this.stats.bestDistance.toLocaleString()} m`;
    this.endAttempt.textContent = `#${this.stats.attempts}`;

    if (params.autoRestart) {
      this.autoRestartMsg.classList.remove('hidden');
    } else {
      this.autoRestartMsg.classList.add('hidden');
    }
  }

  public showAlertBanner(action: ChaosAction): void {
    const meta = ACTION_META[action.type];
    this.alertIcon.textContent = meta.icon;
    this.alertUser.textContent = `@${action.username}`;
    this.alertAction.textContent = action.label;
    this.alertBanner.classList.remove('hidden', 'ally');
    if (action.isAlly) this.alertBanner.classList.add('ally');

    // Re-trigger animation
    this.alertBanner.style.animation = 'none';
    void this.alertBanner.offsetWidth;
    this.alertBanner.style.animation = '';

    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => {
      this.alertBanner.classList.add('hidden');
    }, 2600);
  }

  public updateTelemetry(params: {
    distance: number;
    trackLength: number;
    floodZ: number;
    biomeName: string;
    speedMps: number;
    nitro: number;
    health: number;
    saboteurs: SaboteurEntry[];
  }): void {
    const dist = Math.max(0, Math.min(params.trackLength, params.distance));
    const carPct = (dist / params.trackLength) * 100;
    const floodPct = Math.max(0, Math.min(100, (params.floodZ / params.trackLength) * 100));

    this.biomeName.textContent = params.biomeName;
    this.distanceText.textContent = `${Math.floor(dist).toLocaleString()} m / ${params.trackLength.toLocaleString()} m`;
    this.carMarker.style.left = `${carPct}%`;
    this.floodMarker.style.left = `${floodPct}%`;
    this.floodFill.style.width = `${floodPct}%`;

    const gap = Math.max(0, dist - params.floodZ);
    this.floodDist.textContent = `${Math.floor(gap)} m`;
    const dangerPct = Math.max(5, Math.min(100, (1 - gap / 150) * 100));
    this.floodProxBar.style.width = `${dangerPct}%`;

    const isCritical = gap < 42;
    this.floodMeter.classList.toggle('danger', isCritical);
    this.dangerVignette.classList.toggle('critical', isCritical);

    this.speedVal.textContent = String(Math.round(params.speedMps * 3.6));
    this.nitroBar.style.width = `${Math.max(0, Math.min(100, params.nitro))}%`;
    this.healthBar.style.width = `${Math.max(0, Math.min(100, params.health))}%`;
    this.healthBar.style.background =
      params.health < 35
        ? 'linear-gradient(90deg, #dc2626, #f87171)'
        : params.health < 65
          ? 'linear-gradient(90deg, #d97706, #fbbf24)'
          : 'linear-gradient(90deg, #22c55e, #86efac)';

    if (params.saboteurs.length > 0) {
      this.saboteurBoard.classList.remove('hidden');
      this.saboteurList.innerHTML = params.saboteurs
        .map(
          (s, idx) =>
            `<div class="saboteur-row"><span>${idx + 1}. @${s.username.slice(0, 12)}</span><span>${s.lastAction} ${s.points}</span></div>`
        )
        .join('');
    }
  }

  private renderStats(): void {
    this.statAttempt.textContent = `INTENTO #${this.stats.attempts}`;
    this.statBest.textContent = `RÉCORD: ${this.stats.bestDistance.toLocaleString()}m`;
    this.statWins.textContent = `🏆 ${this.stats.wins}`;
  }

  private loadStats(): GameStats {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameStats>;
        return {
          attempts: Number(parsed.attempts || 0),
          bestDistance: Number(parsed.bestDistance || 0),
          wins: Number(parsed.wins || 0),
        };
      }
    } catch {
      // Ignore storage error
    }
    return { attempts: 0, bestDistance: 0, wins: 0 };
  }

  private saveStats(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats));
    } catch {
      // Ignore storage error
    }
  }
}
