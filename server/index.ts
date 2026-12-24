import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { DisasterType, LiveEvent } from '../src/types/events.ts';
import { EventNormalizer } from './eventNormalizer.ts';
import { TikFinityAdapter } from './adapters/tikfinity.ts';
import { TikTokDirectAdapter } from './adapters/tiktokDirect.ts';

const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 8787);
const DEFAULT_TIKFINITY_URL = process.env.TIKFINITY_WS_URL || 'ws://127.0.0.1:21213';
const ENV_TIKTOK_USERNAME = process.env.TIKTOK_USERNAME || '';
const ENV_EULER_API_KEY = process.env.EULER_API_KEY || '';

const normalizer = new EventNormalizer();

let activeAdapter: 'none' | 'tikfinity' | 'tiktok_direct' = 'none';
let adapterConnected = false;
let statusDetail = 'Bridge listo (esperando selección de fuente)';

const clients = new Set<WebSocket>();

function broadcast(payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

function broadcastStatus(): void {
  broadcast({
    type: 'status',
    connected: adapterConnected,
    detail: statusDetail,
    activeAdapter,
    username: directAdapter.getUsername() || undefined,
  });
}

function handleLiveEvent(ev: LiveEvent): void {
  broadcast({ type: 'live_event', event: ev });
}

const tikfinityAdapter = new TikFinityAdapter(DEFAULT_TIKFINITY_URL, normalizer, {
  onEvent: handleLiveEvent,
  onStatus: (connected, detail) => {
    if (activeAdapter !== 'tikfinity') return;
    adapterConnected = connected;
    statusDetail = detail;
    broadcastStatus();
  },
});

const directAdapter = new TikTokDirectAdapter(normalizer, {
  onEvent: handleLiveEvent,
  onStatus: (connected, detail) => {
    if (activeAdapter !== 'tiktok_direct') return;
    adapterConnected = connected;
    statusDetail = detail;
    broadcastStatus();
  },
});

function disconnectAllAdapters(): void {
  tikfinityAdapter.disconnect();
  directAdapter.disconnect();
  activeAdapter = 'none';
  adapterConnected = false;
  statusDetail = 'Bridge en espera';
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');

  if (req.url === '/health') {
    res.writeHead(200);
    res.end(
      JSON.stringify({
        ok: true,
        port: BRIDGE_PORT,
        activeAdapter,
        connected: adapterConnected,
        detail: statusDetail,
        clients: clients.size,
      })
    );
    return;
  }

  if (req.url === '/mapping') {
    res.writeHead(200);
    res.end(JSON.stringify(normalizer.getConfig(), null, 2));
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(
    JSON.stringify({
      type: 'status',
      connected: adapterConnected,
      detail: statusDetail,
      activeAdapter,
      username: directAdapter.getUsername() || undefined,
    })
  );

  ws.on('message', (raw) => {
    try {
      const cmd = JSON.parse(raw.toString()) as {
        type?: string;
        tikfinityUrl?: string;
        username?: string;
        apiKey?: string;
        action?: DisasterType;
      };

      if (cmd.type === 'connect_tikfinity') {
        disconnectAllAdapters();
        activeAdapter = 'tikfinity';
        tikfinityAdapter.connect(cmd.tikfinityUrl || DEFAULT_TIKFINITY_URL);
      } else if (cmd.type === 'connect_direct') {
        disconnectAllAdapters();
        activeAdapter = 'tiktok_direct';
        void directAdapter.connect(cmd.username || ENV_TIKTOK_USERNAME, cmd.apiKey || ENV_EULER_API_KEY);
      } else if (cmd.type === 'disconnect') {
        disconnectAllAdapters();
        broadcastStatus();
      } else if (cmd.type === 'simulate_event' && cmd.action) {
        const ev: LiveEvent = {
          id: `bridge_sim_${Date.now()}`,
          timestamp: Date.now(),
          source: 'simulator',
          username: cmd.username || 'BridgeTest',
          action: cmd.action,
          label: `Bridge Test → ${cmd.action}`,
          isAlly: cmd.action.startsWith('ally_'),
          coinValue: 10,
        };
        handleLiveEvent(ev);
      }
    } catch {
      // Ignore invalid client command
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
  });
});

server.listen(BRIDGE_PORT, '127.0.0.1', () => {
  console.log(`[TikTok Bridge] Escuchando en http://127.0.0.1:${BRIDGE_PORT} y ws://127.0.0.1:${BRIDGE_PORT}`);
  if (ENV_TIKTOK_USERNAME) {
    activeAdapter = 'tiktok_direct';
    void directAdapter.connect(ENV_TIKTOK_USERNAME, ENV_EULER_API_KEY);
  }
});
