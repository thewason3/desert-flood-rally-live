import { ACTION_META } from '../config/gameConfig';
import type { ChaosAction, GameStats, SaboteurEntry } from '../types/events';

const STORAGE_KEY = 'desert_flood_rally_stats_v2';

export class HudManager {
  public stats: GameStats;

  private readonly statBest = document.getElementById('stat-best')!;
  private readonly statPushbacks = document.getElementById('stat-pushbacks')!;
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
  private readonly waterVignette = document.getElementById('water-vignette')!;
  private readonly deltaPopup = document.getElementById('delta-popup')!;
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
  private readonly endDist = document.getElementById('end-dist')!;
  private readonly endPushbacks = document.getElementById('end-pushbacks')!;
  private readonly endWins = document.getElementById('end-wins')!;

  private bannerTimeout: ReturnType<typeof setTimeout> | null = null;
  private deltaTimeout: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.stats = this.loadStats();
    this.renderStats();
  }

  public recordPushback(): void {
    this.stats.pushbacks += 1;
    this.saveStats();
    this.renderStats();
  }

  public updateBestDistance(meters: number): boolean {
    const rounded = Math.floor(meters);
    if (rounded > this.stats.bestDistance) {
      this.stats.bestDistance = rounded;
      this.saveStats();
      this.renderStats();
      return true;
    }
    return false;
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
  }

  public showVictoryScreen(distance: number): void {
    this.updateBestDistance(distance);
    this.endOverlay.classList.remove('hidden');
    this.endDist.textContent = `${Math.floor(distance).toLocaleString()} m`;
    this.endPushbacks.textContent = String(this.stats.pushbacks);
    this.endWins.textContent = String(this.stats.wins);
  }

  public setWaterSplash(active: boolean): void {
    this.waterVignette.classList.toggle('active', active);
  }

  public showDeltaPopup(text: string, isAlly = false): void {
    this.deltaPopup.textContent = text;
    this.deltaPopup.classList.remove('hidden', 'ally');
    if (isAlly) this.deltaPopup.classList.add('ally');

    this.deltaPopup.style.animation = 'none';
    void this.deltaPopup.offsetWidth;
    this.deltaPopup.style.animation = '';

    if (this.deltaTimeout) clearTimeout(this.deltaTimeout);
    this.deltaTimeout = setTimeout(() => {
      this.deltaPopup.classList.add('hidden');
    }, 2200);
  }

  public showAlertBanner(action: ChaosAction): void {
    const meta = ACTION_META[action.type];
    this.alertIcon.textContent = meta.icon;
    this.alertUser.textContent = `@${action.username}`;
    this.alertAction.textContent = action.label;
    this.alertBanner.classList.remove('hidden', 'ally');
    if (action.isAlly) this.alertBanner.classList.add('ally');

    this.alertBanner.style.animation = 'none';
    void this.alertBanner.offsetWidth;
    this.alertBanner.style.animation = '';

    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => {
      this.alertBanner.classList.add('hidden');
    }, 2400);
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
    this.statBest.textContent = `MÁX: ${this.stats.bestDistance.toLocaleString()}m`;
    this.statPushbacks.textContent = `RETROCESOS: ${this.stats.pushbacks}`;
    this.statWins.textContent = `🏆 ${this.stats.wins}`;
  }

  private loadStats(): GameStats {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameStats>;
        return {
          pushbacks: Number(parsed.pushbacks || 0),
          bestDistance: Number(parsed.bestDistance || 0),
          wins: Number(parsed.wins || 0),
        };
      }
    } catch {
      // Ignore storage error
    }
    return { pushbacks: 0, bestDistance: 0, wins: 0 };
  }

  private saveStats(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.stats));
    } catch {
      // Ignore storage error
    }
  }
}
