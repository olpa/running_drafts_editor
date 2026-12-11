import { flushPromises, mount } from "@vue/test-utils";
import { computed, shallowRef } from "vue";
import { describe, expect, it, vi } from "vitest";
import { createCaptureAlerts } from "../alerts/capture-alerts.ts";
import type { AccountId } from "../session/gateway.ts";
import { DEFAULT_CONFIG, configKey } from "../shared/config.ts";
import { axe } from "../test-support/axe.ts";
import { ManualScheduler } from "../test-support/manual-scheduler.ts";
import type { UsageSnapshot } from "../usage/gateway.ts";
import type { Usage } from "../usage/usage.ts";
import type { MicrophoneCapture, TransportFrame } from "./capture.ts";
import type { RecordingGateway } from "./gateway.ts";
import RecordingPanel from "./RecordingPanel.vue";
import {
  createApplicationCapture,
  applicationCaptureKey,
  type ApplicationCapture,
} from "./application-capture.ts";

const ACCOUNT_A = "5728cdd2-909d-4207-8303-c04b270c308f" as AccountId;
const ACCOUNT_B = "37a919e8-4091-4c7f-809c-e1c856f3de2c" as AccountId;

class FakeCapture implements MicrophoneCapture {
  private onFrame: ((frame: TransportFrame) => void) | null = null;
  disposed = false;
  level: { averagePercent: number; peakPercent: number } | null = {
    averagePercent: 42,
    peakPercent: 64,
  };
  async start(onFrame: (frame: TransportFrame) => void): Promise<void> {
    this.onFrame = onFrame;
  }
  requestFrame(): void {}
  pause(): void {}
  resume(): void {}
  async stop(): Promise<void> {}
  readLevel(): { averagePercent: number; peakPercent: number } | null {
    return this.level;
  }
  dispose(): void {
    this.disposed = true;
  }
  beforeEmit: () => void = () => {};
  emit(frame: TransportFrame): void {
    this.beforeEmit();
    this.onFrame?.(frame);
  }
}

function harness(
  authorize = true,
  initialLevel: { averagePercent: number; peakPercent: number } | null = {
    averagePercent: 42,
    peakPercent: 64,
  },
) {
  const captures: FakeCapture[] = [];
  let frameTick: (() => void) | null = null;
  const played: string[] = [];
  const volumes: number[] = [];
  const gateway: RecordingGateway = {
    createProject: async () => ({ id: "p", title: "Canonical", createdAt: "x", updatedAt: "x" }),
    getProject: async (id) => ({ id, title: "Existing", createdAt: "x", updatedAt: "x" }),
    createSection: async () => ({ sectionId: "s", audioAssetId: "a", position: 0 }),
    putFrame: () => new Promise(() => undefined),
    complete: async () => ({ id: "a" }) as never,
    interrupt: async () => ({ id: "a" }) as never,
  };
  const cues = {
    prepare() {},
    setVolume: (percent: number) => volumes.push(percent),
    play: (cue: string) => played.push(cue),
    loopProblem: () => () => {},
    dispose() {},
  };
  const recording = createApplicationCapture({
    config: DEFAULT_CONFIG,
    environment: {
      scheduler: {
        now: () => performance.now(),
        schedule(delay, callback) {
          if (Math.abs(delay - DEFAULT_CONFIG.frameIntervalMs) < 1) {
            frameTick = callback;
            return () => {
              if (frameTick === callback) frameTick = null;
            };
          }
          const timer = setTimeout(callback, delay);
          return () => clearTimeout(timer);
        },
      },
      gateway,
      now: () => performance.now(),
      openCapture: async () => {
        const capture = new FakeCapture();
        capture.level = initialLevel;
        capture.beforeEmit = () => {
          const callback = frameTick;
          frameTick = null;
          callback?.();
        };
        captures.push(capture);
        return capture;
      },
    },
    cues,
    alerts: createCaptureAlerts(cues),
    authorizeStart: () => authorize,
  });
  return { recording, captures, played, volumes };
}

function mountPanel(recording: ApplicationCapture) {
  return mount(RecordingPanel, {
    global: {
      provide: {
        [applicationCaptureKey as symbol]: recording,
        [configKey as symbol]: DEFAULT_CONFIG,
      },
    },
  });
}

describe("ApplicationCapture module", () => {
  it("is idle until an Account signs in, and idle again when it leaves without pending work", () => {
    const { recording } = harness();
    expect(recording.hasRecorder.value).toBe(false);
    recording.setSessionAccount(ACCOUNT_A);
    expect(recording.hasRecorder.value).toBe(true);
    expect(recording.ownsCurrentSession.value).toBe(true);
    recording.setSessionAccount(null);
    expect(recording.hasRecorder.value).toBe(false);
    expect(recording.ownsCurrentSession.value).toBe(false);
  });

  it("hands an idle recorder to the next Account", () => {
    const { recording } = harness();
    recording.setSessionAccount(ACCOUNT_A);
    recording.setSessionAccount(ACCOUNT_B);
    expect(recording.hasRecorder.value).toBe(true);
    expect(recording.ownsCurrentSession.value).toBe(true);
    expect(recording.ownershipWarning.value).toBe("");
  });

  it("does not start for an Account that does not own the recorder or when not authorized", async () => {
    const refused = harness(false);
    refused.recording.setSessionAccount(ACCOUNT_A);
    refused.recording.toggle();
    await flushPromises();
    expect(refused.captures).toHaveLength(0);

    const { recording, captures } = harness();
    recording.setSessionAccount(ACCOUNT_A);
    recording.toggle();
    await flushPromises();
    expect(captures).toHaveLength(1);
    expect(recording.snapshot.value.capturing).toBe(true);
  });

  it("keeps unsent audio for its own Account and warns a different Account", async () => {
    const { recording, captures } = harness();
    recording.setSessionAccount(ACCOUNT_A);
    recording.toggle();
    await flushPromises();
    captures[0]!.emit({
      seq: 0,
      startMs: 0,
      endMs: 10_000,
      mediaType: "audio/webm;codecs=opus",
      data: new Blob(["bytes"]),
    });

    recording.setSessionAccount(null);
    expect(recording.hasRetainedWork.value).toBe(true);
    expect(recording.ownershipWarning.value).toMatch(/Pending recording work is retained/u);

    recording.setSessionAccount(ACCOUNT_B);
    expect(recording.ownsCurrentSession.value).toBe(false);
    expect(recording.ownershipWarning.value).toMatch(/different Account/u);

    recording.setSessionAccount(ACCOUNT_A);
    expect(recording.ownershipWarning.value).toBe("");
    expect(recording.ownsCurrentSession.value).toBe(true);
  });

  it("releases capture when permanently disposed", async () => {
    const { recording, captures } = harness();
    recording.setSessionAccount(ACCOUNT_A);
    recording.toggle();
    await flushPromises();
    recording.dispose();
    expect(captures[0]!.disposed).toBe(true);
    expect(recording.hasRecorder.value).toBe(false);
  });

  it("warns only on local threshold crossings and never stops at a reported hard limit", async () => {
    const scheduler = new ManualScheduler();
    const value = shallowRef<Readonly<UsageSnapshot> | null>({
      plan: "free",
      audioStorage: {
        usedBytes: 4,
        grantedBytes: 0,
        warningAtBytes: 8,
        limitBytes: 10,
      },
      audioAssetDuration: { grantedMs: 0, warningAtMs: 500, limitMs: 600 },
    });
    const usage: Usage = {
      snapshot: computed(() => value.value),
      status: computed(() => "ready"),
      problem: computed(() => ""),
      setAccount() {},
      refresh: vi.fn(async () => {}),
      dispose() {},
    };
    const played: string[] = [];
    const captures: FakeCapture[] = [];
    const cues = {
      prepare() {},
      setVolume() {},
      play() {},
      loopProblem: () => () => {},
      dispose() {},
    };
    const recording = createApplicationCapture({
      config: DEFAULT_CONFIG,
      usage,
      allowanceFeedback: {
        active: computed(() => false),
        soundUnavailable: computed(() => false),
        play: (dimension) => played.push(dimension),
        silence() {},
        dispose() {},
      },
      environment: {
        scheduler,
        now: scheduler.now,
        gateway: {
          createProject: async () => ({ id: "p", title: "P", createdAt: "x", updatedAt: "x" }),
          getProject: async () => {
            throw new Error("unused");
          },
          createSection: async () => ({ sectionId: "s", audioAssetId: "a", position: 0 }),
          putFrame: () => new Promise(() => undefined),
          complete: async () => ({ id: "a" }) as never,
          interrupt: async () => ({ id: "a" }) as never,
        },
        openCapture: async () => {
          const capture = new FakeCapture();
          captures.push(capture);
          return capture;
        },
      },
      cues,
      alerts: createCaptureAlerts(cues),
      authorizeStart: () => true,
    });
    recording.setSessionAccount(ACCOUNT_A);
    recording.toggle();
    await flushPromises();
    await scheduler.advanceBy(DEFAULT_CONFIG.frameIntervalMs);
    captures[0]!.emit({
      seq: 0,
      startMs: 0,
      endMs: 700,
      mediaType: "audio/webm;codecs=opus",
      data: new Blob([new Uint8Array(6)]),
    });

    expect(played).toEqual(["duration", "storage"]);
    expect(recording.allowanceWarnings.value).toEqual({
      storageRemainingBytes: 0,
      durationRemainingMs: 0,
    });
    expect(recording.snapshot.value.capturing).toBe(true);

    recording.toggle();
    await flushPromises();
    expect(recording.allowanceWarnings.value.durationRemainingMs).toBeNull();
    expect(recording.allowanceWarnings.value.storageRemainingBytes).toBe(0);
    value.value = {
      ...value.value!,
      audioStorage: { ...value.value!.audioStorage, usedBytes: 1 },
    };
    expect(recording.allowanceWarnings.value.storageRemainingBytes).toBeNull();
    const cueCount = played.length;
    value.value = {
      ...value.value!,
      audioStorage: { ...value.value!.audioStorage, usedBytes: 9 },
    };
    expect(recording.allowanceWarnings.value.storageRemainingBytes).toBe(1);
    expect(played).toHaveLength(cueCount);
    recording.dispose();
  });
});

describe("RecordingPanel", () => {
  it("asks the user to sign in while idle", () => {
    const { recording } = harness();
    const wrapper = mountPanel(recording);
    expect(wrapper.get("[data-testid=start]").attributes("disabled")).toBeDefined();
    expect(wrapper.get("[data-testid=capture-message]").text()).toBe("Sign in to start recording.");
    expect(wrapper.get("[data-testid=project-title]").text()).toBe("New Project");
  });

  it("keeps Stop recording primary below the status while recording and paused", async () => {
    const { recording, played } = harness();
    recording.setSessionAccount(ACCOUNT_A);
    const wrapper = mountPanel(recording);
    const start = wrapper.get("[data-testid=start]");
    expect(start.text()).toBe("Start");
    expect(start.attributes("data-mode")).toBe("start");

    await start.trigger("click");
    await flushPromises();
    const stop = wrapper.get("[data-testid=start]");
    expect(stop.attributes("data-mode")).toBe("stop");
    expect(stop.text()).toBe("Stop recording");
    expect(wrapper.get("button.primary").element).toBe(stop.element);
    expect(wrapper.get(".elapsed-controls").text()).toContain("Pause");
    expect(wrapper.get("header").find("[data-mode=stop]").exists()).toBe(false);
    expect(wrapper.get("[data-testid=capture-indicator]").attributes("data-capturing")).toBe(
      "true",
    );
    expect(wrapper.get("[data-testid=capture-message]").text()).toBe("Recording");
    expect(wrapper.find("[data-testid=capture-progress]").exists()).toBe(false);
    expect(played).toContain("capture-started");
    expect(wrapper.get("[data-testid=project-title]").text()).toBe("Canonical");
    expect(wrapper.get("[data-testid=microphone-level]").attributes("aria-valuenow")).toBe("42");
    expect(wrapper.get("[data-testid=microphone-level]").findAll("span")).toHaveLength(1);

    await wrapper.get(".elapsed-controls button").trigger("click");
    expect(wrapper.get(".elapsed-controls button").text()).toBe("Resume recording");
    expect(wrapper.get("button.primary").element).toBe(stop.element);
    await stop.trigger("click");
    await flushPromises();
    expect(wrapper.find("[data-mode=stop]").exists()).toBe(false);
    wrapper.unmount();
    recording.dispose();
  });

  it("controls every cue through an accessible transient master volume", async () => {
    const { recording, volumes } = harness();
    const wrapper = mountPanel(recording);
    const volume = wrapper.get<HTMLInputElement>("[data-testid=cue-volume]");

    expect(volume.attributes()).toMatchObject({ min: "0", max: "100", step: "5" });
    expect(volume.element.value).toBe("50");
    expect(wrapper.get('label[for="cue-volume"]').text()).toBe("Cue sound volume");
    expect(wrapper.get("[data-testid=cue-volume-value]").text()).toBe("50%");
    expect(volumes).toEqual([50]);

    volume.element.stepUp();
    await volume.trigger("input");
    expect(volume.element.value).toBe("55");
    expect(wrapper.get("[data-testid=cue-volume-value]").text()).toBe("55%");
    expect(volumes).toEqual([50, 55]);

    await volume.setValue(0);
    expect(recording.cueVolumePercent.value).toBe(0);
    expect(volumes).toEqual([50, 55, 0]);
    expect(wrapper.get("[data-testid=cue-volume-value]").text()).toBe("0%");
  });

  it("distinguishes an inactive microphone meter from active silence", async () => {
    const { recording, captures } = harness(true, { averagePercent: 0, peakPercent: 0 });
    recording.setSessionAccount(ACCOUNT_A);
    const wrapper = mountPanel(recording);
    expect(wrapper.find("[data-testid=microphone-level]").exists()).toBe(false);
    expect(wrapper.find("[data-testid=microphone-off]").exists()).toBe(true);

    await wrapper.get("[data-testid=start]").trigger("click");
    await flushPromises();
    expect(captures).toHaveLength(1);
    const meter = wrapper.get("[data-testid=microphone-level]");
    expect(meter.attributes("aria-valuenow")).toBe("0");
    expect(meter.attributes("data-active")).toBe("true");
    expect(wrapper.find("[data-testid=microphone-off]").exists()).toBe(false);
  });

  it("has no detectable accessibility violations", async () => {
    const { recording } = harness();
    recording.setSessionAccount(ACCOUNT_A);
    const wrapper = mountPanel(recording);
    expect(await axe(wrapper.element as HTMLElement)).toHaveNoViolations();
  });
});
