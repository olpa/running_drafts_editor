import { computed, reactive, shallowRef, type ComputedRef } from "vue";
import type { CaptureOptions, MicrophoneCapture, TransportFrame } from "./capture.ts";
import {
  browserScheduler,
  createFrameTiming,
  transportFrameTiming,
  type Scheduler,
} from "./frame-timing.ts";
import type { CreatedSection, RecordingGateway } from "./gateway.ts";
import type { MicrophoneAccess, MicrophoneReservation } from "./microphone-access.ts";
import type { SectionEvent } from "./section-events.ts";
import {
  BACKLOG_LIMIT,
  createSectionDelivery,
  type DeliveryView,
  type SectionDelivery,
  type StopReason,
} from "./section-delivery.ts";

const MICROPHONE_SAMPLE_MS = 100;
const MICROPHONE_HISTORY_SAMPLES = 80;

export interface CaptureConfig {
  frameIntervalMs: number;
  secureDeadlineMs: number;
  retryFirstMs: number;
  retrySecondMs: number;
  retryThirdMs: number;
  requestTimeoutMs: number;
  maxFrameBytes: number;
}

export interface OverdueFrame {
  readonly frameId: number;
  readonly elapsedSeconds: number | null;
}

export interface MicrophoneLevelView {
  readonly valuePercent: number;
  readonly peakPercent: number;
}

export interface CaptureDeliveryView extends DeliveryView {
  readonly capturing: boolean;
  readonly paused: boolean;
  readonly canPause: boolean;
  readonly microphoneHistory: readonly number[];
  readonly stoppedUnexpectedly: boolean;
  readonly captureFinalizationProblem: string;
  readonly missingAudio: boolean;
  readonly canAcceptIncomplete: boolean;
  readonly finalizingCapture: boolean;
  readonly elapsedMs: number;
  readonly hasUnsecuredAudio: boolean;
  readonly overdueFrames: readonly OverdueFrame[];
  readonly capturedBytes: number;
  readonly microphoneLevel: Readonly<MicrophoneLevelView> | null;
}

export interface CaptureAndDelivery {
  readonly view: ComputedRef<CaptureDeliveryView>;
  start(createSection: () => Promise<CreatedSection>): Promise<void>;
  stop(): Promise<void>;
  pause(): void;
  resumeCapture(): void;
  cancelStartup(): boolean;
  uploadPendingAudio(): void;
  retryClose(): void;
  suspend(): void;
  resume(): void;
  discard(): void;
  dispose(): void;
}

/** One Section's entire microphone-to-sealed-asset workflow. */
export function createCaptureAndDelivery(options: {
  config: CaptureConfig;
  gateway: RecordingGateway;
  openCapture: (options: CaptureOptions) => Promise<MicrophoneCapture>;
  scheduler?: Scheduler;
  microphoneAccess: MicrophoneAccess;
  onCreated: (created: CreatedSection) => void;
  onEvent: (event: SectionEvent) => void;
  log: (message: string) => void;
}): CaptureAndDelivery {
  const { config } = options;
  const timingValue = transportFrameTiming({
    intervalMs: config.frameIntervalMs,
    secureDeadlineMs: config.secureDeadlineMs,
  });
  const scheduler = options.scheduler ?? browserScheduler;
  const phase = shallowRef<"preparing" | "capturing" | "paused" | "finalizing" | "ended">(
    "preparing",
  );
  const elapsedMs = shallowRef(0);
  const microphoneHistory = shallowRef<readonly number[]>([]);
  const stoppedUnexpectedly = shallowRef(false);
  const captureFinalizationProblem = shallowRef("");
  const capturedBytes = shallowRef(0);
  const microphoneLevel = shallowRef<Readonly<MicrophoneLevelView> | null>(null);
  const overdueFrames = shallowRef<readonly OverdueFrame[]>([]);
  const requested = reactive(
    new Map<number, { at: number; arrived: boolean; overdue: boolean; final: boolean }>(),
  );
  const timers = new Set<() => void>();
  let microphone: MicrophoneCapture | null = null;
  let reservation: MicrophoneReservation | null = null;
  let delivery: SectionDelivery | null = null;
  const deliveryRef = shallowRef<SectionDelivery | null>(null);
  let disposed = false;
  let startAttempted = false;
  let suspended = false;
  let revoked = false;
  let startedAt = 0;
  let cancelled = false;
  let sampleGeneration = 0;
  let nextFrame = 0;
  let forceFinalization: (() => void) | null = null;
  let lastLevelAt: number | null = null;
  let lastHistoryAt: number | null = null;
  let peakObservedAt = 0;
  let stopObservingInput: (() => void) | undefined;
  let warningId = 0;
  let hiddenIntervalOpen = false;
  let inputUncertain = false;
  let firstRecoveryFrame: number | null = null;

  function endVisibilityInterval(at: number): void {
    if (!hiddenIntervalOpen) return;
    hiddenIntervalOpen = false;
    emit({ type: "captureVisibilityIntervalEnded", warningId, endMs: at - startedAt });
  }

  function observeInput(): void {
    stopObservingInput = microphone?.observeInput?.(({ hidden, listening }) => {
      const now = scheduler.now();
      if (hidden && !hiddenIntervalOpen) {
        hiddenIntervalOpen = true;
        inputUncertain = true;
        emit({ type: "captureVisibilityLost", warningId: ++warningId, startMs: now - startedAt });
      }
      if (!inputUncertain) return;
      if (!listening) {
        firstRecoveryFrame = null;
      } else {
        // The next request closes audio already being recorded. Only the frame
        // after that new boundary can have been captured entirely since return.
        firstRecoveryFrame ??= nextFrame + 1;
        endVisibilityInterval(now);
      }
    });
  }

  function finishObservingInput(): void {
    stopObservingInput?.();
    stopObservingInput = undefined;
    firstRecoveryFrame = null;
    endVisibilityInterval(scheduler.now());
  }

  function emit(event: SectionEvent): void {
    if (!disposed) options.onEvent(event);
  }
  function schedule(delay: number, callback: () => void): void {
    const cancel = scheduler.schedule(delay, () => {
      timers.delete(cancel);
      if (!disposed) callback();
    });
    timers.add(cancel);
  }
  function refreshOverdue(): void {
    overdueFrames.value = [...requested]
      .filter(([, frame]) => frame.overdue)
      .map(([frameId, frame]) => ({
        frameId,
        elapsedSeconds: Math.ceil((scheduler.now() - frame.at) / 1000),
      }));
  }
  function updateDelay(frameId: number): void {
    if (!requested.has(frameId)) return;
    refreshOverdue();
    schedule(1000, () => updateDelay(frameId));
  }
  function overdue(frameId: number): void {
    const frame = requested.get(frameId);
    if (!frame || frame.overdue) return;
    frame.overdue = true;
    refreshOverdue();
    emit({
      type: "transportFrameOverdue",
      frameId,
      elapsedSeconds: Math.ceil((scheduler.now() - frame.at) / 1000),
    });
    schedule(1000, () => updateDelay(frameId));
  }
  const timing = createFrameTiming({
    timing: timingValue,
    scheduler,
    onFrameTick: () => requestFrame(false),
    onFrameDeadline: (frameId) => schedule(0, () => overdue(frameId)),
  });
  function mark(final: boolean): number {
    const frameId = nextFrame++;
    const at = scheduler.now();
    requested.set(frameId, { at, arrived: false, overdue: false, final });
    timing.markFrameRequested(frameId, at);
    return frameId;
  }
  function checkBacklog(): void {
    if (
      (phase.value === "capturing" || phase.value === "paused") &&
      requested.size >= BACKLOG_LIMIT
    )
      void stopCapture("backlog");
  }
  function requestFrame(final: boolean): void {
    if (phase.value !== "capturing" || !microphone) return;
    mark(final);
    try {
      microphone.requestFrame();
    } catch (error) {
      options.log(`ERR ${errorMessage(error)}`);
      void stopCapture("capture");
    }
    checkBacklog();
  }
  function accept(frame: TransportFrame): void {
    if (disposed || !delivery) return;
    const pending = requested.get(frame.seq);
    if (!pending) {
      options.log(`Ignored unmatched frame ${frame.seq}`);
      return;
    }
    pending.arrived = true;
    capturedBytes.value += frame.data.size;
    emit({
      type: "transportFrameCaptured",
      bytes: frame.data.size,
      totalBytes: capturedBytes.value,
      captureActive: phase.value === "capturing",
    });
    delivery.accept(frame);
    checkBacklog();
  }
  function clearMicrophoneLevel(): void {
    microphoneLevel.value = null;
    lastLevelAt = null;
    peakObservedAt = 0;
  }
  function sampleMicrophoneLevel(generation: number): void {
    if (generation !== sampleGeneration || phase.value !== "capturing" || !microphone) return;
    elapsedMs.value = scheduler.now() - startedAt;
    const raw = microphone.readLevel?.() ?? null;
    const now = scheduler.now();
    const historyGap = lastHistoryAt === null ? 0 : elapsedMs.value - lastHistoryAt;
    if (raw === null || !Number.isFinite(raw.averagePercent) || !Number.isFinite(raw.peakPercent)) {
      clearMicrophoneLevel();
      if (historyGap >= MICROPHONE_HISTORY_SAMPLES * MICROPHONE_SAMPLE_MS) {
        microphoneHistory.value = [];
        lastHistoryAt = null;
      }
      schedule(MICROPHONE_SAMPLE_MS, () => sampleMicrophoneLevel(generation));
      return;
    }
    const sample = Math.min(100, Math.max(0, raw.averagePercent));
    const samplePeak = Math.min(100, Math.max(0, raw.peakPercent));
    const previous = microphoneLevel.value;
    const elapsed = lastLevelAt === null ? 0 : Math.max(0, now - lastLevelAt);
    const decay = (elapsed / 300) * 100;
    const value = previous
      ? sample >= previous.valuePercent
        ? sample
        : Math.max(sample, previous.valuePercent - decay)
      : sample;
    let peak = previous?.peakPercent ?? value;
    if (!previous || samplePeak >= peak) {
      peak = samplePeak;
      peakObservedAt = now;
    } else if (now - peakObservedAt > 500) {
      peak = Math.max(value, peak - decay);
    }
    microphoneLevel.value = {
      valuePercent: Math.round(value),
      peakPercent: Math.round(Math.max(value, peak)),
    };
    if (lastHistoryAt === null || historyGap >= MICROPHONE_SAMPLE_MS / 2) {
      const skippedSamples = Math.min(
        MICROPHONE_HISTORY_SAMPLES - 1,
        Math.max(0, Math.round(historyGap / MICROPHONE_SAMPLE_MS) - 1),
      );
      microphoneHistory.value = [
        ...microphoneHistory.value.slice(-(MICROPHONE_HISTORY_SAMPLES - 1)),
        ...Array<number>(skippedSamples).fill(0),
        sample,
      ].slice(-MICROPHONE_HISTORY_SAMPLES);
      lastHistoryAt = elapsedMs.value;
    }
    lastLevelAt = now;
    schedule(MICROPHONE_SAMPLE_MS, () => sampleMicrophoneLevel(generation));
  }
  function revoke(): void {
    revoked = true;
    // Stop is initiated as a user action, but forced resource cleanup does not
    // wait for a possibly stale workflow or finalization promise.
    const stopping = stopCapture("user");
    microphone?.dispose();
    forceFinalization?.();
    reservation?.release();
    void stopping;
  }
  async function stopCapture(reason: StopReason): Promise<void> {
    if (
      disposed ||
      (phase.value !== "capturing" && phase.value !== "paused") ||
      !microphone ||
      !delivery
    )
      return;
    if (phase.value === "capturing") elapsedMs.value = scheduler.now() - startedAt;
    stoppedUnexpectedly.value = reason !== "user";
    phase.value = "finalizing";
    finishObservingInput();
    if (inputUncertain) emit({ type: "captureVisibilityWarningEnded" });
    clearMicrophoneLevel();
    timing.stopFrameTicks();
    delivery.captureStopping(reason);
    options.log(`capture stop ${reason}`);
    if (reason !== "user") emit({ type: "unrequestedCaptureStopped" });
    const finalId = mark(true);
    const forced = new Promise<void>((resolve) => {
      forceFinalization = resolve;
    });
    try {
      await Promise.race([microphone.stop(), forced]);
      if (disposed) return;
      delivery.captureEnded(reason);
    } catch (error) {
      if (disposed) return;
      stoppedUnexpectedly.value = true;
      const problem = `Capture was interrupted while finalizing: ${errorMessage(error) || "The microphone did not finish collecting audio."}`;
      captureFinalizationProblem.value = problem;
      delivery.captureFailedToFinalize(problem);
      options.log(`ERR ${problem}`);
      emit({ type: "captureFinalizationFailed", reason, error });
    } finally {
      forceFinalization = null;
      microphone.dispose();
      reservation?.release();
    }
    if (disposed) return;
    // A successful stop may contain no non-empty final Blob. Only that optional
    // final request disappears; missing regular Blobs remain unsecured.
    if (!requested.get(finalId)?.arrived) requested.delete(finalId);
    phase.value = "ended";
    refreshOverdue();
    await delivery.closeIfReady();
  }

  const view = computed<CaptureDeliveryView>(() => {
    const delivered = deliveryRef.value?.view.value;
    const missing = [...requested.values()].filter((frame) => !frame.arrived).length;
    const missingAudio = phase.value === "ended" && missing > 0;
    const canAcceptIncomplete = missingAudio && !delivered?.pendingFrames;
    const running =
      phase.value === "capturing" || phase.value === "paused" || phase.value === "finalizing";
    const unfinalizedMs = running
      ? Math.max(0, elapsedMs.value - (delivered?.lastFrameEndMs ?? 0))
      : 0;
    return {
      stopReason: delivered?.stopReason ?? null,
      securedMs: delivered?.securedMs ?? 0,
      pendingFrames: (delivered?.pendingFrames ?? 0) + missing,
      pendingMs: (delivered?.pendingMs ?? 0) + unfinalizedMs,
      lastFrameEndMs: delivered?.lastFrameEndMs ?? 0,
      delayed: overdueFrames.value.length > 0,
      completion: delivered?.completion ?? null,
      completionProblem: delivered?.completionProblem ?? "",
      canRetryCompletion: delivered?.canRetryCompletion ?? false,
      problem: delivered?.problem ?? "",
      diagnosticDetails: delivered?.diagnosticDetails ?? [],
      allowanceRejection: delivered?.allowanceRejection ?? null,
      captureFinalizationProblem: captureFinalizationProblem.value,
      canUploadPending: delivered?.canUploadPending ?? false,
      deliveryNeedsAction: canAcceptIncomplete || (delivered?.deliveryNeedsAction ?? false),
      missingAudio,
      canAcceptIncomplete,
      closeProblem: delivered?.closeProblem ?? "",
      canRetryClose: delivered?.canRetryClose ?? false,
      awaitingSeal: delivered?.awaitingSeal ?? false,
      capturing: phase.value === "capturing",
      paused: phase.value === "paused",
      canPause: phase.value === "capturing" && !!microphone?.pause && !!microphone.resume,
      microphoneHistory: microphoneHistory.value,
      stoppedUnexpectedly: stoppedUnexpectedly.value,
      finalizingCapture: phase.value === "finalizing",
      elapsedMs: elapsedMs.value,
      hasUnsecuredAudio: running || requested.size > 0,
      overdueFrames: overdueFrames.value,
      capturedBytes: capturedBytes.value,
      microphoneLevel: microphoneLevel.value,
    };
  });
  return {
    view,
    async start(createSection) {
      if (startAttempted || disposed)
        throw new Error("A Section Capture workflow can only start once.");
      startAttempted = true;
      try {
        reservation = options.microphoneAccess.acquire(revoke);
        if (!reservation) {
          if (
            !(await options.microphoneAccess.requestTakeover()) ||
            disposed ||
            cancelled ||
            suspended
          )
            return;
          reservation = options.microphoneAccess.acquire(revoke);
          if (!reservation) throw new Error("The microphone is still in use.");
        }
        microphone = await options.openCapture({
          now: () => scheduler.now(),
          onError(error) {
            options.log(`ERR ${error.message}`);
            void stopCapture("capture");
          },
        });
        if (disposed || cancelled || suspended || revoked || !reservation.active) {
          microphone.dispose();
          reservation.release();
          return;
        }
        const created = await createSection();
        if (disposed) {
          if (cancelled) void options.gateway.interrupt(created.audioAssetId).catch(() => {});
          microphone.dispose();
          reservation.release();
          return;
        }
        delivery = createSectionDelivery({
          audioAssetId: created.audioAssetId,
          retryDelaysMs: [config.retryFirstMs, config.retrySecondMs, config.retryThirdMs],
          requestTimeoutMs: config.requestTimeoutMs,
          maxFrameBytes: config.maxFrameBytes,
          gateway: options.gateway,
          scheduler,
          now: () => scheduler.now(),
          log: options.log,
          onAcknowledged(frame) {
            const pending = requested.get(frame.seq);
            if (!pending) return;
            // At the exact deadline acknowledgement wins, regardless of the
            // promise/timer callback ordering within that turn.
            if (scheduler.now() > pending.at + timingValue.secureDeadlineMs) overdue(frame.seq);
            requested.delete(frame.seq);
            refreshOverdue();
            if (
              phase.value === "capturing" &&
              inputUncertain &&
              firstRecoveryFrame !== null &&
              frame.seq >= firstRecoveryFrame &&
              !pending.final
            ) {
              inputUncertain = false;
              firstRecoveryFrame = null;
              emit({ type: "captureVisibilityWarningEnded" });
            }
            emit({
              type: "transportFrameSecured",
              frameId: frame.seq,
              captureActive: phase.value === "capturing",
              finalFrame: pending.final,
              ...(inputUncertain ? { heartbeatSuppressed: true } : {}),
            });
          },
          onDelayed() {}, // Retry timing is diagnostic, not the securing deadline.
          onSealed: () => emit({ type: "audioAssetSealed" }),
          onSealFailure: (error) => emit({ type: "audioAssetSealingFailed", error }),
          onAllowanceRejected: (dimension) => emit({ type: "allowanceRejected", dimension }),
          onAccountSuspended: () => emit({ type: "accountSuspended" }),
          canSeal: () => requested.size === 0,
          requestCaptureStop: (reason) => {
            void stopCapture(reason);
          },
        });
        deliveryRef.value = delivery;
        options.onCreated(created);
        if (suspended || revoked || !reservation.active) {
          if (suspended) delivery.suspend();
          phase.value = "ended";
          microphone.dispose();
          reservation.release();
          delivery.captureNeverStarted(
            suspended
              ? "Capture did not start because its Application Session ended."
              : "Capture did not start because microphone access was taken over.",
          );
          await delivery.closeIfReady();
          return;
        }
        try {
          await microphone.start(accept);
        } catch (error) {
          phase.value = "ended";
          delivery.captureNeverStarted(`Capture could not begin: ${errorMessage(error)}`);
          void delivery.closeIfReady();
          throw error;
        }
        if (disposed || cancelled || revoked || suspended) {
          microphone.dispose();
          reservation.release();
          if (disposed && cancelled) {
            void options.gateway.interrupt(created.audioAssetId).catch(() => {});
          } else if (!disposed) {
            phase.value = "ended";
            delivery.captureNeverStarted(
              suspended
                ? "Capture did not start because its Application Session ended."
                : "Capture did not start because microphone access was taken over.",
            );
            await delivery.closeIfReady();
          }
          return;
        }
        phase.value = "capturing";
        startedAt = scheduler.now();
        emit({ type: "captureStarted" });
        observeInput();
        sampleMicrophoneLevel(++sampleGeneration);
        timing.startFrameTicks();
      } catch (error) {
        microphone?.dispose();
        reservation?.release();
        throw error;
      }
    },
    stop: () => stopCapture("user"),
    pause() {
      if (phase.value !== "capturing" || !microphone?.pause || !microphone.resume) return;
      try {
        microphone.pause();
      } catch {
        void stopCapture("capture");
        return;
      }
      elapsedMs.value = scheduler.now() - startedAt;
      phase.value = "paused";
      finishObservingInput();
      timing.stopFrameTicks();
      clearMicrophoneLevel();
      emit({ type: "capturePaused" });
    },
    resumeCapture() {
      if (phase.value !== "paused" || !microphone?.resume) return;
      try {
        microphone.resume();
      } catch {
        void stopCapture("capture");
        return;
      }
      startedAt = scheduler.now() - elapsedMs.value;
      phase.value = "capturing";
      observeInput();
      timing.startFrameTicks();
      sampleMicrophoneLevel(++sampleGeneration);
      emit({ type: "captureStarted" });
    },
    cancelStartup() {
      if (phase.value !== "preparing") return false;
      cancelled = true;
      microphone?.dispose();
      reservation?.release();
      return true;
    },
    uploadPendingAudio() {
      delivery?.requestUpload();
    },
    retryClose() {
      delivery?.retryClose();
    },
    suspend() {
      suspended = true;
      delivery?.suspend();
      if (phase.value === "capturing" || phase.value === "paused")
        void stopCapture("authentication");
    },
    resume() {
      suspended = false;
      delivery?.resume();
    },
    discard: () => delivery?.discard(),
    dispose() {
      finishObservingInput();
      if (inputUncertain) emit({ type: "captureVisibilityWarningEnded" });
      disposed = true;
      timing.dispose();
      for (const cancel of timers) cancel();
      timers.clear();
      microphone?.dispose();
      clearMicrophoneLevel();
      forceFinalization?.();
      reservation?.release();
      delivery?.dispose();
    },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
