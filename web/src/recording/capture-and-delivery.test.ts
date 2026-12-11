import { afterEach, describe, expect, it } from "vitest";
import { createCaptureAlerts } from "../alerts/capture-alerts.ts";
import { DEFAULT_CONFIG } from "../shared/config.ts";
import type { AudioAssetSummary } from "../shared/project-types.ts";
import { ManualScheduler, settle } from "../test-support/manual-scheduler.ts";
import type { CaptureOptions, MicrophoneCapture, TransportFrame } from "./capture.ts";
import { createCaptureAndDelivery, type CaptureAndDelivery } from "./capture-and-delivery.ts";
import { createCaptureFeedback } from "./capture-feedback.ts";
import type { FrameAck, RecordingGateway } from "./gateway.ts";
import { createMicrophoneAccess } from "./microphone-access.ts";
import type { SectionEvent } from "./section-events.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const ack = (sequence: number): FrameAck => ({
  sequence,
  acknowledged: true,
  nextExpectedSequence: sequence + 1,
  sha256: "a".repeat(64),
});
const sealed = (reason: "completed" | "interrupted"): AudioAssetSummary => ({
  id: "asset",
  mediaType: "audio/webm;codecs=opus",
  isSealed: true,
  sealReason: reason,
  createdAt: "now",
  updatedAt: "now",
  frameCount: 0,
  observedDurationMs: 0,
  storedBytes: 0,
});
class Microphone implements MicrophoneCapture {
  private inputListener: ((input: { hidden: boolean; listening: boolean }) => void) | null = null;
  private input = { hidden: false, listening: true };
  private sink: ((frame: TransportFrame) => void) | null = null;
  private sequence = 0;
  private end = 0;
  requests = 0;
  stops = 0;
  released = false;
  autoBlob = true;
  finalBlob = true;
  startFailure = false;
  stopFailure = false;
  stalledStop = false;
  level: { averagePercent: number; peakPercent: number } | null = null;
  readonly stopping = deferred<void>();
  constructor(
    readonly clock: ManualScheduler,
    readonly options: CaptureOptions,
  ) {}
  async start(sink: (frame: TransportFrame) => void) {
    if (this.startFailure) throw new Error("start failed");
    this.sink = sink;
  }
  requestFrame(): void {
    this.requests++;
    if (this.autoBlob) this.emit();
  }
  emit(): void {
    const startMs = this.end;
    this.end = Math.max(this.end + 1, this.clock.now());
    this.sink?.({
      seq: this.sequence++,
      startMs,
      endMs: this.end,
      mediaType: "audio/webm;codecs=opus",
      data: new Blob(["audio"]),
    });
  }
  pause(): void {}
  resume(): void {}
  observeInput(listener: (input: { hidden: boolean; listening: boolean }) => void): () => void {
    this.inputListener = listener;
    listener(this.input);
    return () => {
      this.inputListener = null;
    };
  }
  setInput(hidden: boolean, listening = !hidden): void {
    this.input = { hidden, listening };
    this.inputListener?.(this.input);
  }
  async stop(): Promise<void> {
    this.stops++;
    if (this.stalledStop) return this.stopping.promise;
    if (this.stopFailure) throw new Error("finalization failed");
    if (this.finalBlob) this.emit();
    this.released = true;
  }
  readLevel(): { averagePercent: number; peakPercent: number } | null {
    return this.level;
  }
  dispose(): void {
    this.released = true;
    this.stopping.resolve();
  }
}
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
function harness(config: { frameIntervalMs?: number; secureDeadlineMs?: number } = {}) {
  const scheduler = new ManualScheduler();
  const access = createMicrophoneAccess();
  const microphones: Microphone[] = [];
  const events: SectionEvent[] = [];
  const sounds: string[] = [];
  const requests: {
    asset: string;
    frame: TransportFrame;
    result: ReturnType<typeof deferred<FrameAck>>;
  }[] = [];
  let closeFailures = 0;
  let completeCount = 0;
  let interruptCount = 0;
  let created = 0;
  let startupFailure = false;
  let permissionFailure = false;
  const cues = {
    prepare() {},
    play: (cue: string) => sounds.push(cue),
    loopProblem: () => {
      sounds.push("problem");
      return () => {};
    },
    loopVisibilityWarning: () => {
      sounds.push("quiet warning");
      return () => sounds.push("quiet warning stopped");
    },
    dispose() {},
  };
  const alerts = createCaptureAlerts(cues);
  const feedback = createCaptureFeedback(cues, alerts);
  const gateway: RecordingGateway = {
    createProject: async () => {
      throw new Error("unused");
    },
    getProject: async () => {
      throw new Error("unused");
    },
    createSection: async () => {
      throw new Error("unused");
    },
    putFrame(asset, frame) {
      const result = deferred<FrameAck>();
      requests.push({ asset, frame, result });
      return result.promise;
    },
    async complete() {
      completeCount++;
      if (closeFailures-- > 0) throw new Error("sealing failed");
      return sealed("completed");
    },
    async interrupt() {
      interruptCount++;
      if (closeFailures-- > 0) throw new Error("sealing failed");
      return sealed("interrupted");
    },
  };
  function create(): CaptureAndDelivery {
    let sectionId = "uncreated";
    const workflow = createCaptureAndDelivery({
      config: { ...DEFAULT_CONFIG, ...config },
      gateway,
      scheduler,
      microphoneAccess: access,
      async openCapture(options) {
        if (permissionFailure) throw new Error("permission denied");
        const microphone = new Microphone(scheduler, options);
        microphone.startFailure = startupFailure;
        microphones.push(microphone);
        return microphone;
      },
      onCreated(created) {
        sectionId = created.sectionId;
      },
      log() {},
      onEvent(event) {
        events.push(event);
        feedback(sectionId, event);
      },
    });
    cleanups.push(() => workflow.dispose());
    return workflow;
  }
  async function start(workflow = create()) {
    await workflow.start(async () => ({
      sectionId: `section-${++created}`,
      audioAssetId: `asset-${created}`,
      position: created - 1,
    }));
    return workflow;
  }
  async function secure(index: number) {
    const request = requests[index]!;
    request.result.resolve(ack(request.frame.seq));
    await settle();
  }
  cleanups.push(() => {
    feedback.dispose();
    alerts.dispose();
    access.dispose();
  });
  return {
    scheduler,
    access,
    events,
    sounds,
    alerts,
    feedback,
    microphones,
    requests,
    create,
    start,
    secure,
    failCloses(count: number) {
      closeFailures = count;
    },
    failStartup() {
      startupFailure = true;
    },
    failPermission() {
      permissionFailure = true;
    },
    get interruptCount() {
      return interruptCount;
    },
    get completeCount() {
      return completeCount;
    },
  };
}

describe("CaptureAndDelivery", () => {
  it("waits for a fully post-return frame before reassuring the user", async () => {
    const run = harness();
    const workflow = await run.start();
    const microphone = run.microphones[0]!;
    await run.scheduler.advanceBy(5000);
    microphone.setInput(true);
    await run.secure(0);
    expect(workflow.view.value.securedMs).toBe(5000);
    expect(run.sounds).toEqual(["capture-started", "quiet warning"]);

    await run.scheduler.advanceBy(1000);
    microphone.setInput(false, false);
    await run.scheduler.advanceBy(1000);
    microphone.setInput(false);
    await run.scheduler.advanceBy(3000);
    await run.secure(1);
    expect(run.sounds).toEqual(["capture-started", "quiet warning"]);
    await run.scheduler.advanceBy(5000);
    await run.secure(2);
    expect(run.sounds).toEqual([
      "capture-started",
      "quiet warning",
      "quiet warning stopped",
      "healthy-heartbeat",
    ]);
    expect(run.feedback.visibilityWarnings.value).toEqual([
      { sectionId: "section-1", warningId: 1, startMs: 5000, endMs: 7000 },
    ]);
    await workflow.stop();
    await run.secure(3);
    expect(run.feedback.visibilityWarnings.value).toHaveLength(1);
  });

  it("keeps separate boxes and silences their shared sound on any acknowledgement or Stop", async () => {
    const run = harness();
    const workflow = await run.start();
    const microphone = run.microphones[0]!;
    workflow.pause();
    microphone.setInput(true);
    microphone.setInput(false);
    expect(run.feedback.visibilityWarnings.value).toEqual([]);
    workflow.resumeCapture();
    microphone.setInput(true);
    microphone.setInput(false);
    microphone.setInput(true);
    expect(run.feedback.visibilityWarnings.value).toHaveLength(2);
    run.feedback.acknowledgeVisibilityWarning("section-1", 1);
    expect(run.sounds.at(-1)).toBe("quiet warning stopped");
    expect(run.feedback.visibilityWarnings.value.map((warning) => warning.warningId)).toEqual([2]);
    microphone.setInput(false);
    microphone.setInput(true);
    expect(run.sounds.at(-1)).toBe("quiet warning");
    await workflow.stop();
    expect(run.sounds.at(-1)).toBe("quiet warning stopped");
    expect(run.feedback.visibilityWarnings.value.map((warning) => warning.warningId)).toEqual([
      2, 3,
    ]);
  });

  it("keeps the visibility alarm request when a Capture error is raised", async () => {
    const run = harness();
    await run.start();
    run.microphones[0]!.setInput(true);
    run.alerts.raise({ kind: "unrequested-capture-stop", sectionId: "other-section" });
    expect(run.sounds).toEqual(["capture-started", "quiet warning", "problem"]);

    run.alerts.acknowledgeAll();
    expect(run.feedback.visibilityWarnings.value).toHaveLength(1);
    expect(run.sounds).not.toContain("quiet warning stopped");
    run.feedback.acknowledgeVisibilityWarning("section-1", 1);
    expect(run.sounds.at(-1)).toBe("quiet warning stopped");
  });
  it("stops frame ticks while paused and restarts them on the same run", async () => {
    const { scheduler, microphones, create, requests, sounds } = harness();
    const workflow = create();
    await workflow.start(async () => ({
      sectionId: "section",
      audioAssetId: "asset",
      position: 0,
    }));
    await scheduler.advanceBy(1000);
    workflow.pause();
    const pausedTime = workflow.view.value.elapsedMs;
    await scheduler.advanceBy(10_000);
    expect(workflow.view.value.paused).toBe(true);
    expect(workflow.view.value.elapsedMs).toBe(pausedTime);
    expect(requests).toHaveLength(0);
    workflow.resumeCapture();
    await scheduler.advanceBy(3_999);
    expect(requests).toHaveLength(0);
    await scheduler.advanceBy(1);
    expect(requests).toHaveLength(1);
    expect(microphones).toHaveLength(1);
    expect(workflow.view.value.elapsedMs).toBe(pausedTime + 4_000);
    expect(sounds).toEqual(["capture-started", "capture-paused", "capture-started"]);
  });

  it("preserves recent microphone history through repeated pauses", async () => {
    const run = harness();
    const workflow = await run.start();
    const microphone = run.microphones[0]!;
    microphone.level = { averagePercent: 70, peakPercent: 70 };
    await run.scheduler.advanceBy(200);

    for (const nextLevel of [35, 50]) {
      const history = workflow.view.value.microphoneHistory;
      workflow.pause();
      microphone.level = null;
      await run.scheduler.advanceBy(10_000);
      expect(workflow.view.value.microphoneHistory).toEqual(history);

      workflow.resumeCapture();
      expect(workflow.view.value.microphoneHistory).toEqual(history);
      microphone.level = { averagePercent: nextLevel, peakPercent: nextLevel };
      await run.scheduler.advanceBy(100);
      expect(workflow.view.value.microphoneHistory).toEqual([...history, nextLevel]);
    }

    const history = workflow.view.value.microphoneHistory;
    workflow.pause();
    workflow.resumeCapture();
    workflow.pause();
    workflow.resumeCapture();
    expect(workflow.view.value.microphoneHistory).toEqual(history);
  });

  it("finalizes from Pause without resuming the recorder", async () => {
    const run = harness();
    const workflow = await run.start();
    await run.scheduler.advanceBy(1200);
    workflow.pause();
    await run.scheduler.advanceBy(5000);
    await workflow.stop();
    expect(workflow.view.value.elapsedMs).toBe(1200);
    expect(run.microphones[0]?.stops).toBe(1);
    expect(run.sounds).toEqual(["capture-started", "capture-paused"]);
    await run.secure(0);
    expect(workflow.view.value.completion).toBe("succeeded");
  });

  it("samples, decays, holds, and clears microphone level without controlling Capture", async () => {
    const h = harness();
    const workflow = await h.start();
    const microphone = h.microphones[0]!;
    expect(workflow.view.value.microphoneLevel).toBeNull();

    microphone.level = { averagePercent: 90, peakPercent: 98 };
    await h.scheduler.advanceBy(100);
    expect(workflow.view.value.microphoneLevel).toEqual({
      valuePercent: 90,
      peakPercent: 98,
    });

    microphone.level = { averagePercent: 0, peakPercent: 0 };
    await h.scheduler.advanceBy(100);
    expect(workflow.view.value.microphoneLevel).toEqual({
      valuePercent: 57,
      peakPercent: 98,
    });
    await h.scheduler.advanceBy(200);
    expect(workflow.view.value.microphoneLevel).toEqual({
      valuePercent: 0,
      peakPercent: 98,
    });
    await h.scheduler.advanceBy(300);
    expect(workflow.view.value.microphoneLevel).toEqual({
      valuePercent: 0,
      peakPercent: 65,
    });

    microphone.level = null;
    await h.scheduler.advanceBy(100);
    expect(workflow.view.value.microphoneLevel).toBeNull();
    expect(workflow.view.value.capturing).toBe(true);

    await workflow.stop();
    expect(workflow.view.value.microphoneLevel).toBeNull();
  });
  it("shares one securing budget between Blob production and HTTP acknowledgement", async () => {
    const h = harness();
    const workflow = await h.start();
    const microphone = h.microphones[0]!;
    microphone.autoBlob = false;
    await h.scheduler.advanceBy(5_000);
    expect(microphone.requests).toBe(1);
    expect(workflow.view.value.pendingFrames).toBe(1);
    await h.scheduler.advanceBy(1800);
    microphone.emit();
    await h.scheduler.advanceBy(200);
    expect(h.sounds).toEqual(["capture-started", "problem"]);
    expect(workflow.view.value.overdueFrames).toEqual([{ frameId: 0, elapsedSeconds: 2 }]);
    await h.scheduler.advanceBy(1000);
    expect(workflow.view.value.overdueFrames[0]!.elapsedSeconds).toBe(3);
    await h.scheduler.advanceBy(1000);
    expect(workflow.view.value.overdueFrames[0]!.elapsedSeconds).toBe(4);
    await h.secure(0);
    expect(workflow.view.value.overdueFrames).toEqual([]);
    expect(h.sounds).toEqual(["capture-started", "problem", "healthy-heartbeat"]);
  });
  it("acknowledges a healthy frame immediately and ignores its obsolete deadline", async () => {
    const h = harness();
    const workflow = await h.start();
    await h.scheduler.advanceBy(5_000);
    await h.secure(0);
    expect(h.sounds).toEqual(["capture-started", "healthy-heartbeat"]);
    await h.scheduler.advanceBy(2000);
    expect(workflow.view.value.overdueFrames).toEqual([]);
    expect(h.sounds).toEqual(["capture-started", "healthy-heartbeat"]);
  });
  it.each(["before", "after"])(
    "lets an exact-deadline acknowledgement win when registered %s the deadline",
    async (order) => {
      const h = harness();
      const workflow = await h.start();
      if (order === "before")
        h.scheduler.schedule(7_000, () => {
          const r = h.requests[0]!;
          r.result.resolve(ack(0));
        });
      await h.scheduler.advanceBy(5_000);
      if (order === "after")
        h.scheduler.schedule(2000, () => {
          h.requests[0]!.result.resolve(ack(0));
        });
      await h.scheduler.advanceBy(2000);
      expect(h.sounds).toEqual(["capture-started", "healthy-heartbeat"]);
      expect(workflow.view.value.overdueFrames).toEqual([]);
    },
  );
  it("does not count scheduler drift before the actual frame request as a failure", async () => {
    const h = harness();
    await h.start();
    h.scheduler.jumpBy(5_400);
    await h.scheduler.advanceBy(0);
    expect(h.microphones[0]!.requests).toBe(1);
    expect(h.sounds).toEqual(["capture-started"]);
    await h.secure(0);
    await h.scheduler.advanceBy(4600);
    expect(h.microphones[0]!.requests).toBe(1);
    await h.scheduler.advanceBy(400);
    expect(h.microphones[0]!.requests).toBe(2);
  });
  it("counts missing Blobs in backlog and warns independently for every request", async () => {
    const h = harness();
    const workflow = await h.start();
    h.microphones[0]!.autoBlob = false;
    h.microphones[0]!.finalBlob = false;
    await h.scheduler.advanceBy(7_000);
    expect(h.sounds).toEqual(["capture-started", "problem"]);
    await h.scheduler.advanceBy(5_000);
    expect(h.events.filter((e) => e.type === "unrequestedCaptureStopped")).toHaveLength(1);
    expect(h.microphones[0]!.stops).toBe(1);
    expect(workflow.view.value.pendingFrames).toBe(2);
    expect(workflow.view.value.overdueFrames.map((f) => f.frameId)).toEqual([0, 1]);
    expect(h.events.filter((e) => e.type === "transportFrameOverdue")).toHaveLength(2);
    expect(h.completeCount).toBe(0);
  });
  it("seals an interrupted paused run once a late acknowledgement drains the queue", async () => {
    const h = harness();
    const workflow = await h.start();
    h.microphones[0]!.finalBlob = false;
    await h.scheduler.advanceBy(5_000);
    workflow.pause();
    await h.scheduler.advanceBy(30_000);
    expect(h.requests).toHaveLength(4);
    h.requests[3]!.result.reject(new Error("Last retry failed"));
    await settle();

    expect(workflow.view.value.stoppedUnexpectedly).toBe(true);
    expect(workflow.view.value.canUploadPending).toBe(true);
    expect(h.interruptCount).toBe(0);

    await h.secure(0);
    await h.secure(1);
    expect(workflow.view.value.securedMs).toBe(5_000);
    expect(workflow.view.value.hasUnsecuredAudio).toBe(false);
    expect(workflow.view.value.awaitingSeal).toBe(false);
    expect(h.interruptCount).toBe(1);
    expect(h.completeCount).toBe(0);
    expect(h.sounds).not.toContain("capture-completed");
  });

  it("retries once before allowing the second frame and interrupting stalled Capture", async () => {
    const h = harness();
    await h.start();

    await h.scheduler.advanceBy(5_000);
    expect(h.requests.map((request) => request.frame.seq)).toEqual([0]);
    await h.scheduler.advanceBy(2_000);
    expect(h.events.filter((event) => event.type === "transportFrameOverdue")).toHaveLength(1);
    await h.scheduler.advanceBy(1_000);
    expect(h.requests.map((request) => request.frame.seq)).toEqual([0, 0]);
    expect(h.events.some((event) => event.type === "unrequestedCaptureStopped")).toBe(false);

    await h.scheduler.advanceBy(2_000);
    expect(h.microphones[0]!.requests).toBe(2);
    expect(h.events.filter((event) => event.type === "unrequestedCaptureStopped")).toHaveLength(1);
  });
  it("user stop is silent; its final frame has a deadline and no heartbeat", async () => {
    const h = harness({ secureDeadlineMs: 500 });
    const workflow = await h.start();
    await workflow.stop();
    expect(h.sounds).toEqual(["capture-started"]);
    await h.scheduler.advanceBy(500);
    expect(h.sounds).toEqual(["capture-started", "problem"]);
    await h.scheduler.advanceBy(500);
    expect(workflow.view.value.overdueFrames[0]!.elapsedSeconds).toBe(1);
    await h.secure(0);
    expect(h.sounds).toEqual(["capture-started", "problem", "capture-completed"]);
    await h.scheduler.advanceBy(20_000);
    expect(h.microphones[0]!.requests).toBe(0);
  });
  it("old Section recovery has no heartbeat but sealing completes during newer Capture", async () => {
    const h = harness();
    const old = await h.start();
    await h.scheduler.advanceBy(5_000);
    await old.stop();
    await h.start();
    await h.secure(0);
    await h.secure(1);
    expect(h.sounds).toEqual(["capture-started", "capture-started", "capture-completed"]);
    expect(
      h.events
        .filter((e) => e.type === "transportFrameSecured")
        .map((e) => e.captureActive && !e.finalFrame),
    ).toEqual([false, false]);
  });
  it("emits immediate overlapping acknowledgements without a sound queue", async () => {
    const h = harness({ frameIntervalMs: 50 });
    await h.start();
    await h.scheduler.advanceBy(50);
    await h.secure(0);
    await h.scheduler.advanceBy(50);
    await h.secure(1);
    // Both are emitted at the acknowledgement moment, with no sound-duration wait.
    expect(h.sounds).toEqual(["capture-started", "healthy-heartbeat", "healthy-heartbeat"]);
  });
  it("distinguishes user-stop finalization and sealing failures, including failed retries", async () => {
    const h = harness();
    const workflow = await h.start();
    h.microphones[0]!.stopFailure = true;
    h.failCloses(2);
    await workflow.stop();
    expect(h.events.map((e) => e.type)).toEqual([
      "captureStarted",
      "captureFinalizationFailed",
      "audioAssetSealingFailed",
    ]);
    expect(h.sounds).toEqual(["capture-started", "problem"]);
    workflow.retryClose();
    await settle();
    expect(h.events.filter((e) => e.type === "audioAssetSealingFailed")).toHaveLength(2);
    workflow.retryClose();
    await settle();
    expect(h.sounds.at(-1)).toBe("problem");
    expect(h.events.some((e) => e.type === "unrequestedCaptureStopped")).toBe(false);
  });
  it("does not raise a Capture alert before Capture begins and releases failed startup access", async () => {
    const h = harness();
    h.failStartup();
    await expect(h.start()).rejects.toThrow("start failed");
    expect(h.events.some((e) => e.type === "unrequestedCaptureStopped")).toBe(false);
    expect(h.microphones[0]!.released).toBe(true);
    expect(h.access.acquire(() => {})).not.toBeNull();
    const denied = harness();
    denied.failPermission();
    await expect(denied.start()).rejects.toThrow("permission denied");
    expect(denied.events).toEqual([]);
    expect(denied.access.acquire(() => {})).not.toBeNull();
  });
  it("allows explicit takeover of a stalled active holder while keeping its retained audio", async () => {
    const h = harness();
    const old = await h.start();
    await h.scheduler.advanceBy(5_000);
    const original = h.requests[0]!.frame.data;
    h.microphones[0]!.stalledStop = true;
    const next = h.create();
    const starting = h.start(next);
    await settle();
    expect(h.access.takeoverRequested.value).toBe(true);
    h.access.confirmTakeover();
    await starting;
    expect(h.microphones[0]!.released).toBe(true);
    expect(next.view.value.capturing).toBe(true);
    expect(old.view.value.pendingFrames).toBe(1);
    expect(h.requests[0]!.frame.data).toBe(original);
    expect(h.events.filter((e) => e.type === "unrequestedCaptureStopped")).toHaveLength(0);
    await h.secure(0);
    expect(h.sounds.at(-1)).toBe("capture-completed");
    // The old holder's final cleanup must not release the new reservation.
    expect(h.access.acquire(() => {})).toBeNull();
  });
  it("disposes all timing and browser resources without later events", async () => {
    const h = harness();
    const workflow = await h.start();
    await h.scheduler.advanceBy(5_000);
    workflow.dispose();
    expect(h.scheduler.pendingCount).toBe(0);
    await h.secure(0);
    await h.scheduler.advanceBy(60_000);
    expect(h.events.map((e) => e.type)).toEqual(["captureStarted", "transportFrameCaptured"]);
    expect(h.microphones[0]!.released).toBe(true);
  });
});

it("closes a Section created after its startup reservation was taken over", async () => {
  const h = harness();
  const first = h.create();
  const creation = deferred<void>();
  const pending = first.start(async () => {
    await creation.promise;
    return { sectionId: "late-section", audioAssetId: "late-asset", position: 0 };
  });
  await settle();
  await expect(
    first.start(async () => {
      throw new Error("must not run");
    }),
  ).rejects.toThrow("only start once");
  const second = h.start();
  await settle();
  h.access.confirmTakeover();
  const next = await second;
  creation.resolve();
  await pending;
  expect(h.microphones[0]!.released).toBe(true);
  expect(next.view.value.capturing).toBe(true);
  expect(first.view.value.awaitingSeal).toBe(false);
  expect(h.events.filter((event) => event.type === "unrequestedCaptureStopped")).toHaveLength(0);
  expect(h.events.filter((event) => event.type === "audioAssetSealed")).toHaveLength(1);
  expect(h.access.acquire(() => {})).toBeNull();
});
