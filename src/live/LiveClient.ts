import { ACTION_META } from '../config/gameConfig';
import type { BridgeStatus, ConnectionMode, DisasterType, LiveEvent } from '../types/events';

export interface LiveClientCallbacks {
  onEvent: (ev: LiveEvent) => void;
  onStatus: (status: BridgeStatus) => void;
}

export class LiveClient {
  private ws: WebSocket | null = null;
  private mode: ConnectionMode = 'offline';
  private callbacks: LiveClientCallbacks;
  private likeAcc = 0;

  constructor(callbacks: LiveClientCallbacks) {
    this.callbacks = callbacks;
  }

  public getMode(): ConnectionMode {
    return this.mode;
  }

  public setOffline(): void {
    this.closeSocket();
    this.mode = 'offline';
    this.callbacks.onStatus({
      mode: 'offline',
      connected: false,
      detail: 'Modo Offline / Simulador activo',
      activeAdapter: 'none',
    });
  }

  public connectTikFinityDirect(url = 'ws://127.0.0.1:21213'): void {
    this.closeSocket();
    this.mode = 'tikfinity_direct';
    this.callbacks.onStatus({
      mode: 'tikfinity_direct',
      connected: false,
      detail: `Conectando directo a TikFinity (${url})...`,
    });

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.callbacks.onStatus({
          mode: 'tikfinity_direct',
          connected: true,
          detail: `Conectado a TikFinity (${url})`,
          activeAdapter: 'tikfinity',
        });
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as { event?: string; data?: Record<string, unknown> };
          if (!msg.event || !msg.data) return;
          this.parseRawTikFinityMessage(msg.event, msg.data);
        } catch {
          // Ignore invalid JSON
        }
      };

      ws.onerror = () => {
        this.callbacks.onStatus({
          mode: 'tikfinity_direct',
          connected: false,
          detail: 'No se detectó TikFinity Desktop en ws://127.0.0.1:21213',
        });
      };

      ws.onclose = () => {
        if (this.mode === 'tikfinity_direct') {
          this.callbacks.onStatus({
            mode: 'tikfinity_direct',
            connected: false,
            detail: 'TikFinity desconectado (abre TikFinity Desktop y reintenta)',
          });
        }
      };
    } catch {
      this.callbacks.onStatus({
        mode: 'tikfinity_direct',
        connected: false,
        detail: 'Error abriendo WebSocket hacia TikFinity',
      });
    }
  }

  public connectBridge(
    bridgeUrl = 'ws://127.0.0.1:8787',
    adapterCommand?: { type: 'connect_tikfinity' | 'connect_direct'; username?: string; apiKey?: string; tikfinityUrl?: string }
  ): void {
    this.closeSocket();
    this.mode = 'bridge_ws';
    this.callbacks.onStatus({
      mode: 'bridge_ws',
      connected: false,
      detail: `Conectando al Bridge Node (${bridgeUrl})...`,
    });

    try {
      const ws = new WebSocket(bridgeUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.callbacks.onStatus({
          mode: 'bridge_ws',
          connected: true,
          detail: `Bridge Node conectado (${bridgeUrl})`,
        });
        if (adapterCommand) {
          ws.send(JSON.stringify(adapterCommand));
        }
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            event?: LiveEvent;
            connected?: boolean;
            detail?: string;
            activeAdapter?: 'none' | 'tikfinity' | 'tiktok_direct';
            username?: string;
          };
          if (msg.type === 'live_event' && msg.event) {
            this.callbacks.onEvent(msg.event);
          } else if (msg.type === 'status') {
            this.callbacks.onStatus({
              mode: 'bridge_ws',
              connected: Boolean(msg.connected),
              detail: msg.detail || 'Bridge activo',
              activeAdapter: msg.activeAdapter,
              username: msg.username,
            });
          }
        } catch {
          // Ignore malformed bridge packet
        }
      };

      ws.onerror = () => {
        this.callbacks.onStatus({
          mode: 'bridge_ws',
          connected: false,
          detail: 'Bridge Node no encontrado. Ejecuta "npm run dev:all" en tu PC.',
        });
      };

      ws.onclose = () => {
        if (this.mode === 'bridge_ws') {
          this.callbacks.onStatus({
            mode: 'bridge_ws',
            connected: false,
            detail: 'Bridge Node desconectado.',
          });
        }
      };
    } catch {
      this.callbacks.onStatus({
        mode: 'bridge_ws',
        connected: false,
        detail: 'No se pudo conectar al Bridge Node.',
      });
    }
  }

  public sendBridgeCommand(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.mode === 'bridge_ws') {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private closeSocket(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
  }

  private parseRawTikFinityMessage(event: string, data: Record<string, unknown>): void {
    const username = String(data.uniqueId || data.nickname || 'Viewer');
    if (event === 'gift') {
      if (data.giftType === 1 && data.repeatEnd === false) return;
      const giftName = String(data.giftName || 'Gift');
      const coins = Number(data.diamondCount ?? data.coins ?? 1) * Number(data.repeatCount ?? 1);
      let action: DisasterType = 'lightning';
      if (['heart me', 'finger heart', 'perfume', 'love you'].includes(giftName.toLowerCase())) {
        action = 'ally_supercharge';
      } else if (coins >= 500) {
        action = 'apocalypse_f5';
      } else if (coins >= 100) {
        action = 'tsunami_surge';
      } else if (coins >= 10) {
        action = 'tornado';
      }
      const meta = ACTION_META[action];
      this.callbacks.onEvent({
        id: `tf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        source: 'gift',
        username,
        giftName,
        coinValue: coins,
        action,
        label: `${giftName} → ${meta.label}`,
        isAlly: meta.isAlly,
      });
    } else if (event === 'like') {
      this.likeAcc += Number(data.likeCount ?? 1);
      if (this.likeAcc >= 50) {
        this.likeAcc %= 50;
        const meta = ACTION_META.gust_surge;
        this.callbacks.onEvent({
          id: `tf_like_${Date.now()}`,
          timestamp: Date.now(),
          source: 'like',
          username,
          action: 'gust_surge',
          label: '50 Likes → Presión',
          isAlly: meta.isAlly,
        });
      }
    } else if (event === 'chat') {
      const comment = String(data.comment || '').toLowerCase();
      const map: Record<string, DisasterType> = {
        rayo: 'lightning',
        tornado: 'tornado',
        roca: 'boulder',
        aceite: 'oil_slick',
        viento: 'crosswind',
        ola: 'tsunami_surge',
        turbo: 'ally_nitro',
        reparar: 'ally_repair',
      };
      for (const [kw, action] of Object.entries(map)) {
        if (comment.includes(kw)) {
          const meta = ACTION_META[action];
          this.callbacks.onEvent({
            id: `tf_chat_${Date.now()}`,
            timestamp: Date.now(),
            source: 'comment',
            username,
            comment,
            action,
            label: `Chat "${kw.toUpperCase()}"`,
            isAlly: meta.isAlly,
          });
          break;
        }
      }
    }
  }
}
