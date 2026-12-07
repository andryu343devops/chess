import crypto from 'node:crypto';
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { createChessFromMoves, moveToUci } from '../src/engine/chessSession';
import {
  applyMoveClock,
  createInitialClock,
  getTimeControlPreset,
  tickClock,
} from '../src/engine/clockUtils';
import type { ClockState, ColorChoice, MoveRecord, PlayerColor, TimeControlId } from '../src/types/chess';
import type { OnlineRoomSnapshot, OnlineRoomStatus } from '../src/types/online';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_MAX_IDLE_MS = 2 * 60 * 60 * 1000;

interface SeatInfo {
  token: string;
  claimed: boolean;
}

interface RoomState {
  roomCode: string;
  status: OnlineRoomStatus;
  timeControlId: TimeControlId;
  allowHints: boolean;
  chess: Chess;
  moves: MoveRecord[];
  clock: ClockState;
  lastClockTickAt: number;
  seats: Record<PlayerColor, SeatInfo>;
  presence: Record<PlayerColor, boolean>;
  timeoutLoser: PlayerColor | null;
  resignedBy: PlayerColor | null;
  agreedDraw: boolean;
  pendingUndoFrom: PlayerColor | null;
  pendingDrawFrom: PlayerColor | null;
  pendingRematchFrom: PlayerColor | null;
  lastActivityAt: number;
}

export interface RoomError {
  code: string;
  message: string;
}

export type JoinRoomResult =
  | {
      ok: true;
      roomCode: string;
      seatToken: string;
      yourColor: PlayerColor;
      state: OnlineRoomSnapshot;
    }
  | { ok: false; error: RoomError };

export type ActionResult =
  | {
      ok: true;
      state: OnlineRoomSnapshot;
      swappedColors?: boolean;
      seatTokens?: Record<PlayerColor, string>;
    }
  | {
      ok: false;
      error: RoomError;
      stateChanged?: boolean;
      state?: OnlineRoomSnapshot;
    };

function generateToken(): string {
  return crypto.randomBytes(12).toString('hex');
}

function resolveColor(choice: ColorChoice): PlayerColor {
  if (choice === 'random') {
    return Math.random() < 0.5 ? 'w' : 'b';
  }
  return choice;
}

export class RoomManager {
  private rooms = new Map<string, RoomState>();

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    return `${Date.now().toString(36).toUpperCase().slice(-6)}`;
  }

  private getSnapshot(room: RoomState, now: number): OnlineRoomSnapshot {
    let liveClock = room.clock;
    if (room.status === 'playing' && room.clock.running && room.clock.active) {
      liveClock = tickClock(room.clock, Math.max(0, now - room.lastClockTickAt)).nextClock;
    }

    return {
      roomCode: room.roomCode,
      status: room.status,
      timeControlId: room.timeControlId,
      allowHints: room.allowHints,
      moves: room.moves,
      clock: {
        w: liveClock.w,
        b: liveClock.b,
        active: liveClock.active,
        running: liveClock.running,
        serverNow: now,
      },
      presence: { ...room.presence },
      timeoutLoser: room.timeoutLoser,
      resignedBy: room.resignedBy,
      agreedDraw: room.agreedDraw,
      pendingUndoFrom: room.pendingUndoFrom,
      pendingDrawFrom: room.pendingDrawFrom,
      pendingRematchFrom: room.pendingRematchFrom,
    };
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getRoomSnapshot(rawCode: string, now = Date.now()): OnlineRoomSnapshot | null {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) return null;
    return this.getSnapshot(room, now);
  }

  public createRoom(
    options: {
      colorChoice: ColorChoice;
      timeControlId: TimeControlId;
      allowHints: boolean;
    },
    now = Date.now()
  ): {
    roomCode: string;
    seatToken: string;
    yourColor: PlayerColor;
    state: OnlineRoomSnapshot;
  } {
    const roomCode = this.generateRoomCode();
    const creatorColor = resolveColor(options.colorChoice);
    const otherColor: PlayerColor = creatorColor === 'w' ? 'b' : 'w';
    const creatorToken = generateToken();
    const otherToken = generateToken();

    const room: RoomState = {
      roomCode,
      status: 'waiting',
      timeControlId: options.timeControlId,
      allowHints: Boolean(options.allowHints),
      chess: new Chess(),
      moves: [],
      clock: createInitialClock(options.timeControlId),
      lastClockTickAt: now,
      seats: {
        [creatorColor]: { token: creatorToken, claimed: true },
        [otherColor]: { token: otherToken, claimed: false },
      } as Record<PlayerColor, SeatInfo>,
      presence: {
        w: creatorColor === 'w',
        b: creatorColor === 'b',
      },
      timeoutLoser: null,
      resignedBy: null,
      agreedDraw: false,
      pendingUndoFrom: null,
      pendingDrawFrom: null,
      pendingRematchFrom: null,
      lastActivityAt: now,
    };

    this.rooms.set(roomCode, room);

    return {
      roomCode,
      seatToken: creatorToken,
      yourColor: creatorColor,
      state: this.getSnapshot(room, now),
    };
  }

  public joinRoom(rawCode: string, seatToken?: string, now = Date.now()): JoinRoomResult {
    const code = rawCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return {
        ok: false,
        error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' },
      };
    }

    let assignedColor: PlayerColor | null = null;

    if (seatToken) {
      if (room.seats.w.token === seatToken) {
        assignedColor = 'w';
      } else if (room.seats.b.token === seatToken) {
        assignedColor = 'b';
      }
    }

    if (!assignedColor) {
      if (!room.seats.w.claimed) {
        assignedColor = 'w';
      } else if (!room.seats.b.claimed) {
        assignedColor = 'b';
      }
    }

    if (!assignedColor) {
      return {
        ok: false,
        error: { code: 'ROOM_FULL', message: 'Комната уже заполнена' },
      };
    }

    room.seats[assignedColor].claimed = true;
    room.presence[assignedColor] = true;
    room.lastActivityAt = now;

    if (room.status === 'waiting' && room.seats.w.claimed && room.seats.b.claimed) {
      room.status = 'playing';
      room.lastClockTickAt = now;
    }

    return {
      ok: true,
      roomCode: room.roomCode,
      seatToken: room.seats[assignedColor].token,
      yourColor: assignedColor,
      state: this.getSnapshot(room, now),
    };
  }

  public disconnectClient(rawCode: string, color: PlayerColor, now = Date.now()): OnlineRoomSnapshot | null {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) return null;

    room.presence[color] = false;
    room.lastActivityAt = now;
    return this.getSnapshot(room, now);
  }

  private settleClock(room: RoomState, now: number): PlayerColor | null {
    if (room.status !== 'playing' || !room.clock.running || !room.clock.active) {
      room.lastClockTickAt = now;
      return null;
    }

    const elapsed = Math.max(0, now - room.lastClockTickAt);
    const { nextClock, timedOutColor } = tickClock(room.clock, elapsed);
    room.clock = nextClock;
    room.lastClockTickAt = now;

    if (timedOutColor) {
      room.timeoutLoser = timedOutColor;
      room.status = 'finished';
      room.pendingUndoFrom = null;
      room.pendingDrawFrom = null;
      return timedOutColor;
    }

    return null;
  }

  public makeMove(
    rawCode: string,
    color: PlayerColor,
    moveInput: {
      from: Square;
      to: Square;
      promotion?: Extract<PieceSymbol, 'q' | 'r' | 'b' | 'n'>;
    },
    now = Date.now()
  ): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }

    if (room.status !== 'playing') {
      return {
        ok: false,
        error: { code: 'NOT_PLAYING', message: 'Партия сейчас не активна' },
      };
    }

    if (room.chess.turn() !== color) {
      return { ok: false, error: { code: 'NOT_YOUR_TURN', message: 'Сейчас ход соперника' } };
    }

    const timedOut = this.settleClock(room, now);
    if (timedOut) {
      return {
        ok: false,
        stateChanged: true,
        state: this.getSnapshot(room, now),
        error: { code: 'TIMEOUT', message: 'Время вышло' },
      };
    }

    let moveResult;
    try {
      moveResult = room.chess.move({
        from: moveInput.from,
        to: moveInput.to,
        promotion: moveInput.promotion,
      });
    } catch {
      return { ok: false, error: { code: 'INVALID_MOVE', message: 'Недопустимый ход' } };
    }

    const preset = getTimeControlPreset(room.timeControlId);
    const hasClock = preset.initialMs > 0;
    const isGameOver = room.chess.isGameOver();
    const nextClock = applyMoveClock(room.clock, color, preset.incrementMs, hasClock, isGameOver);

    const record: MoveRecord = {
      san: moveResult.san,
      uci: moveToUci(moveResult),
      from: moveResult.from,
      to: moveResult.to,
      color,
      promotion: moveResult.promotion,
      fenAfter: room.chess.fen(),
      clockAfter: {
        w: nextClock.w,
        b: nextClock.b,
      },
    };

    room.moves.push(record);
    room.clock = nextClock;
    room.lastClockTickAt = now;
    room.pendingUndoFrom = null;
    room.pendingDrawFrom = null;
    room.lastActivityAt = now;

    if (isGameOver) {
      room.status = 'finished';
    }

    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public checkTimeouts(now = Date.now()): Array<{ roomCode: string; state: OnlineRoomSnapshot }> {
    const expired: Array<{ roomCode: string; state: OnlineRoomSnapshot }> = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'playing' || !room.clock.running || !room.clock.active) continue;
      const timedOut = this.settleClock(room, now);
      if (timedOut) {
        expired.push({
          roomCode: room.roomCode,
          state: this.getSnapshot(room, now),
        });
      }
    }
    return expired;
  }

  public requestUndo(rawCode: string, color: PlayerColor, now = Date.now()): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (room.status !== 'playing' || room.moves.length === 0) {
      return { ok: false, error: { code: 'CANNOT_UNDO', message: 'Нечего отменять' } };
    }
    if (room.pendingUndoFrom) {
      return { ok: false, error: { code: 'UNDO_PENDING', message: 'Запрос уже отправлен' } };
    }

    room.pendingUndoFrom = color;
    room.lastActivityAt = now;
    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public respondUndo(
    rawCode: string,
    color: PlayerColor,
    accept: boolean,
    now = Date.now()
  ): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (room.status !== 'playing' || !room.pendingUndoFrom || room.pendingUndoFrom === color) {
      return { ok: false, error: { code: 'NO_PENDING_UNDO', message: 'Нет активного запроса' } };
    }

    const requester = room.pendingUndoFrom;
    room.pendingUndoFrom = null;
    room.lastActivityAt = now;

    if (!accept) {
      return { ok: true, state: this.getSnapshot(room, now) };
    }

    // Settle clock cleanly first (if requester was waiting on opponent)
    const timedOut = this.settleClock(room, now);
    if (timedOut) {
      return {
        ok: false,
        stateChanged: true,
        state: this.getSnapshot(room, now),
        error: { code: 'TIMEOUT', message: 'Время вышло' },
      };
    }

    const undoPlies = room.chess.turn() !== requester ? 1 : room.moves.length >= 2 ? 2 : 1;
    const remaining = room.moves.slice(0, Math.max(0, room.moves.length - undoPlies));
    const nextChess = createChessFromMoves(remaining);
    const hasClock = getTimeControlPreset(room.timeControlId).initialMs > 0;

    room.chess = nextChess;
    room.moves = remaining;

    if (remaining.length === 0) {
      room.clock = createInitialClock(room.timeControlId);
    } else {
      const last = remaining[remaining.length - 1];
      room.clock = {
        w: last.clockAfter.w,
        b: last.clockAfter.b,
        active: hasClock ? nextChess.turn() : null,
        running: hasClock,
      };
    }
    room.lastClockTickAt = now;

    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public offerDraw(rawCode: string, color: PlayerColor, now = Date.now()): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (room.status !== 'playing') {
      return { ok: false, error: { code: 'NOT_PLAYING', message: 'Партия уже завершена' } };
    }
    if (room.pendingDrawFrom) {
      return { ok: false, error: { code: 'DRAW_PENDING', message: 'Предложение уже отправлено' } };
    }

    room.pendingDrawFrom = color;
    room.lastActivityAt = now;
    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public respondDraw(
    rawCode: string,
    color: PlayerColor,
    accept: boolean,
    now = Date.now()
  ): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (room.status !== 'playing' || !room.pendingDrawFrom || room.pendingDrawFrom === color) {
      return { ok: false, error: { code: 'NO_PENDING_DRAW', message: 'Нет предложения ничьей' } };
    }

    room.pendingDrawFrom = null;
    room.lastActivityAt = now;

    if (accept) {
      this.settleClock(room, now);
      room.agreedDraw = true;
      room.status = 'finished';
      room.clock = { ...room.clock, active: null, running: false };
      room.pendingUndoFrom = null;
    }

    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public resign(rawCode: string, color: PlayerColor, now = Date.now()): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (room.status !== 'playing') {
      return { ok: false, error: { code: 'NOT_PLAYING', message: 'Партия уже завершена' } };
    }

    this.settleClock(room, now);
    room.resignedBy = color;
    room.status = 'finished';
    room.clock = { ...room.clock, active: null, running: false };
    room.pendingUndoFrom = null;
    room.pendingDrawFrom = null;
    room.lastActivityAt = now;

    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public requestRematch(rawCode: string, color: PlayerColor, now = Date.now()): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (room.status !== 'finished') {
      return { ok: false, error: { code: 'NOT_FINISHED', message: 'Партия ещё не завершена' } };
    }
    if (room.pendingRematchFrom) {
      return {
        ok: false,
        error: { code: 'REMATCH_PENDING', message: 'Запрос на реванш уже отправлен' },
      };
    }

    room.pendingRematchFrom = color;
    room.lastActivityAt = now;
    return { ok: true, state: this.getSnapshot(room, now) };
  }

  public respondRematch(
    rawCode: string,
    color: PlayerColor,
    accept: boolean,
    now = Date.now()
  ): ActionResult {
    const room = this.rooms.get(rawCode.trim().toUpperCase());
    if (!room) {
      return { ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Комната не найдена' } };
    }
    if (
      room.status !== 'finished' ||
      !room.pendingRematchFrom ||
      room.pendingRematchFrom === color
    ) {
      return { ok: false, error: { code: 'NO_PENDING_REMATCH', message: 'Нет запроса на реванш' } };
    }

    room.pendingRematchFrom = null;
    room.lastActivityAt = now;

    if (!accept) {
      return { ok: true, state: this.getSnapshot(room, now), swappedColors: false };
    }

    // Swap seat colors while keeping tokens and presence attached to the same players
    const prevWhiteSeat = room.seats.w;
    const prevBlackSeat = room.seats.b;
    const prevWhiteOnline = room.presence.w;
    const prevBlackOnline = room.presence.b;

    room.seats = {
      w: prevBlackSeat,
      b: prevWhiteSeat,
    };
    room.presence = {
      w: prevBlackOnline,
      b: prevWhiteOnline,
    };

    room.chess = new Chess();
    room.moves = [];
    room.clock = createInitialClock(room.timeControlId);
    room.lastClockTickAt = now;
    room.timeoutLoser = null;
    room.resignedBy = null;
    room.agreedDraw = false;
    room.pendingUndoFrom = null;
    room.pendingDrawFrom = null;
    room.pendingRematchFrom = null;
    room.status = 'playing';

    return {
      ok: true,
      state: this.getSnapshot(room, now),
      swappedColors: true,
      seatTokens: {
        w: room.seats.w.token,
        b: room.seats.b.token,
      },
    };
  }

  public cleanupStaleRooms(now = Date.now(), maxIdleMs = DEFAULT_MAX_IDLE_MS): number {
    let removed = 0;
    for (const [code, room] of this.rooms.entries()) {
      const bothDisconnected = !room.presence.w && !room.presence.b;
      const idleDuration = now - room.lastActivityAt;
      if (idleDuration >= maxIdleMs || (bothDisconnected && idleDuration >= maxIdleMs / 2)) {
        this.rooms.delete(code);
        removed += 1;
      }
    }
    return removed;
  }
}
