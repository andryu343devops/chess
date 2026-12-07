import type { ClientMessage, ServerMessage } from '../types/online';

const WS_URL_STORAGE_KEY = 'chess.wsUrl.v1';
const SEAT_TOKEN_PREFIX = 'chess.seatToken.';

export type OnlineConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

export function getDefaultWsUrl(): string {
  if (typeof window === 'undefined') {
    return 'ws://127.0.0.1:8787/ws';
  }

  const params = new URLSearchParams(window.location.search);
  const queryWs = params.get('ws')?.trim();
  if (queryWs) return queryWs;

  try {
    const saved = localStorage.getItem(WS_URL_STORAGE_KEY)?.trim();
    if (saved) return saved;
  } catch {
    // ignore storage errors
  }

  const envWs = import.meta.env.VITE_WS_URL as string | undefined;
  if (envWs && envWs.trim()) {
    return envWs.trim();
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return `${protocol}//${host}:8787/ws`;
  }

  return `${protocol}//${window.location.host}/ws`;
}

export function saveWsUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (trimmed) {
      localStorage.setItem(WS_URL_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(WS_URL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function saveSeatToken(roomCode: string, token: string): void {
  try {
    sessionStorage.setItem(`${SEAT_TOKEN_PREFIX}${roomCode.toUpperCase()}`, token);
  } catch {
    // ignore
  }
}

export function loadSeatToken(roomCode: string): string | undefined {
  try {
    return sessionStorage.getItem(`${SEAT_TOKEN_PREFIX}${roomCode.toUpperCase()}`) ?? undefined;
  } catch {
    return undefined;
  }
}

export function extractRoomCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';

  try {
    if (trimmed.includes('://') || trimmed.includes('room=')) {
      const url = trimmed.includes('://')
        ? new URL(trimmed)
        : new URL(trimmed.startsWith('?') ? `http://dummy.local/${trimmed}` : `http://dummy.local/?${trimmed}`);
      const param = url.searchParams.get('room');
      if (param) {
        return param.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      }
    }
  } catch {
    // fallback to raw parsing
  }

  return trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export interface OnlineClientHandlers {
  onStatusChange: (status: OnlineConnectionStatus) => void;
  onMessage: (message: ServerMessage) => void;
  onSocketError?: (message: string) => void;
}

export class OnlineChessClient {
  private ws: WebSocket | null = null;
  private url: string = '';
  private handlers: OnlineClientHandlers;
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private activeRoom: { roomCode: string; seatToken?: string } | null = null;
  private pendingOnOpen: ClientMessage | null = null;

  constructor(handlers: OnlineClientHandlers) {
    this.handlers = handlers;
  }

  public setActiveRoom(roomCode: string | null, seatToken?: string): void {
    if (!roomCode) {
      this.activeRoom = null;
    } else {
      this.activeRoom = { roomCode, seatToken };
    }
  }

  public connectAndSend(url: string, initialMessage: ClientMessage): void {
    this.disconnect();
    this.url = url.trim();
    this.manualClose = false;
    this.reconnectAttempt = 0;
    this.pendingOnOpen = initialMessage;
    this.openSocket(false);
  }

  private openSocket(isReconnect: boolean): void {
    if (typeof window === 'undefined' || !this.url) return;

    this.handlers.onStatusChange(isReconnect ? 'reconnecting' : 'connecting');

    let socket: WebSocket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.handlers.onSocketError?.('Некорректный адрес WebSocket-сервера.');
      this.handlers.onStatusChange('disconnected');
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.reconnectAttempt = 0;
      this.handlers.onStatusChange('connected');

      if (this.pendingOnOpen) {
        const msg = this.pendingOnOpen;
        this.pendingOnOpen = null;
        this.send(msg);
      } else if (isReconnect && this.activeRoom) {
        this.send({
          type: 'join_room',
          roomCode: this.activeRoom.roomCode,
          seatToken: this.activeRoom.seatToken,
        });
      }
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
      try {
        const parsed = JSON.parse(String(event.data)) as ServerMessage;
        this.handlers.onMessage(parsed);
      } catch {
        // ignore malformed packets
      }
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      if (!this.activeRoom) {
        this.handlers.onSocketError?.(
          'Не удалось подключиться к онлайн-серверу. Проверьте адрес сервера и что он запущен.'
        );
      }
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;

      if (this.manualClose || !this.activeRoom) {
        this.handlers.onStatusChange('disconnected');
        return;
      }

      this.handlers.onStatusChange('reconnecting');
      const delay = Math.min(8000, 800 * Math.pow(1.6, this.reconnectAttempt));
      this.reconnectAttempt += 1;

      this.reconnectTimer = window.setTimeout(() => {
        if (!this.manualClose && this.activeRoom) {
          this.openSocket(true);
        }
      }, delay);
    };
  }

  public send(message: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(message));
    return true;
  }

  public disconnect(): void {
    this.manualClose = true;
    this.activeRoom = null;
    this.pendingOnOpen = null;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.close();
    }
    this.handlers.onStatusChange('disconnected');
  }
}
