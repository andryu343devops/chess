import { Chess, type Square } from 'chess.js';
import type { DifficultyId, HintResult } from '../types/chess';
import { parseBestMove, parseInfoLine, selectBeginnerMove, type ParsedUciInfo, type ParsedUciMove } from './uciParser';

interface Waiter {
  predicate: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (err: Error) => void;
}

class StockfishCancelledError extends Error {
  constructor() {
    super('Stockfish request cancelled');
    this.name = 'StockfishCancelledError';
  }
}

export function isStockfishCancelled(err: unknown): boolean {
  return err instanceof StockfishCancelledError;
}

class StockfishService {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private waiters: Waiter[] = [];
  private lineListeners = new Set<(line: string) => void>();
  private requestId = 0;
  private searching = false;
  private queue: Promise<void> = Promise.resolve();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const wasmUrl = new URL('stockfish/stockfish-19-lite-single.wasm', document.baseURI).href;
    const workerUrl = new URL(
      `stockfish/stockfish-worker.js#${encodeURIComponent(wasmUrl)}`,
      document.baseURI
    );
    const worker = new Worker(workerUrl);

    worker.onmessage = (event: MessageEvent) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      const lines = raw.split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        for (const listener of this.lineListeners) {
          listener(trimmed);
        }

        for (let i = this.waiters.length - 1; i >= 0; i -= 1) {
          const waiter = this.waiters[i];
          if (waiter.predicate(trimmed)) {
            this.waiters.splice(i, 1);
            waiter.resolve(trimmed);
          }
        }
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      const err = new Error(event.message || 'Stockfish worker error');
      const pending = this.waiters.splice(0, this.waiters.length);
      for (const waiter of pending) {
        waiter.reject(err);
      }
      this.initPromise = null;
      this.worker = null;
    };

    this.worker = worker;
    return worker;
  }

  private waitForLine(predicate: (line: string) => boolean, timeoutMs = 15_000): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = {
        predicate,
        resolve: (line) => {
          window.clearTimeout(timer);
          resolve(line);
        },
        reject: (err) => {
          window.clearTimeout(timer);
          reject(err);
        },
      };

      const timer = window.setTimeout(() => {
        const idx = this.waiters.indexOf(waiter);
        if (idx !== -1) {
          this.waiters.splice(idx, 1);
        }
        reject(new Error('Stockfish response timed out'));
      }, timeoutMs);

      this.waiters.push(waiter);
    });
  }

  private post(command: string): void {
    const worker = this.ensureWorker();
    worker.postMessage(command);
  }

  public async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.ensureWorker();
      const uciReady = this.waitForLine((line) => line === 'uciok', 20_000);
      this.post('uci');
      await uciReady;

      const ready = this.waitForLine((line) => line === 'readyok', 10_000);
      this.post('isready');
      await ready;
    })().catch((err) => {
      this.initPromise = null;
      throw err;
    });

    return this.initPromise;
  }

  public cancelPending(): void {
    this.requestId += 1;
    if (this.worker && this.searching) {
      this.worker.postMessage('stop');
    }
  }

  public async newGame(): Promise<void> {
    this.cancelPending();
    await this.enqueue(async () => {
      await this.init();
      const ready = this.waitForLine((line) => line === 'readyok');
      this.post('ucinewgame');
      this.post('isready');
      await ready;
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async prepareSearch(reqId: number): Promise<void> {
    if (reqId !== this.requestId) {
      throw new StockfishCancelledError();
    }
    await this.init();
    if (reqId !== this.requestId) {
      throw new StockfishCancelledError();
    }

    if (this.searching) {
      this.post('stop');
    }
    const ready = this.waitForLine((line) => line === 'readyok', 10_000);
    this.post('isready');
    await ready;

    if (reqId !== this.requestId) {
      throw new StockfishCancelledError();
    }
  }

  private configureDifficulty(difficulty: DifficultyId): string {
    switch (difficulty) {
      case 'beginner':
        this.post('setoption name UCI_LimitStrength value false');
        this.post('setoption name Skill Level value 0');
        this.post('setoption name MultiPV value 4');
        return 'go depth 2 movetime 150';
      case 'casual':
        this.post('setoption name UCI_LimitStrength value false');
        this.post('setoption name Skill Level value 3');
        this.post('setoption name MultiPV value 1');
        return 'go depth 5 movetime 300';
      case 'club':
        this.post('setoption name MultiPV value 1');
        this.post('setoption name UCI_LimitStrength value true');
        this.post('setoption name UCI_Elo value 1500');
        return 'go movetime 500';
      case 'strong':
        this.post('setoption name MultiPV value 1');
        this.post('setoption name UCI_LimitStrength value true');
        this.post('setoption name UCI_Elo value 1900');
        return 'go movetime 800';
      case 'master':
        this.post('setoption name MultiPV value 1');
        this.post('setoption name UCI_LimitStrength value true');
        this.post('setoption name UCI_Elo value 2300');
        return 'go movetime 1100';
      case 'max':
        this.post('setoption name MultiPV value 1');
        this.post('setoption name UCI_LimitStrength value false');
        this.post('setoption name Skill Level value 20');
        return 'go movetime 1400';
    }
  }

  public requestBotMove(fen: string, difficulty: DifficultyId): Promise<ParsedUciMove> {
    const reqId = ++this.requestId;
    if (this.worker && this.searching) {
      this.worker.postMessage('stop');
    }

    return this.enqueue(async () => {
      const startTime = Date.now();
      await this.prepareSearch(reqId);

      const multiPvMap = new Map<number, ParsedUciInfo>();
      const onLine = (line: string) => {
        const info = parseInfoLine(line);
        if (info) {
          const prev = multiPvMap.get(info.multipv);
          if (!prev || info.depth >= prev.depth) {
            multiPvMap.set(info.multipv, info);
          }
        }
      };

      this.lineListeners.add(onLine);
      this.searching = true;

      try {
        const goCmd = this.configureDifficulty(difficulty);
        this.post(`position fen ${fen}`);

        const bestMovePromise = this.waitForLine((line) => line.startsWith('bestmove '), 15_000);
        this.post(goCmd);
        const bestMoveLine = await bestMovePromise;

        if (reqId !== this.requestId) {
          throw new StockfishCancelledError();
        }

        const parsedBest = parseBestMove(bestMoveLine);
        if (!parsedBest) {
          throw new Error(`Unexpected bestmove output: ${bestMoveLine}`);
        }

        const chosenMove =
          difficulty === 'beginner'
            ? selectBeginnerMove(Array.from(multiPvMap.values()), parsedBest)
            : parsedBest;

        // Add subtle natural pacing so low-depth replies don't feel jarring
        const elapsed = Date.now() - startTime;
        const minVisualDelay = 300;
        if (elapsed < minVisualDelay) {
          await new Promise<void>((resolve) => {
            window.setTimeout(resolve, minVisualDelay - elapsed);
          });
        }

        if (reqId !== this.requestId) {
          throw new StockfishCancelledError();
        }

        return chosenMove;
      } finally {
        this.searching = false;
        this.lineListeners.delete(onLine);
      }
    });
  }

  public requestHint(fen: string): Promise<HintResult> {
    const reqId = ++this.requestId;
    if (this.worker && this.searching) {
      this.worker.postMessage('stop');
    }

    return this.enqueue(async () => {
      await this.prepareSearch(reqId);

      let latestInfo: ParsedUciInfo | null = null;
      const onLine = (line: string) => {
        const info = parseInfoLine(line);
        if (info && info.multipv === 1) {
          if (!latestInfo || info.depth >= latestInfo.depth) {
            latestInfo = info;
          }
        }
      };

      this.lineListeners.add(onLine);
      this.searching = true;

      try {
        this.post('setoption name MultiPV value 1');
        this.post('setoption name UCI_LimitStrength value false');
        this.post('setoption name Skill Level value 20');
        this.post(`position fen ${fen}`);

        const bestMovePromise = this.waitForLine((line) => line.startsWith('bestmove '), 15_000);
        this.post('go depth 14 movetime 900');
        const bestMoveLine = await bestMovePromise;

        if (reqId !== this.requestId) {
          throw new StockfishCancelledError();
        }

        const parsed = parseBestMove(bestMoveLine);
        if (!parsed) {
          throw new Error(`Unexpected bestmove output: ${bestMoveLine}`);
        }

        const chess = new Chess(fen);
        const turn = chess.turn();
        let san: string | undefined;
        try {
          const move = chess.move({
            from: parsed.from as Square,
            to: parsed.to as Square,
            promotion: parsed.promotion,
          });
          san = move.san;
        } catch {
          san = parsed.uci;
        }

        // Convert score from side-to-move perspective to White's perspective
        const infoSnapshot = latestInfo as ParsedUciInfo | null;
        const sign = turn === 'w' ? 1 : -1;
        const scoreCp =
          infoSnapshot?.scoreCp !== undefined ? infoSnapshot.scoreCp * sign : undefined;
        const scoreMate =
          infoSnapshot?.scoreMate !== undefined ? infoSnapshot.scoreMate * sign : undefined;

        return {
          from: parsed.from,
          to: parsed.to,
          promotion: parsed.promotion,
          san,
          scoreCp,
          scoreMate,
        };
      } finally {
        this.searching = false;
        this.lineListeners.delete(onLine);
      }
    });
  }

  public dispose(): void {
    this.cancelPending();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.initPromise = null;
    this.waiters = [];
    this.lineListeners.clear();
  }
}

export const stockfishService = new StockfishService();
