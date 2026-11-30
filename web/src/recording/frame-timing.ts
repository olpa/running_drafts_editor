export interface Scheduler {
  now(): number;
  schedule(delayMs: number, callback: () => void): () => void;
}

export const browserScheduler: Scheduler = {
  now: () => performance.now(),
  schedule(delayMs, callback) {
    const timer = setTimeout(callback, Math.max(0, delayMs));
    return () => clearTimeout(timer);
  },
};

export interface TransportFrameTiming {
  intervalMs: number;
  secureDeadlineMs: number;
}

export function transportFrameTiming(value: TransportFrameTiming): Readonly<TransportFrameTiming> {
  if (!Number.isFinite(value.intervalMs) || value.intervalMs <= 0)
    throw new Error("Transport frame interval must be positive and finite.");
  if (
    !Number.isFinite(value.secureDeadlineMs) ||
    value.secureDeadlineMs < 500 ||
    value.secureDeadlineMs > 2000
  )
    throw new Error("Transport frame securing deadline must be between 500 and 2000 ms.");
  return Object.freeze({ ...value });
}

export interface FrameTiming {
  markFrameRequested(frameId: number, atMs: number): void;
  startFrameTicks(): void;
  stopFrameTicks(): void;
  dispose(): void;
}

export function createFrameTiming(options: {
  timing: TransportFrameTiming;
  scheduler: Scheduler;
  onFrameTick: () => void;
  onFrameDeadline: (frameId: number) => void;
}): FrameTiming {
  const timing = transportFrameTiming(options.timing);
  const { scheduler } = options;
  const pending = new Set<() => void>();
  let tick: (() => void) | null = null;
  let stopped = false;
  let nextTickAt: number | null = null;
  let pausedTickDelay: number | null = null;
  let disposed = false;
  function schedule(at: number, callback: () => void): () => void {
    const cancel = scheduler.schedule(at - scheduler.now(), () => {
      pending.delete(cancel);
      if (!disposed) callback();
    });
    pending.add(cancel);
    return cancel;
  }
  function scheduleTick(at: number): void {
    if (tick) {
      tick();
      pending.delete(tick);
    }
    nextTickAt = at;
    tick = schedule(at, () => {
      tick = null;
      nextTickAt = null;
      options.onFrameTick();
    });
  }
  return {
    startFrameTicks() {
      if (disposed) return;
      stopped = false;
      scheduleTick(scheduler.now() + (pausedTickDelay ?? timing.intervalMs));
      pausedTickDelay = null;
    },
    markFrameRequested(frameId, atMs) {
      if (disposed) return;
      schedule(atMs + timing.secureDeadlineMs, () => options.onFrameDeadline(frameId));
      if (stopped) return;
      scheduleTick(atMs + timing.intervalMs);
    },
    stopFrameTicks() {
      stopped = true;
      if (nextTickAt !== null) pausedTickDelay = Math.max(0, nextTickAt - scheduler.now());
      nextTickAt = null;
      tick?.();
      if (tick) pending.delete(tick);
      tick = null;
    },
    dispose() {
      disposed = true;
      for (const cancel of pending) cancel();
      pending.clear();
    },
  };
}
