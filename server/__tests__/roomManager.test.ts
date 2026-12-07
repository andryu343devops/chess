import { describe, expect, it } from 'vitest';
import { RoomManager } from '../roomManager';

describe('RoomManager', () => {
  it('creates a room, lets a second player join, supports seatToken reconnect, and rejects a 3rd player', () => {
    const manager = new RoomManager();
    const created = manager.createRoom(
      { colorChoice: 'w', timeControlId: 'blitz_5_0', allowHints: false },
      1000
    );

    expect(created.yourColor).toBe('w');
    expect(created.state.status).toBe('waiting');
    expect(created.state.presence).toEqual({ w: true, b: false });

    const joined = manager.joinRoom(created.roomCode.toLowerCase(), undefined, 2000);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect(joined.yourColor).toBe('b');
    expect(joined.state.status).toBe('playing');
    expect(joined.state.presence).toEqual({ w: true, b: true });

    // Third player without valid token is rejected
    const third = manager.joinRoom(created.roomCode, undefined, 2500);
    expect(third.ok).toBe(false);
    if (!third.ok) {
      expect(third.error.code).toBe('ROOM_FULL');
    }

    // Disconnecting and reconnecting with seatToken restores exact seat
    const afterDc = manager.disconnectClient(created.roomCode, 'b', 3000);
    expect(afterDc?.presence).toEqual({ w: true, b: false });

    const rejoined = manager.joinRoom(created.roomCode, joined.seatToken, 4000);
    expect(rejoined.ok).toBe(true);
    if (rejoined.ok) {
      expect(rejoined.yourColor).toBe('b');
      expect(rejoined.state.presence).toEqual({ w: true, b: true });
    }
  });

  it('validates turns, legal moves, clock increments, and server-side timeouts', () => {
    const manager = new RoomManager();
    const created = manager.createRoom(
      { colorChoice: 'w', timeControlId: 'bullet_1_0', allowHints: false },
      0
    );
    manager.joinRoom(created.roomCode, undefined, 0);

    // Black cannot move first
    const wrongTurn = manager.makeMove(created.roomCode, 'b', { from: 'e7', to: 'e5' }, 100);
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.error.code).toBe('NOT_YOUR_TURN');

    // Illegal white move rejected
    const illegal = manager.makeMove(created.roomCode, 'w', { from: 'e2', to: 'e5' }, 100);
    expect(illegal.ok).toBe(false);
    if (!illegal.ok) expect(illegal.error.code).toBe('INVALID_MOVE');

    // White plays e2 -> e4 at t=1000
    const m1 = manager.makeMove(created.roomCode, 'w', { from: 'e2', to: 'e4' }, 1000);
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    expect(m1.state.clock.active).toBe('b');
    expect(m1.state.clock.running).toBe(true);

    // Check timeout after 61 seconds of inactivity by Black
    const expired = manager.checkTimeouts(62_500);
    expect(expired).toHaveLength(1);
    expect(expired[0].state.status).toBe('finished');
    expect(expired[0].state.timeoutLoser).toBe('b');
    expect(expired[0].state.clock.b).toBe(0);
  });

  it('handles mutual undo (1 ply vs 2 plies, accept & reject)', () => {
    const manager = new RoomManager();
    const created = manager.createRoom(
      { colorChoice: 'w', timeControlId: 'blitz_5_0', allowHints: false },
      0
    );
    manager.joinRoom(created.roomCode, undefined, 0);

    manager.makeMove(created.roomCode, 'w', { from: 'e2', to: 'e4' }, 1000);
    manager.makeMove(created.roomCode, 'b', { from: 'e7', to: 'e5' }, 2000);

    // White requests undo while it is White's turn -> 2 plies reverted if accepted
    const req = manager.requestUndo(created.roomCode, 'w', 3000);
    expect(req.ok).toBe(true);
    if (req.ok) expect(req.state.pendingUndoFrom).toBe('w');

    // Rejecting keeps moves intact
    const rejected = manager.respondUndo(created.roomCode, 'b', false, 3500);
    expect(rejected.ok).toBe(true);
    if (rejected.ok) {
      expect(rejected.state.pendingUndoFrom).toBeNull();
      expect(rejected.state.moves).toHaveLength(2);
    }

    // Request again and accept
    manager.requestUndo(created.roomCode, 'w', 4000);
    const accepted = manager.respondUndo(created.roomCode, 'b', true, 4500);
    expect(accepted.ok).toBe(true);
    if (accepted.ok) {
      expect(accepted.state.moves).toHaveLength(0);
    }

    // Play 1 move (White), White asks undo while it's Black's turn -> reverts 1 ply
    manager.makeMove(created.roomCode, 'w', { from: 'd2', to: 'd4' }, 5000);
    manager.requestUndo(created.roomCode, 'w', 5500);
    const accepted1 = manager.respondUndo(created.roomCode, 'b', true, 6000);
    expect(accepted1.ok).toBe(true);
    if (accepted1.ok) {
      expect(accepted1.state.moves).toHaveLength(0);
    }
  });

  it('handles draw agreement, resignation, and rematch with color swap', () => {
    const manager = new RoomManager();
    const created = manager.createRoom(
      { colorChoice: 'w', timeControlId: 'blitz_3_2', allowHints: true },
      0
    );
    const joined = manager.joinRoom(created.roomCode, undefined, 0);
    if (!joined.ok) throw new Error('Expected join ok');

    manager.makeMove(created.roomCode, 'w', { from: 'e2', to: 'e4' }, 1000);
    manager.offerDraw(created.roomCode, 'w', 1500);
    const drawDone = manager.respondDraw(created.roomCode, 'b', true, 2000);
    expect(drawDone.ok).toBe(true);
    if (drawDone.ok) {
      expect(drawDone.state.status).toBe('finished');
      expect(drawDone.state.agreedDraw).toBe(true);
    }

    // Mutual rematch swaps colors while preserving seatTokens
    manager.requestRematch(created.roomCode, 'w', 2500);
    const rematch = manager.respondRematch(created.roomCode, 'b', true, 3000);
    expect(rematch.ok).toBe(true);
    if (!rematch.ok) return;

    expect(rematch.swappedColors).toBe(true);
    expect(rematch.state.status).toBe('playing');
    expect(rematch.state.moves).toHaveLength(0);
    expect(rematch.seatTokens?.w).toBe(joined.seatToken);
    expect(rematch.seatTokens?.b).toBe(created.seatToken);

    // Resignation in the rematch game (now original creator is Black)
    const resigned = manager.resign(created.roomCode, 'b', 4000);
    expect(resigned.ok).toBe(true);
    if (resigned.ok) {
      expect(resigned.state.status).toBe('finished');
      expect(resigned.state.resignedBy).toBe('b');
    }
  });

  it('cleans up stale rooms after idle timeout', () => {
    const manager = new RoomManager();
    const created = manager.createRoom(
      { colorChoice: 'w', timeControlId: 'none', allowHints: false },
      1000
    );
    expect(manager.getRoomCount()).toBe(1);
    expect(manager.cleanupStaleRooms(2000, 10_000)).toBe(0);
    expect(manager.cleanupStaleRooms(20_000, 10_000)).toBe(1);
    expect(manager.getRoomCount()).toBe(0);
    expect(manager.getRoomSnapshot(created.roomCode)).toBeNull();
  });
});
