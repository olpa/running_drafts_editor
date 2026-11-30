import { browserScheduler, type Scheduler } from "./frame-timing.ts";
import type { TransportFrame } from "./capture.ts";
import type { FrameAck } from "./gateway.ts";

export interface DeliveryOptions {
  retryDelaysMs: readonly number[];
  requestTimeoutMs: number;
  send: (frame: TransportFrame, signal: AbortSignal) => Promise<FrameAck>;
  log: (message: string) => void;
  changed: () => void;
  acknowledged: (frame: TransportFrame) => void;
  delayed: () => void;
  exhausted?: () => void;
  failed?: (frame: TransportFrame, error: unknown) => void;
  /** Monotonic clock for acknowledgement latency. Defaults to `performance.now`. */
  now?: () => number;
  scheduler?: Scheduler;
}

/** Retains ordered bytes until success, independent of capture and processing. */
export class FrameDelivery {
  private readonly frames: TransportFrame[] = [];
  private lastSequence = -1;
  private current: TransportFrame | null = null;
  private retryTimer: (() => void) | null = null;
  private automatic = true;
  private attemptGeneration = 0;
  private terminal = false;
  private disposed = false;
  private readonly requests = new Map<AbortController, () => void>();
  delayed = false;

  constructor(private readonly options: DeliveryOptions) {}

  get isDelivering(): boolean {
    return this.automatic && !this.terminal;
  }

  get pendingCount(): number {
    return this.frames.length;
  }
  get pendingMs(): number {
    return this.frames.reduce((sum, frame) => sum + frame.endMs - frame.startMs, 0);
  }

  enqueue(frame: TransportFrame): void {
    if (frame.seq !== this.lastSequence + 1)
      throw new Error("Transport frame sequence is not consecutive.");
    this.lastSequence = frame.seq;
    this.frames.push(frame);
    this.options.changed();
    this.pump();
  }

  /** Stops new attempts, preserving bytes and allowing existing requests to settle. */
  freeze(): void {
    this.automatic = false;
    this.attemptGeneration++;
    this.clearRetry();
    this.current = null;
    this.options.changed();
  }

  retry(): void {
    if (this.terminal) return;
    this.automatic = true;
    this.attemptGeneration++;
    this.clearRetry();
    this.current = null;
    this.pump();
    this.options.changed();
  }

  /** Permanently stops delivery while retaining every queued frame unchanged. */
  terminate(): void {
    if (this.terminal) return;
    this.terminal = true;
    this.freeze();
    for (const [controller, timer] of this.requests) {
      timer();
      controller.abort();
    }
    this.requests.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.freeze();
    for (const [controller, timer] of this.requests) {
      timer();
      controller.abort();
    }
    this.requests.clear();
  }

  private pump(): void {
    if (this.disposed || this.terminal || !this.automatic || this.current || !this.frames[0])
      return;
    this.current = this.frames[0];
    this.attempt(this.current, 0);
  }

  private attempt(frame: TransportFrame, attempt: number): void {
    const controller = new AbortController();
    const now = this.options.now ?? (() => performance.now());
    const startedAt = now();
    const generation = this.attemptGeneration;
    const delay = this.options.retryDelaysMs[attempt];
    const handleExhaustion = () => {
      if (
        delay !== undefined ||
        generation !== this.attemptGeneration ||
        !this.automatic ||
        this.frames[0] !== frame ||
        !this.options.exhausted
      )
        return;
      this.freeze();
      this.options.exhausted();
    };
    let timedOut = false;
    const timer = (this.options.scheduler ?? browserScheduler).schedule(
      this.options.requestTimeoutMs,
      () => {
        timedOut = true;
        this.requests.delete(controller);
        controller.abort();
        if (!this.disposed && this.frames.includes(frame)) {
          this.options.log(`f${frame.seq} timeout`);
          handleExhaustion();
        }
      },
    );
    this.requests.set(controller, timer);
    this.options.log(`f${frame.seq} sent ${frame.data.size}B a${attempt + 1}`);
    void this.options
      .send(frame, controller.signal)
      .then((ack) => {
        if (this.disposed || this.terminal || timedOut || !this.frames.includes(frame)) return;
        if (
          ack.sequence !== frame.seq ||
          ack.acknowledged !== true ||
          ack.nextExpectedSequence <= frame.seq
        ) {
          throw new Error(`Unexpected acknowledgement for frame ${frame.seq}.`);
        }
        if (this.frames[0] !== frame) throw new Error("Acknowledgement changed transport order.");
        this.frames.shift();
        this.current = null;
        this.clearRetry();
        this.options.log(`f${frame.seq} ack ${Math.round(now() - startedAt)}ms`);
        if (!this.pendingCount) this.delayed = false;
        this.options.acknowledged(frame);
        this.options.changed();
        this.pump();
      })
      .catch((error: unknown) => {
        if (!this.disposed && !this.terminal && !timedOut && this.frames.includes(frame)) {
          this.options.log(
            `f${frame.seq} ERR ${error instanceof Error ? error.message : String(error)}`,
          );
          this.options.failed?.(frame, error);
          handleExhaustion();
        }
      })
      .finally(() => {
        timer();
        this.requests.delete(controller);
      });

    if (delay !== undefined && this.automatic) {
      this.retryTimer = (this.options.scheduler ?? browserScheduler).schedule(delay, () => {
        this.retryTimer = null;
        if (!this.automatic || this.frames[0] !== frame) return;
        if (!this.delayed) {
          this.delayed = true;
          this.options.delayed();
          this.options.changed();
        }
        this.options.log(`f${frame.seq} retry ${attempt + 1}`);
        this.attempt(frame, attempt + 1);
      });
    }
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) this.retryTimer();
    this.retryTimer = null;
  }
}
