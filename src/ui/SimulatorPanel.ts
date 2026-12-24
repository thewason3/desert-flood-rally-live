import type { BridgeStatus, DifficultyProfile, DisasterType, LiveEvent } from '../types/events';

export interface SimulatorPanelCallbacks {
  onTrigger: (action: DisasterType) => void;
  onBotToggle: (enabled: boolean) => void;
  onAutoRestartToggle: (enabled: boolean) => void;
  onDifficultyChange: (profile: DifficultyProfile) => void;
  onTrackLengthChange: (length: number) => void;
  onConnectOffline: () => void;
  onConnectTikFinityDirect: () => void;
  onConnectBridgeDirect: (username: string, apiKey: string) => void;
  onConnectBridgeTikFinity: () => void;
}

export class SimulatorPanel {
  private readonly drawer = document.getElementById('sim-drawer')!;
  private readonly toggleBtn = document.getElementById('btn-sim-toggle')!;
  private readonly closeBtn = document.getElementById('btn-sim-close')!;
  private readonly botCheckbox = document.getElementById('sim-bot-toggle') as HTMLInputElement;
  private readonly startBotCheckbox = document.getElementById('start-bot-toggle') as HTMLInputElement;
  private readonly autoRestartCheckbox = document.getElementById('sim-autorestart-toggle') as HTMLInputElement;
  private readonly difficultySelect = document.getElementById('sim-difficulty') as HTMLSelectElement;
  private readonly trackModeSelect = document.getElementById('sim-track-mode') as HTMLSelectElement;
  private readonly statusPill = document.getElementById('conn-status-pill')!;
  private readonly userInput = document.getElementById('input-tiktok-user') as HTMLInputElement;
  private readonly apiKeyInput = document.getElementById('input-euler-key') as HTMLInputElement;
  private readonly logEl = document.getElementById('event-log')!;

  constructor(callbacks: SimulatorPanelCallbacks) {
    this.toggleBtn.addEventListener('click', () => this.toggle());
    this.closeBtn.addEventListener('click', () => this.close());

    // Manual disaster buttons
    document.querySelectorAll<HTMLButtonElement>('.sim-btn[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action as DisasterType;
        if (action) callbacks.onTrigger(action);
      });
    });

    // Sync bot checkboxes between Start screen and Drawer
    const syncBot = (checked: boolean) => {
      this.botCheckbox.checked = checked;
      this.startBotCheckbox.checked = checked;
      callbacks.onBotToggle(checked);
    };
    this.botCheckbox.addEventListener('change', () => syncBot(this.botCheckbox.checked));
    this.startBotCheckbox.addEventListener('change', () => syncBot(this.startBotCheckbox.checked));

    this.autoRestartCheckbox.addEventListener('change', () => {
      callbacks.onAutoRestartToggle(this.autoRestartCheckbox.checked);
    });

    this.difficultySelect.addEventListener('change', () => {
      callbacks.onDifficultyChange(this.difficultySelect.value as DifficultyProfile);
    });

    this.trackModeSelect.addEventListener('change', () => {
      callbacks.onTrackLengthChange(Number(this.trackModeSelect.value));
    });

    document.getElementById('btn-conn-offline')?.addEventListener('click', () => {
      callbacks.onConnectOffline();
    });

    document.getElementById('btn-conn-tikfinity')?.addEventListener('click', () => {
      callbacks.onConnectTikFinityDirect();
    });

    document.getElementById('btn-conn-bridge-direct')?.addEventListener('click', () => {
      callbacks.onConnectBridgeDirect(this.userInput.value.trim(), this.apiKeyInput.value.trim());
    });

    document.getElementById('btn-conn-bridge-tf')?.addEventListener('click', () => {
      callbacks.onConnectBridgeTikFinity();
    });
  }

  public toggle(): void {
    this.drawer.classList.toggle('hidden');
  }

  public close(): void {
    this.drawer.classList.add('hidden');
  }

  public isOpen(): boolean {
    return !this.drawer.classList.contains('hidden');
  }

  public updateConnectionStatus(status: BridgeStatus): void {
    this.statusPill.textContent = `${status.connected ? '●' : '○'} ${status.detail}`;
    this.statusPill.className = `conn-pill ${status.connected ? 'connected' : 'offline'}`;
  }

  public appendLog(ev: LiveEvent): void {
    const div = document.createElement('div');
    div.className = `log-item ${ev.isAlly ? 'ally' : 'hostile'}`;
    div.textContent = `@${ev.username}: ${ev.label}`;
    this.logEl.prepend(div);
    while (this.logEl.children.length > 25) {
      this.logEl.lastChild?.remove();
    }
  }
}
