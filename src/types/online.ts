import type { PieceSymbol, Square } from 'chess.js';
import type { ColorChoice, MoveRecord, PlayerColor, TimeControlId } from './chess';

export type OnlineRoomStatus = 'waiting' | 'playing' | 'finished';

export interface OnlineClockSnapshot {
  w: number;
  b: number;
  active: PlayerColor | null;
  running: boolean;
  serverNow: number;
}

export interface OnlineRoomSnapshot {
  roomCode: string;
  status: OnlineRoomStatus;
  timeControlId: TimeControlId;
  allowHints: boolean;
  moves: MoveRecord[];
  clock: OnlineClockSnapshot;
  presence: {
    w: boolean;
    b: boolean;
  };
  timeoutLoser: PlayerColor | null;
  resignedBy: PlayerColor | null;
  agreedDraw: boolean;
  pendingUndoFrom: PlayerColor | null;
  pendingDrawFrom: PlayerColor | null;
  pendingRematchFrom: PlayerColor | null;
}

export type ClientMessage =
  | {
      type: 'create_room';
      colorChoice: ColorChoice;
      timeControlId: TimeControlId;
      allowHints: boolean;
    }
  | {
      type: 'join_room';
      roomCode: string;
      seatToken?: string;
    }
  | {
      type: 'make_move';
      from: Square;
      to: Square;
      promotion?: Extract<PieceSymbol, 'q' | 'r' | 'b' | 'n'>;
    }
  | { type: 'request_undo' }
  | { type: 'respond_undo'; accept: boolean }
  | { type: 'offer_draw' }
  | { type: 'respond_draw'; accept: boolean }
  | { type: 'resign' }
  | { type: 'request_rematch' }
  | { type: 'respond_rematch'; accept: boolean }
  | { type: 'ping' };

export type ServerMessage =
  | {
      type: 'room_joined';
      roomCode: string;
      seatToken: string;
      yourColor: PlayerColor;
      state: OnlineRoomSnapshot;
    }
  | {
      type: 'room_state';
      state: OnlineRoomSnapshot;
    }
  | {
      type: 'error';
      code: string;
      message: string;
    }
  | {
      type: 'pong';
    };
