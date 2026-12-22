import { flushPromises } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectsGateway } from "../projects/gateway.ts";
import type { CaptureOptions, MicrophoneCapture, TransportFrame } from "../recording/capture.ts";
import type { FrameAck, RecordingGateway } from "../recording/gateway.ts";
import type { AccountId, CurrentSession, SessionGateway } from "../session/gateway.ts";
import { resolveProvider } from "../session/providers.ts";
import { DEFAULT_CONFIG } from "../shared/config.ts";
import { ApiError } from "../shared/http.ts";
import type { AudioAssetSummary, ProjectSummary } from "../shared/project-types.ts";
import { axe } from "../test-support/axe.ts";
import type { UsageSnapshot } from "../usage/gateway.ts";
import { createApplication, type Application, type ApplicationAdapters } from "./application.ts";

const ACCOUNT_A = "5728cdd2-909d-4207-8303-c04b270c308f" as AccountId;
const ACCOUNT_B = "37a919e8-4091-4c7f-809c-e1c856f3de2c" as AccountId;
const HOUR = 60 * 60 * 1000;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

function asset(id: string, sealReason: "completed" | "interrupted"): AudioAssetSummary {
  return {
    id,
    mediaType: "audio/webm;codecs=opus",
    isSealed: true,
    sealReason,
    createdAt: "now",
    updatedAt: "now",
    frameCount: 0,
    observedDurationMs: 0,
    storedBytes: 0,
  };
}

function session(accountId: AccountId, remainingMs: number): CurrentSession {
  return {
    account: { id: accountId },
    provider: resolveProvider("google"),
    profile: {
      email: null,
      emailVerified: null,
      displayName: null,
      givenName: null,
      familyName: null,
      pictureUrl: null,
      locale: null,
    },
    sessionExpiresAt: new Date(Date.now() + remainingMs).toISOString(),
    termsAcceptance: { termsDate: "2026-12-05", acceptedAt: "2026-12-05T12:00:00Z" },
  };
}

class FakeCapture implements MicrophoneCapture {
  private onFrame: ((frame: TransportFrame) => void) | null = null;
  private onInput: ((input: { hidden: boolean; listening: boolean }) => void) | null = null;
  disposed = false;
  constructor(readonly options: CaptureOptions) {}
  async start(onFrame: (frame: TransportFrame) => void): Promise<void> {
    this.onFrame = onFrame;
  }
  requestFrame(): void {}
  pause(): void {}
  resume(): void {}
  async stop(): Promise<void> {}
  observeInput(onInput: (input: { hidden: boolean; listening: boolean }) => void): () => void {
    this.onInput = onInput;
    return () => {
      this.onInput = null;
    };
  }
  setHidden(hidden: boolean): void {
    this.onInput?.({ hidden, listening: !hidden });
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

class FakeRecordingGateway implements RecordingGateway {
  readonly assetId = "recording-owned-by-account-a";
  readonly requests: {
    assetId: string;
    frame: TransportFrame;
    result: ReturnType<typeof deferred<FrameAck>>;
  }[] = [];
  async createProject(): Promise<ProjectSummary> {
    return { id: "project-a", title: "Canonical", createdAt: "now", updatedAt: "now" };
  }
  async getProject(projectId: string): Promise<ProjectSummary> {
    return { id: projectId, title: "Existing", createdAt: "now", updatedAt: "now" };
  }
  async createSection() {
    return { sectionId: "section-a", audioAssetId: this.assetId, position: 0 };
  }
  putFrame(assetId: string, frame: TransportFrame): Promise<FrameAck> {
    const result = deferred<FrameAck>();
    this.requests.push({ assetId, frame, result });
    return result.promise;
  }
  async complete(): Promise<AudioAssetSummary> {
    return asset(this.assetId, "completed");
  }
  async interrupt(): Promise<AudioAssetSummary> {
    return asset(this.assetId, "interrupted");
  }
}

/** A session backend whose answers the test changes while the application runs. */
function sessionBackend() {
  const backend = {
    current: session(ACCOUNT_A, 8 * HOUR) as CurrentSession | "signedOut" | "failure",
    currentAttempts: 0,
    logouts: [] as Promise<void>[],
    logoutAttempts: 0,
  };
  const gateway: SessionGateway = {
    async current() {
      backend.currentAttempts++;
      if (backend.current === "signedOut") {
        throw new ApiError("GET", "/api/v1/me", 401, { code: "authentication_required" });
      }
      if (backend.current === "failure") throw new ApiError("GET", "/api/v1/me", 503);
      return backend.current;
    },
    acceptTerms: async () => {
      throw new Error("Unexpected Terms acceptance");
    },
    logout: () => backend.logouts[backend.logoutAttempts++] ?? Promise.resolve(),
    loginUrl: (key) => `https://api.example.test/auth/login/${key}`,
  };
  return { backend, gateway };
}

const mounted: Application[] = [];
const roots: HTMLElement[] = [];

function mountApplication(
  adapters: ApplicationAdapters = {},
  deleteProject: ProjectsGateway["deleteProject"] = async () => {
    throw new Error("Unexpected Project deletion");
  },
  renameProject: ProjectsGateway["renameProject"] = async () => {
    throw new Error("Unexpected Project rename");
  },
) {
  const captures: FakeCapture[] = [];
  let frameTick: (() => void) | null = null;
  let microphonePermission: Promise<void> | undefined;
  const recordingGateway = new FakeRecordingGateway();
  const { backend, gateway } = sessionBackend();
  const application = createApplication({
    sessionGateway: gateway,
    recordingGateway,
    projectsGateway: {
      renameProject,
      renameSection: async () => {
        throw new Error("Unexpected section rename");
      },
      deleteProject,
      listProjects: async () => [],
      getProjectDetail: async (projectId) => ({
        id: projectId,
        title: "Existing",
        createdAt: "now",
        updatedAt: "now",
        serverTime: "now",
        document: { sections: [] },
      }),
      getAudioAsset: async () => {
        throw new Error("Unexpected Audio Asset read");
      },
      confirmEnded: async () => {
        throw new Error("Unexpected confirmation");
      },
      audioDownloadUrl: (id) => `https://api.example.test/audio-assets/${id}/download`,
      resolvePlaybackUrl: async (id) => `https://api.example.test/audio-assets/${id}/snapshot`,
      probePlayback: async () => ({ status: 206, referenceId: null }),
    } satisfies ProjectsGateway,
    billingGateway: {
      current: async () => ({ canUpgrade: false, canManageSubscription: false }),
      createSession: async () => {
        throw new Error("Unexpected billing session");
      },
    },
    usageGateway: {
      current: async (): Promise<UsageSnapshot> => ({
        plan: "free",
        audioStorage: {
          usedBytes: 0,
          grantedBytes: 0,
          warningAtBytes: 58_720_256,
          limitBytes: 67_108_864,
        },
        audioAssetDuration: {
          grantedMs: 0,
          warningAtMs: 480_000,
          limitMs: 600_000,
        },
      }),
    },
    confirmDiscardPending: () => true,
    cues: {
      prepare() {},
      setVolume() {},
      play() {},
      loopProblem: () => () => {},
      dispose() {},
    },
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
      now: () => performance.now(),
      openCapture: async (options) => {
        const capture = new FakeCapture(options);
        capture.beforeEmit = () => {
          const callback = frameTick;
          frameTick = null;
          callback?.();
        };
        captures.push(capture);
        await microphonePermission;
        return capture;
      },
    },
    ...adapters,
  });
  const root = document.createElement("div");
  document.body.append(root);
  application.app.mount(root);
  mounted.push(application);
  roots.push(root);
  return {
    application,
    root,
    captures,
    recordingGateway,
    backend,
    holdMicrophonePermission() {
      const permission = deferred<void>();
      microphonePermission = permission.promise;
      return () => permission.resolve();
    },
  };
}

afterEach(() => {
  for (const application of mounted.splice(0)) application.app.unmount();
  for (const root of roots.splice(0)) root.remove();
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
});

function button(root: HTMLElement, label: string): HTMLButtonElement | null {
  return (
    [...root.querySelectorAll("button")].find(
      (candidate) =>
        (candidate.getAttribute("aria-label") ?? candidate.textContent?.trim()) === label,
    ) ?? null
  );
}

function testId(root: HTMLElement, id: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

async function openNewCapture(root: HTMLElement): Promise<void> {
  testId(root, "new-recording")!.click();
  await flushPromises();
  expect(testId(root, "capture-modal")).not.toBeNull();
}

describe("application", () => {
  it("retains real queued audio across short-session reauthentication and resumes only for its Account", async () => {
    window.history.replaceState(null, "", "/projects/one?tab=record");
    const { application, root, captures, recordingGateway, backend } = mountApplication();
    await application.router.isReady();
    await flushPromises();
    expect(testId(root, "usage-summary")).toBeNull();

    testId(root, "record-more")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).not.toBeNull();
    const capture = captures[0]!;
    const exactBytes = new Blob([new Uint8Array([0, 17, 42, 128, 255])], {
      type: "audio/webm;codecs=opus",
    });
    const queuedFrame: TransportFrame = {
      seq: 0,
      startMs: 0,
      endMs: 10_000,
      mediaType: exactBytes.type,
      data: exactBytes,
    };
    capture.emit(queuedFrame);
    expect(recordingGateway.requests).toHaveLength(1);
    expect(recordingGateway.requests[0]!.assetId).toBe(recordingGateway.assetId);
    expect(recordingGateway.requests[0]!.frame.data).toBe(exactBytes);
    await flushPromises();
    expect(testId(root, "log")).toBeNull();

    // The Session now ends within six hours, so the next start is refused and logs out.
    backend.current = session(ACCOUNT_A, HOUR);
    await application.session.bootstrap();
    await flushPromises();
    expect(application.session.authorizeRecordingStart()).toBe(false);
    await flushPromises();

    expect(button(root, "Sign in with Google")).not.toBeNull();
    expect(root.querySelector("time")).toBeNull();
    expect(testId(root, "capture-modal")).not.toBeNull();
    expect(capture.disposed).toBe(true);
    expect(recordingGateway.requests).toHaveLength(1);
    const leave = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(leave);
    expect(leave.defaultPrevented).toBe(true);

    backend.current = session(ACCOUNT_A, 8 * HOUR);
    await application.session.bootstrap();
    await flushPromises();
    expect(recordingGateway.requests).toHaveLength(2);
    expect(recordingGateway.requests[1]!.frame).toBe(queuedFrame);
    expect(new Uint8Array(await queuedFrame.data.arrayBuffer())).toEqual(
      new Uint8Array([0, 17, 42, 128, 255]),
    );

    application.session.authenticationExpired();
    await flushPromises();
    expect(root.querySelector("time")).toBeNull();
    backend.current = session(ACCOUNT_B, 8 * HOUR);
    await application.session.bootstrap();
    await flushPromises();
    expect(recordingGateway.requests).toHaveLength(2);
    expect(root.textContent).toMatch(/different Account/u);
  });

  it("refreshes billing capability on Account and retries Checkout with safe support details", async () => {
    window.history.replaceState(null, "", "/account");
    let canUpgrade = true;
    let billingUnavailable = false;
    const createSession = vi.fn(async (action: "checkout" | "portal") => ({
      url: `https://billing.example.test/${action}`,
    }));
    createSession.mockRejectedValueOnce(
      new ApiError("POST", "/me/billing/checkout", 503, {
        referenceId: "billing-123",
        detail: "private Stripe information",
      }),
    );
    const openBillingUrl = vi.fn();
    const { application, root } = mountApplication({
      billingGateway: {
        current: async () => {
          if (billingUnavailable) throw new Error("Billing unavailable");
          return { canUpgrade, canManageSubscription: !canUpgrade };
        },
        createSession,
      },
      openBillingUrl,
    });
    await application.router.isReady();
    await flushPromises();

    button(root, "Get Pro")!.click();
    await flushPromises();
    expect(root.textContent).toContain("Couldn’t open Checkout. Try again.");
    expect(root.querySelector<HTMLInputElement>("input[readonly]")?.value).toContain("billing-123");
    expect(root.textContent).not.toContain("private Stripe information");
    button(root, "Get Pro")!.click();
    await flushPromises();
    expect(openBillingUrl).toHaveBeenLastCalledWith("https://billing.example.test/checkout");

    billingUnavailable = true;
    button(root, "Refresh plan and limits")!.click();
    await flushPromises();
    expect(root.textContent).toContain("Couldn’t refresh plan and limits. Try again.");
    expect(button(root, "Get Pro")).not.toBeNull();

    billingUnavailable = false;
    canUpgrade = false;
    button(root, "Refresh plan and limits")!.click();
    await flushPromises();
    expect(button(root, "Get Pro")).toBeNull();
    button(root, "Manage")!.click();
    await flushPromises();
    expect(openBillingUrl).toHaveBeenLastCalledWith("https://billing.example.test/portal");
  });

  it("shows Get Pro in Capture from the storage warning and keeps errors there", async () => {
    window.history.replaceState(null, "", "/projects");
    const { application, root } = mountApplication({
      usageGateway: {
        current: async () => ({
          plan: "free",
          audioStorage: { usedBytes: 56, warningAtBytes: 56, limitBytes: 64, grantedBytes: 0 },
          audioAssetDuration: { warningAtMs: 480_000, limitMs: 600_000, grantedMs: 0 },
        }),
      },
      billingGateway: {
        current: async () => ({ canUpgrade: true, canManageSubscription: false }),
        createSession: async () => {
          throw new ApiError("POST", "/me/billing/checkout", 503);
        },
      },
    });
    await flushPromises();
    expect(button(root, "Get Pro")).not.toBeNull();

    testId(root, "new-recording")!.click();
    await flushPromises();
    button(root, "Start anyway")!.click();
    await flushPromises();
    const modal = testId(root, "capture-modal")!;
    button(modal, "Get Pro")!.click();
    await flushPromises();
    const offer = modal.querySelector(".pro-offer")!;
    expect(offer.querySelector('[role="status"]')?.textContent).toContain(
      "Couldn’t open Checkout. Try again.",
    );
    expect(offer.querySelector("input[readonly]")).not.toBeNull();
    expect(modal.querySelector('[data-testid="storage-status"]')?.closest(".pro-offer")).toBeNull();
    expect(application.router.currentRoute.value.path).toBe("/projects");
  });

  it("shows session guidance when reauthentication is required", async () => {
    window.history.replaceState(null, "", "/account");
    const { application, root } = mountApplication();
    await application.router.isReady();
    await flushPromises();

    expect(root.textContent).not.toContain("Session expires");
    application.session.authenticationExpired();
    await flushPromises();
    expect(root.textContent).toContain("Your session expired. Sign in again to continue.");
  });

  it("gates new Capture on storage and preserves the state after a failed recheck", async () => {
    const current = vi.fn(async (): Promise<UsageSnapshot> => ({
      plan: "free",
      audioStorage: { usedBytes: 85, grantedBytes: 0, warningAtBytes: 80, limitBytes: 100 },
      audioAssetDuration: { grantedMs: 0, warningAtMs: 1000, limitMs: 2000 },
    }));
    let canUpgrade = true;
    const { application, root, captures } = mountApplication({
      usageGateway: { current },
      billingGateway: {
        current: async () => ({ canUpgrade, canManageSubscription: !canUpgrade }),
        createSession: async () => {
          throw new Error("Unexpected billing session");
        },
      },
    });
    await flushPromises();
    await application.router.push("/account");
    await flushPromises();
    expect(root.textContent).toContain("Storage soft limit reached.");
    expect(
      [...root.querySelectorAll("button")].filter(
        (candidate) => candidate.textContent?.trim() === "Refresh plan and limits",
      ),
    ).toHaveLength(1);
    await application.router.push("/projects");
    await flushPromises();

    const start = () => testId(root, "new-recording") as HTMLButtonElement;
    expect(root.textContent).toContain("Storage soft limit reached.");
    start().click();
    await flushPromises();
    expect(captures).toHaveLength(0);
    button(root, "Cancel")!.click();
    await flushPromises();
    start().click();
    await flushPromises();
    expect(button(root, "Start anyway")).not.toBeNull();
    button(root, "Cancel")!.click();
    await flushPromises();

    expect(button(testId(root, "storage-status")!, "Get Pro")).not.toBeNull();
    expect(button(testId(root, "project-list-page")!, "Get Pro")).not.toBeNull();
    canUpgrade = false;
    const usage = await current();
    current.mockResolvedValueOnce({
      ...usage,
      audioStorage: { ...usage.audioStorage, usedBytes: 100 },
    });
    button(root, "Refresh plan and limits")!.click();
    await flushPromises();
    expect(root.textContent).toContain("Storage full.");
    expect(button(root, "Get Pro")).toBeNull();
    expect(start().disabled).toBe(true);

    current.mockRejectedValueOnce(new Error("Unavailable"));
    button(root, "Refresh plan and limits")!.click();
    await flushPromises();
    expect(root.textContent).toContain("Couldn’t refresh plan and limits. Try again.");
    expect(start().disabled).toBe(true);

    button(root, "Refresh plan and limits")!.click();
    await flushPromises();
    expect(start().disabled).toBe(false);
    start().click();
    await flushPromises();
    button(root, "Start anyway")!.click();
    await flushPromises();
    expect(captures).toHaveLength(1);
  });

  it("preserves a signed-out Account URL and opens it when its session becomes available", async () => {
    window.history.replaceState(null, "", "/account/?keep=1#notes");
    const authentication = sessionBackend();
    authentication.backend.current = "signedOut";
    const { application, root } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    expect(button(root, "Sign in with Google")).not.toBeNull();
    expect(testId(root, "account-page")).toBeNull();
    expect(application.router.currentRoute.value.fullPath).toBe("/account/?keep=1#notes");

    authentication.backend.current = session(ACCOUNT_A, 8 * HOUR);
    await application.session.bootstrap();
    await flushPromises();

    expect(testId(root, "account-page")).not.toBeNull();
    expect(application.router.currentRoute.value.fullPath).toBe("/account/?keep=1#notes");
    expect(application.projects.list.value.kind).toBe("idle");
    expect(application.projects.detail.value.kind).toBe("idle");
  });

  it("shows the landing before sign-in at both entry routes", async () => {
    const authentication = sessionBackend();
    authentication.backend.current = "signedOut";
    const { application, root } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    expect(application.router.currentRoute.value.fullPath).toBe("/");
    const main = root.querySelector("main")!;
    expect(main.querySelector("h1")?.textContent).toBe("Speak now, organize later.");
    expect(main.textContent).toContain("Sign in to keep your recordings private");
    expect(button(main, "Sign in with Google")).not.toBeNull();
    expect(root.textContent).not.toContain("Backend health");

    await application.router.push("/projects/Opaque/?keep=1&keep=2#notes");
    await flushPromises();
    expect(application.router.currentRoute.value.fullPath).toBe(
      "/projects/Opaque/?keep=1&keep=2#notes",
    );
    expect(root.querySelector("main h1")?.textContent).toBe("Speak now, organize later.");
    expect(testId(root, "projects-workspace")).toBeNull();
    expect(authentication.backend.currentAttempts).toBe(1);
  });

  it.each([
    ["google", "Google", false],
    ["google", "Google", true],
    ["apple", "Apple", false],
    ["apple", "Apple", true],
  ] as const)(
    "passes the shared signup choice to %s sign-in (%s, checked=%s)",
    async (provider, name, checked) => {
      const { backend, gateway } = sessionBackend();
      backend.current = "signedOut";
      const loginUrl = vi.spyOn(gateway, "loginUrl");
      const acceptTerms = vi.spyOn(gateway, "acceptTerms");
      const navigate = vi.fn();
      const { root } = mountApplication({
        sessionGateway: gateway,
        location: {
          current: () => ({ path: "/", search: "", href: "https://editor.test/" }),
          navigate,
          replace() {},
        },
      });
      await flushPromises();

      const checkbox = root.querySelector<HTMLInputElement>("input[type=checkbox]")!;
      expect(checkbox.checked).toBe(false);
      if (checked) checkbox.click();
      root.querySelector<HTMLButtonElement>(`button[aria-label="Sign in with ${name}"]`)!.click();
      expect(loginUrl).toHaveBeenCalledExactlyOnceWith(provider, "/", checked);
      expect(navigate).toHaveBeenCalledExactlyOnceWith(
        `https://api.example.test/auth/login/${provider}`,
      );
      expect(acceptTerms).not.toHaveBeenCalled();
    },
  );

  it("allows reads, routes recording to Account, and enables it after explicit acceptance", async () => {
    window.history.replaceState(null, "", "/projects/one");
    const { backend, gateway } = sessionBackend();
    backend.current = { ...session(ACCOUNT_A, 8 * HOUR), termsAcceptance: null };
    const accepted = { termsDate: "2026-12-05", acceptedAt: "2026-12-05T12:05:00Z" };
    const request = deferred<typeof accepted>();
    const acceptTerms = vi
      .spyOn(gateway, "acceptTerms")
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockReturnValueOnce(request.promise);
    const resolvePlaybackUrl = vi.fn(async () => "https://api.example.test/snapshot");
    const downloadUrl = "https://api.example.test/download";
    const { application, root, captures } = mountApplication({
      sessionGateway: gateway,
      projectsGateway: {
        renameSection: async () => {
          throw new Error("Unexpected section rename");
        },
        listProjects: async () => [],
        getProjectDetail: async (id) => ({
          id,
          title: "Existing",
          createdAt: "now",
          updatedAt: "now",
          serverTime: "now",
          document: {
            sections: [
              {
                id: "one",
                position: 0,
                audioAsset: {
                  ...asset("audio", "completed"),
                  frameCount: 1,
                  observedDurationMs: 1000,
                },
              },
            ],
          },
        }),
        resolvePlaybackUrl,
        probePlayback: async () => ({ status: 206, referenceId: null }),
        audioDownloadUrl: () => downloadUrl,
        getAudioAsset: async () => {
          throw new Error("Unexpected read");
        },
        confirmEnded: async () => {
          throw new Error("Unexpected confirmation");
        },
        renameProject: async () => {
          throw new Error("Unexpected Project rename");
        },
        deleteProject: async () => {
          throw new Error("Unexpected delete");
        },
      },
    });
    await flushPromises();

    expect(root.textContent).toContain("Read-only access.");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    button(root, "Play audio for Section 1")!.click();
    await flushPromises();
    expect(resolvePlaybackUrl).toHaveBeenCalledOnce();
    expect(play).toHaveBeenCalledOnce();
    play.mockRestore();
    expect(testId(root, "audio-download")?.getAttribute("href")).toBe(downloadUrl);
    await application.router.push("/projects");
    await flushPromises();
    testId(root, "new-recording")!.click();
    await flushPromises();

    button(root, "Go to Account")!.click();
    await flushPromises();

    expect(application.router.currentRoute.value.name).toBe("account");
    expect(captures).toHaveLength(0);
    expect(acceptTerms).not.toHaveBeenCalled();
    const termsProjectsLink = () =>
      root.querySelector<HTMLAnchorElement>(
        '[aria-labelledby="account-terms-title"] a[href="/projects"]',
      )!;
    expect(termsProjectsLink().textContent?.trim()).toBe("Go to Projects");
    termsProjectsLink().click();
    await flushPromises();
    expect(application.router.currentRoute.value.name).toBe("projects");
    expect(root.textContent).toContain("Read-only access.");
    await application.router.push({ name: "account" });
    await flushPromises();

    const checkbox = root.querySelector<HTMLInputElement>("input[type=checkbox]")!;
    checkbox.click();
    await flushPromises();
    button(root, "Accept Terms")!.click();
    await flushPromises();
    expect(root.querySelector("[role=alert]")?.textContent).toContain("Could not save");
    expect(checkbox.checked).toBe(false);

    checkbox.click();
    await flushPromises();
    button(root, "Accept Terms")!.click();
    await flushPromises();
    expect(root.textContent).toContain("Saving acceptance…");
    expect(button(root, "Accept Terms")?.disabled).toBe(true);
    request.resolve(accepted);
    await flushPromises();

    expect(application.router.currentRoute.value.name).toBe("account");
    expect(root.textContent).toContain("Terms accepted.");
    expect(root.querySelector(`time[datetime="${accepted.acceptedAt}"]`)).not.toBeNull();
    expect(button(root, "Accept Terms")).toBeNull();
    expect(captures).toHaveLength(0);
    termsProjectsLink().click();
    await flushPromises();
    expect(application.router.currentRoute.value.name).toBe("projects");
    await application.router.push({ name: "account" });
    await flushPromises();
    termsProjectsLink().click();
    await flushPromises();
    await openNewCapture(root);
    expect(captures).toHaveLength(1);
  });

  it("routes a stale Terms rejection on deletion to Account", async () => {
    window.history.replaceState(null, "", "/projects/one");
    const reject = vi.fn(async () => {
      throw new ApiError("DELETE", "/projects/one", 403, { code: "terms_acceptance_required" });
    });
    const { application, root } = mountApplication({}, reject);
    await flushPromises();
    button(root, "Delete Project")!.click();
    await flushPromises();
    button(root.querySelector<HTMLElement>("[role=dialog]")!, "Delete Project")!.click();
    await flushPromises();

    expect(reject).toHaveBeenCalledOnce();
    expect(application.router.currentRoute.value.name).toBe("account");
    expect(root.textContent).toContain("No acceptance recorded.");
  });

  it("routes a stale Terms rejection during recording startup to Account", async () => {
    window.history.replaceState(null, "", "/projects");
    const recordingGateway = new FakeRecordingGateway();
    const createProject = vi
      .spyOn(recordingGateway, "createProject")
      .mockRejectedValue(
        new ApiError("POST", "/projects", 403, { code: "terms_acceptance_required" }),
      );
    const { application, root, captures } = mountApplication({ recordingGateway });
    await flushPromises();

    testId(root, "new-recording")!.click();
    await flushPromises();

    expect(createProject).toHaveBeenCalledOnce();
    expect(captures[0]?.disposed).toBe(true);
    expect(testId(root, "capture-modal")).toBeNull();
    expect(application.router.currentRoute.value.name).toBe("account");
  });

  it.each([
    ["/", "signedOut"],
    ["/projects", "signedIn"],
  ] as const)("shows all three public legal links at %s", async (path, status) => {
    window.history.replaceState(null, "", path);
    const authentication = sessionBackend();
    if (status === "signedOut") authentication.backend.current = status;
    const { root } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    const links = root.querySelectorAll('footer nav[aria-label="Legal"] a');
    expect(Array.from(links, (link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Terms and conditions", "/legal/terms-and-conditions.html"],
      ["Privacy policy", "/legal/privacy-policy.html"],
      ["Impressum", "/legal/impressum.html"],
    ]);
  });

  it.each([
    ["/", "signedOut"],
    ["/projects", "signedIn"],
    ["/account", "signedIn"],
    ["/missing-page", "signedOut"],
  ] as const)("shows product status above the legal links at %s", async (path, sessionStatus) => {
    window.history.replaceState(null, "", path);
    const authentication = sessionBackend();
    if (sessionStatus === "signedOut") authentication.backend.current = sessionStatus;
    const { application, root } = mountApplication({ sessionGateway: authentication.gateway });
    await application.router.isReady();
    await flushPromises();

    const status = root.querySelector("footer .product-status")!;
    const legal = root.querySelector('footer nav[aria-label="Legal"]')!;
    expect(status.textContent).toContain("Running Drafts is a work in progress.");
    expect(status.textContent).toMatch(
      /Sharing recordings directly with AI agents is coming\s+soon/,
    );
    expect(status.textContent).toContain("download the recordings from Projects");
    expect(status.compareDocumentPosition(legal) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps the start-page illustration off Projects while checking the session", async () => {
    window.history.replaceState(null, "", "/projects");
    const authentication = sessionBackend();
    const pending = deferred<CurrentSession>();
    vi.spyOn(authentication.gateway, "current").mockReturnValue(pending.promise);
    const { root } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    expect(root.textContent).toContain("Checking your session…");
    expect(root.querySelector(".recording-workflow img")).toBeNull();

    pending.resolve(session(ACCOUNT_A, 8 * HOUR));
    await flushPromises();

    expect(testId(root, "project-list-page")).not.toBeNull();
    expect(root.querySelector(".recording-workflow img")).toBeNull();
  });

  it("reuses the current session when redirecting from the landing", async () => {
    window.history.replaceState(null, "", "/?keep=1&keep=2#notes");
    const authentication = sessionBackend();
    const { application } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    expect(application.router.currentRoute.value.fullPath).toBe("/projects?keep=1&keep=2#notes");
    expect(authentication.backend.currentAttempts).toBe(1);
  });

  it.each([
    ["/login?authError=cancelled", "signedOut", "Sign-in canceled."],
    ["/login?authError=provider_unavailable", "signedOut", "We couldn’t sign you in."],
    [
      "/projects/Opaque/?keep=1&keep=2&authError=authentication_failed",
      "signedOut",
      "We couldn’t sign you in.",
    ],
    ["/projects/Opaque/?keep=1&keep=2", "signedIn", "Existing"],
  ] as const)("restores the intended private URL after %s", async (returned, status, message) => {
    const intended = "/projects/Opaque/?keep=1&keep=2#notes";
    window.history.replaceState(null, "", returned);
    window.sessionStorage.setItem("running-drafts.sign-in-return", intended);
    const authentication = sessionBackend();
    if (status === "signedOut") authentication.backend.current = status;
    const { application, root } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    expect(application.router.currentRoute.value.fullPath).toBe(intended);
    expect(root.textContent).toContain(message);
    expect(window.sessionStorage.getItem("running-drafts.sign-in-return")).toBeNull();
  });

  it("turns ambiguous callback fields into a generic failure and removes every reserved value", async () => {
    window.history.replaceState(
      null,
      "",
      "/projects?keep=1&keep=2&authError=cancelled&authError=provider_unavailable&referenceId=attacker&referenceId=other",
    );
    const { root, backend } = mountApplication();
    backend.current = "signedOut";
    await flushPromises();
    // The session was read before the test switched the backend; read it again.
    await mounted[0]!.session.bootstrap({ error: "authentication_failed", referenceId: null });
    await flushPromises();

    expect(root.textContent).toMatch(/We couldn’t sign you in/u);
    expect(root.textContent).not.toMatch(/cancelled|attacker|Request ID:/u);
    expect(window.location.pathname + window.location.search).toBe("/projects?keep=1&keep=2");
  });

  it("shows one validated reference after a failed callback and removes its parameters", async () => {
    window.history.replaceState(
      null,
      "",
      "/projects?keep=1&authError=authentication_failed&referenceId=safe_REF-42",
    );
    const { sessionGateway } = { sessionGateway: sessionBackend() };
    sessionGateway.backend.current = "signedOut";
    const { application, root } = mountApplication({ sessionGateway: sessionGateway.gateway });
    await flushPromises();

    expect(root.textContent).toMatch(/Request ID: safe_REF-42/u);
    expect(window.location.pathname + window.location.search).toBe("/projects?keep=1");
    expect(application.router.currentRoute.value.fullPath).toBe("/projects?keep=1");
    expect(button(root, "Sign in with Google")).not.toBeNull();
  });

  it("renders unknown paths without bootstrapping private authentication", async () => {
    window.history.replaceState(null, "", "/record?keep=1#fragment");
    const authentication = sessionBackend();
    const { application, root } = mountApplication({ sessionGateway: authentication.gateway });
    await application.router.isReady();
    await flushPromises();

    expect(testId(root, "page-not-found")).not.toBeNull();
    expect(root.querySelector("header")?.textContent).toBe("Running Drafts");
    expect(root.querySelector('a[href="/projects?keep=1#fragment"]')).not.toBeNull();
    expect(testId(root, "projects-workspace")).toBeNull();
    expect(authentication.backend.currentAttempts).toBe(0);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe(
      "/record?keep=1#fragment",
    );
  });

  it.each([401, 404, 422, 503])("keeps the rename draft after HTTP %s", async (status) => {
    window.history.replaceState(null, "", "/projects/project-a");
    const renameProject = vi.fn(async () => {
      throw new ApiError("PATCH", "/projects/project-a", status, { detail: "Problem details" });
    });
    const { root } = mountApplication({}, undefined, renameProject);
    await flushPromises();
    button(root, "Rename")!.click();
    await flushPromises();
    const field = root.querySelector<HTMLTextAreaElement>("#project-title-input")!;
    expect(document.activeElement).toBe(field);
    field.value = "  Draft title  ";
    field.dispatchEvent(new Event("input"));
    button(root, "Save")!.click();
    await flushPromises();

    expect(renameProject).toHaveBeenCalledExactlyOnceWith(
      "project-a",
      "  Draft title  ",
      expect.any(AbortSignal),
    );
    expect(field.value).toBe("  Draft title  ");
    expect(field.readOnly).toBe(false);
    expect(window.location.pathname).toBe("/projects/project-a");
    const blocked = status === 401 || status === 404;
    expect(button(root, "Save")!.disabled).toBe(blocked);
    expect(button(root, "Copy")).toBeNull();
    const alert = root.querySelector("#project-title-error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.previousElementSibling).toBe(field);
    expect(alert?.nextElementSibling?.contains(button(root, "Save"))).toBe(true);
    if (status === 401) expect(root.querySelector("a[href*='/auth/login/']")).not.toBeNull();
    if (status === 404) expect(root.textContent).toContain("This Project is unavailable.");
    if (status === 422) expect(root.textContent).toContain("Problem details");
    if (status === 503) expect(root.textContent).toContain("Couldn’t confirm the new title.");
  });

  it("cancels a pending rename and ignores the result", async () => {
    window.history.replaceState(null, "", "/projects/project-a");
    const request = deferred<Awaited<ReturnType<ProjectsGateway["renameProject"]>>>();
    const renameProject = vi.fn<ProjectsGateway["renameProject"]>(() => request.promise);
    const { root } = mountApplication({}, undefined, renameProject);
    await flushPromises();
    button(root, "Rename")!.click();
    await flushPromises();
    button(root, "Save")!.click();
    await flushPromises();
    expect(root.querySelector<HTMLTextAreaElement>("#project-title-input")!.readOnly).toBe(true);
    expect(button(root, "Save")!.disabled).toBe(true);
    expect(testId(root, "project-rename-announcement")?.textContent?.trim()).toBe("Saving…");
    button(root, "Cancel")!.click();
    await flushPromises();
    expect(renameProject.mock.calls[0]?.[2].aborted).toBe(true);
    request.resolve({ id: "project-a", title: "Late title", createdAt: "now", updatedAt: "now" });
    await flushPromises();
    expect(document.title).toBe("Existing — Running Drafts");
    expect(document.activeElement).toBe(button(root, "Rename"));
    expect(testId(root, "project-rename-announcement")?.textContent?.trim()).toBe("");
  });

  it("loads only the requested Project on a direct opaque Project route", async () => {
    window.history.replaceState(null, "", "/projects/Opaque-ID/");
    const reads: string[] = [];
    const summary = {
      id: "Opaque-ID",
      title: "Canonical route title",
      createdAt: "now",
      updatedAt: "now",
    };
    const { root } = mountApplication({
      projectsGateway: {
        renameSection: async () => {
          throw new Error("Unexpected section rename");
        },
        renameProject: async () => {
          throw new Error("Unexpected Project rename");
        },
        async deleteProject() {
          throw new Error("Unexpected Project deletion");
        },
        async listProjects() {
          reads.push("list");
          return [{ ...summary, observedDurationMs: 0 }];
        },
        async getProjectDetail(projectId) {
          reads.push(`detail:${projectId}`);
          return { ...summary, serverTime: "now", document: { sections: [] } };
        },
        getAudioAsset: async () => {
          throw new Error("Unexpected Audio Asset read");
        },
        confirmEnded: async () => {
          throw new Error("Unexpected confirmation");
        },
        audioDownloadUrl: (id) => `/audio-assets/${id}/download`,
        resolvePlaybackUrl: async (id) => `/audio-assets/${id}/snapshot`,
        probePlayback: async () => ({ status: 206, referenceId: null }),
      },
    });
    await flushPromises();

    expect(reads).toEqual(["detail:Opaque-ID"]);
    expect(testId(root, "project-detail")?.getAttribute("data-project-id")).toBe("Opaque-ID");
    expect(testId(root, "new-recording")).toBeNull();
    const detail = testId(root, "project-detail")!;
    const backLinks = detail.querySelectorAll('a[href="/projects"]');
    expect(backLinks).toHaveLength(2);
    for (const link of backLinks) {
      expect(link.querySelector('[aria-hidden="true"]')?.textContent).toBe("«");
      expect(link.textContent?.trim()).toMatch(/Back to all projects$/);
    }
    expect(testId(root, "authentication")).toBeNull();
    expect(testId(root, "usage-summary")).toBeNull();
    expect(detail.firstElementChild).toBe(backLinks[0]);
    expect(detail.lastElementChild?.previousElementSibling).toBe(backLinks[1]);
    expect(detail.lastElementChild).toBe(button(detail, "Delete Project"));
    expect(
      detail
        .querySelector(".empty-sections")
        ?.nextElementSibling?.contains(button(detail, "Record more")),
    ).toBe(true);
    expect(button(detail, "Record more")?.getAttribute("aria-describedby")).toBe(
      "record-more-help",
    );
    expect(detail.querySelector("#record-more-help")?.textContent).toBe(
      "Adds audio to this Project.",
    );
    expect(window.location.pathname).toBe("/projects/Opaque-ID/");
    expect(globalThis.document.title).toBe("Canonical route title — Running Drafts");
    const menu = root.querySelector<HTMLButtonElement>('button[aria-label="Account menu"]')!;
    menu.click();
    await flushPromises();
    expect(menu.getAttribute("aria-expanded")).toBe("true");
    const accountLink = root.querySelector<HTMLAnchorElement>('nav a[href="/account"]')!;
    accountLink.click();
    await flushPromises();

    expect(window.location.pathname).toBe("/account");
    expect(menu.getAttribute("aria-expanded")).toBe("false");
    expect(globalThis.document.title).toBe("Account — Running Drafts");
    expect(document.activeElement).toBe(root.querySelector("#account-title"));
    expect(testId(root, "authentication")).not.toBeNull();
    expect(testId(root, "usage-summary")).not.toBeNull();
    expect(testId(root, "projects-workspace")).toBeNull();
    expect(reads).toEqual(["detail:Opaque-ID"]);
  });

  it("keeps a rejected Project URL and renders the privacy-preserving state", async () => {
    window.history.replaceState(null, "", "/projects/not-a-uuid");
    const { root } = mountApplication({
      projectsGateway: {
        renameSection: async () => {
          throw new Error("Unexpected section rename");
        },
        renameProject: async () => {
          throw new Error("Unexpected Project rename");
        },
        deleteProject: async () => {
          throw new Error("Unexpected Project deletion");
        },
        listProjects: async () => [],
        getProjectDetail: async () => {
          throw new ApiError("GET", "/projects/not-a-uuid", 404);
        },
        getAudioAsset: async () => {
          throw new Error("Unexpected Audio Asset read");
        },
        confirmEnded: async () => {
          throw new Error("Unexpected confirmation");
        },
        audioDownloadUrl: (id) => `/audio-assets/${id}/download`,
        resolvePlaybackUrl: async (id) => `/audio-assets/${id}/snapshot`,
        probePlayback: async () => ({ status: 206, referenceId: null }),
      },
    });
    await flushPromises();

    expect(testId(root, "project-not-found")).not.toBeNull();
    expect(root.querySelector("header")?.textContent).toBe("Running Drafts");
    expect(button(root, "Log out")).toBeNull();
    expect(testId(root, "new-recording")).toBeNull();
    expect(testId(root, "project-not-found")?.querySelector('a[href="/projects"]')).not.toBeNull();
    expect(window.location.pathname).toBe("/projects/not-a-uuid");
    expect(globalThis.document.title).toBe("Project not found — Running Drafts");
  });

  it("matches static paths case-sensitively", async () => {
    window.history.replaceState(null, "", "/Projects");
    const authentication = sessionBackend();
    const { root } = mountApplication({ sessionGateway: authentication.gateway });
    await flushPromises();

    expect(testId(root, "page-not-found")).not.toBeNull();
    expect(authentication.backend.currentAttempts).toBe(0);
  });

  it("renders Projects at the canonical root and opens Capture without changing history", async () => {
    const { root, captures, holdMicrophonePermission } = mountApplication();
    await flushPromises();

    expect(window.location.pathname).toBe("/projects");
    expect(testId(root, "projects-workspace")).not.toBeNull();
    const empty = testId(root, "projects-empty")!;
    expect(empty.querySelector("h2")?.textContent).toBe("No projects yet");
    expect(empty.textContent).toContain(
      "Your first recording creates a project. You can add related recordings to it later.",
    );
    expect(empty.nextElementSibling).toBe(testId(root, "new-recording"));
    expect(root.querySelectorAll("button.primary")).toHaveLength(1);

    const permit = holdMicrophonePermission();
    await openNewCapture(root);
    expect(window.location.pathname).toBe("/projects");
    testId(root, "close-capture")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).toBeNull();
    permit();
    await flushPromises();
    expect(captures[0]?.disposed).toBe(true);
    expect(testId(root, "capture-modal")).toBeNull();
    expect(window.location.pathname).toBe("/projects");
  });

  it("uses real Project links and focuses the routed heading on ordinary navigation", async () => {
    window.history.replaceState(null, "", "/projects?keep=1#notes");
    const summary = {
      id: "project-link",
      title: "Linked Project",
      createdAt: "now",
      updatedAt: "now",
    };
    const { root, holdMicrophonePermission } = mountApplication({
      projectsGateway: {
        renameSection: async () => {
          throw new Error("Unexpected section rename");
        },
        renameProject: async () => {
          throw new Error("Unexpected Project rename");
        },
        deleteProject: async () => {
          throw new Error("Unexpected Project deletion");
        },
        listProjects: async () => [{ ...summary, observedDurationMs: 0 }],
        getProjectDetail: async () => ({
          ...summary,
          serverTime: "now",
          document: { sections: [] },
        }),
        getAudioAsset: async () => {
          throw new Error("Unexpected Audio Asset read");
        },
        confirmEnded: async () => {
          throw new Error("Unexpected confirmation");
        },
        audioDownloadUrl: (id) => `/audio-assets/${id}/download`,
        resolvePlaybackUrl: async (id) => `/audio-assets/${id}/snapshot`,
        probePlayback: async () => ({ status: 206, referenceId: null }),
      },
    });
    await flushPromises();

    const list = testId(root, "project-list")!;
    expect(list.previousElementSibling).toBe(testId(root, "new-recording"));
    expect(list.nextElementSibling).toBe(testId(root, "new-recording-after-list"));
    const permit = holdMicrophonePermission();
    testId(root, "new-recording-after-list")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).not.toBeNull();
    testId(root, "close-capture")!.click();
    permit();
    await flushPromises();

    const link = list.querySelector<HTMLAnchorElement>("a")!;
    expect(link.getAttribute("href")).toBe("/projects/project-link?keep=1#notes");
    link.click();
    await flushPromises();

    expect(window.location.pathname).toBe("/projects/project-link");
    expect(window.location.search + window.location.hash).toBe("?keep=1#notes");
    expect(document.activeElement).toBe(root.querySelector("#project-detail-title"));
  });

  it("confirms deletion with keyboard focus and replaces the Project route after commit", async () => {
    window.history.replaceState(null, "", "/projects/project-a");
    const deletion = deferred<void>();
    const deleteProject = vi.fn(() => deletion.promise);
    const { root, application } = mountApplication({}, deleteProject);
    await flushPromises();

    const trigger = button(root, "Delete Project")!;
    trigger.click();
    await flushPromises();
    const dialog = root.querySelector<HTMLElement>('[aria-labelledby="delete-project-title"]')!;
    const cancel = button(dialog, "Cancel")!;
    expect(document.activeElement).toBe(cancel);
    cancel.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await flushPromises();
    expect(document.activeElement).toBe(trigger);
    expect(deleteProject).not.toHaveBeenCalled();

    trigger.click();
    await flushPromises();
    const reopened = root.querySelector<HTMLElement>('[aria-labelledby="delete-project-title"]')!;
    const submit = button(reopened, "Delete Project")!;
    const replace = vi.spyOn(application.router, "replace");
    submit.click();
    submit.click();
    await flushPromises();
    expect(deleteProject).toHaveBeenCalledExactlyOnceWith("project-a");
    expect(submit.disabled).toBe(true);
    expect(button(reopened, "Cancel")?.disabled).toBe(true);
    reopened.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(window.location.pathname).toBe("/projects/project-a");
    await flushPromises();
    expect(reopened.isConnected).toBe(true);

    deletion.resolve();
    await flushPromises();
    expect(replace).toHaveBeenCalledWith({ name: "projects", query: {}, hash: "" });
    expect(window.location.pathname).toBe("/projects");
    expect(document.activeElement).toBe(root.querySelector("#projects-title"));
    expect(reopened.isConnected).toBe(false);
  });

  it.each([
    [
      new ApiError("DELETE", "/projects/project-a", 404, { detail: "Project is unavailable." }),
      "Something went wrong. Project is unavailable.",
      false,
    ],
    [
      new ApiError("DELETE", "/projects/project-a", 503, { detail: "Database unavailable." }),
      "Something went wrong. Database unavailable.",
      false,
    ],
    [new ApiError("DELETE", "/projects/project-a", 401), "Your session has expired. Sign in", true],
    [
      new TypeError("Failed to fetch"),
      "Couldn’t confirm deletion. Reload the page to check whether the Project is still available.",
      false,
    ],
  ])("keeps a failed deletion in the dialog (%s)", async (error, message, signIn) => {
    window.history.replaceState(null, "", "/projects/project-a");
    const { root } = mountApplication({}, async () => {
      throw error;
    });
    await flushPromises();

    button(root, "Delete Project")!.click();
    await flushPromises();
    const dialog = root.querySelector<HTMLElement>('[aria-labelledby="delete-project-title"]')!;
    button(dialog, "Delete Project")!.click();
    await flushPromises();

    const alert = dialog.querySelector('[role="alert"]');
    expect(
      [...(alert?.children ?? [])]
        .map((node) => node.textContent?.trim().replace(/\s+/gu, " "))
        .join(" "),
    ).toBe(message);
    expect(Boolean(alert?.querySelector("a[href]"))).toBe(signIn);
    expect(window.location.pathname).toBe("/projects/project-a");
    expect(testId(root, "project-detail")).not.toBeNull();
  });

  it("makes Delete Project unreachable while Capture is open", async () => {
    window.history.replaceState(null, "", "/projects/project-a");
    const { root, holdMicrophonePermission } = mountApplication();
    await flushPromises();

    const trigger = button(root, "Delete Project")!;
    const permit = holdMicrophonePermission();
    testId(root, "record-more")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).not.toBeNull();
    expect(trigger.closest("main")?.inert).toBe(true);

    testId(root, "close-capture")!.click();
    permit();
    await flushPromises();
    expect(testId(root, "capture-modal")).toBeNull();
    expect(trigger.closest("main")?.inert).toBeFalsy();
  });

  it("makes routed content inert while Capture is open and restores its trigger", async () => {
    const { root, holdMicrophonePermission } = mountApplication();
    await flushPromises();
    const permit = holdMicrophonePermission();
    const trigger = testId(root, "new-recording")!;
    trigger.focus();
    trigger.click();
    await flushPromises();

    let background: HTMLElement | null = trigger;
    let isInert = false;
    while (background) {
      isInert ||= background.inert;
      background = background.parentElement;
    }
    expect(isInert).toBe(true);
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(document.activeElement).toBe(dialog);
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(testId(root, "capture-modal")).not.toBeNull();
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    expect(document.activeElement).toBe(testId(root, "close-capture"));
    testId(root, "close-capture")!.click();
    permit();
    await flushPromises();
    expect(document.activeElement).toBe(trigger);
  });

  it("uses unique landmarks on Projects, Account, and during Capture", async () => {
    const { application, root } = mountApplication();
    await flushPromises();

    const auditLandmarks = async () => {
      const result = await axe(root, { runOnly: ["landmark-unique"] });
      expect(result.violations).toEqual([]);
    };
    await auditLandmarks();
    await application.router.push("/account");
    await flushPromises();
    await auditLandmarks();
    await application.router.push("/projects");
    await flushPromises();
    await openNewCapture(root);
    await auditLandmarks();
  });

  it("shows alarms only in Capture and silences them from either box", async () => {
    const { application, root } = mountApplication();
    await flushPromises();
    await openNewCapture(root);

    application.allowanceFeedback.play("storage");
    application.alerts.raise({ kind: "unrequested-capture-stop", sectionId: "attention" });
    await flushPromises();

    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(root.querySelectorAll('[data-testid="capture-error"]')).toHaveLength(1);
    expect(button(dialog, "Stop warning sound")).not.toBeNull();
    expect(button(dialog, "Stop alert sound")).not.toBeNull();

    button(dialog, "Stop warning sound")!.click();
    expect(application.alerts.soundMuted.value).toBe(true);
    expect(application.allowanceFeedback.active.value).toBe(false);
    await flushPromises();
    expect(application.allowanceFeedback.active.value).toBe(false);
    expect(application.alerts.alerts.value).toHaveLength(1);
  });

  it("shows separate visibility warnings and clears them when Capture closes", async () => {
    const stopAlarm = vi.fn();
    let setVisibilityAvailable: (available: boolean) => void = () => {};
    const { application, root, captures } = mountApplication({
      cues: {
        prepare() {},
        setVolume() {},
        play() {},
        loopProblem: () => stopAlarm,
        loopVisibilityWarning(onAvailabilityChange) {
          setVisibilityAvailable = onAvailabilityChange;
          return () => {};
        },
        dispose() {},
      },
    });
    await flushPromises();
    await openNewCapture(root);
    const capture = captures[0]!;
    capture.setHidden(true);
    capture.setHidden(false);
    capture.setHidden(true);
    capture.setHidden(false);
    await flushPromises();

    const selector = '[data-testid="capture-visibility-warning"]';
    const dialog = root.querySelector('[role="dialog"]')!;
    const warnings = dialog.querySelectorAll<HTMLElement>(selector);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]?.textContent).toContain("Some speech may be missing from");
    setVisibilityAvailable(false);
    await flushPromises();
    expect(dialog.textContent).toContain("Alarm sound is unavailable.");
    setVisibilityAvailable(true);
    await flushPromises();
    expect(dialog.textContent).not.toContain("Alarm sound is unavailable.");
    button(warnings[0]!, "Acknowledge")!.click();
    await flushPromises();
    expect(dialog.querySelectorAll(selector)).toHaveLength(1);

    application.alerts.raise({ kind: "unrequested-capture-stop", sectionId: "another-section" });
    await flushPromises();
    expect(stopAlarm).not.toHaveBeenCalled();
    testId(root, "start")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).toBeNull();
    expect(root.querySelector(selector)).toBeNull();
    expect(application.alerts.alerts.value).toEqual([]);
    expect(stopAlarm).toHaveBeenCalledOnce();
  });

  it("keeps routed context inert behind focused Capture and closes after finalization", async () => {
    const { application, root, captures } = mountApplication();
    await flushPromises();
    await openNewCapture(root);

    expect(root.querySelector("main")?.inert).toBe(true);
    expect(testId(root, "capture-modal")).not.toBeNull();
    expect(root.textContent).not.toMatch(
      /Development tools|Browser seed|Backend health|Database readiness/,
    );
    const blocked = application.router.push({
      name: "project-detail",
      params: { projectId: "another" },
    });
    await flushPromises();
    expect(window.location.pathname).toBe("/projects");
    await blocked;
    testId(root, "start")!.click();
    await flushPromises();
    expect(captures).toHaveLength(1);
    expect(captures[0]!.disposed).toBe(true);
    expect(testId(root, "capture-modal")).toBeNull();
    expect(window.location.pathname).toBe("/projects/project-a");
  });

  it("returns focus to Record more while refreshing the same Project", async () => {
    window.history.replaceState(null, "", "/projects/same-project");
    const { application, root } = mountApplication();
    const refresh = vi.spyOn(application.usage, "refresh");
    await flushPromises();
    const record = testId(root, "record-more")!;
    record.focus();
    record.click();
    await flushPromises();
    refresh.mockClear();
    testId(root, "start")!.click();
    await flushPromises();

    expect(refresh).toHaveBeenCalledOnce();
    expect(testId(root, "capture-modal")).toBeNull();
    expect(document.activeElement).toBe(record);
    expect(testId(root, "record-more")).toBe(record);
    expect(testId(root, "capture-announcement")?.textContent).toBe("Recording complete.");
  });

  it("drops private Project data when the user signs out", async () => {
    const { application, root } = mountApplication();
    await flushPromises();

    await application.session.logout();
    await flushPromises();
    expect(testId(root, "projects-workspace")).toBeNull();
    expect(application.projects.list.value).toEqual({ kind: "idle" });
    expect(application.projects.detail.value).toEqual({ kind: "idle" });
  });

  it("confirms destructive logout and clears pending work before the server responds", async () => {
    let allow = false;
    let confirmations = 0;
    const pendingLogout = deferred<void>();
    const { application, root, captures, recordingGateway, backend } = mountApplication({
      confirmDiscardPending: () => {
        confirmations++;
        return allow;
      },
    });
    backend.logouts.push(pendingLogout.promise);
    await flushPromises();
    await openNewCapture(root);
    captures[0]!.emit({
      seq: 0,
      startMs: 0,
      endMs: 1_000,
      mediaType: "audio/webm;codecs=opus",
      data: new Blob(["pending"]),
    });
    expect(recordingGateway.requests).toHaveLength(1);

    await application.session.logout();
    expect(confirmations).toBe(1);
    expect(application.session.state.value.status).toBe("signedIn");
    expect(application.recording.hasRetainedWork.value).toBe(true);

    allow = true;
    const logout = application.session.logout();
    expect(confirmations).toBe(2);
    expect(application.recording.hasRecorder.value).toBe(false);
    expect(application.usage.snapshot.value).toBeNull();
    expect(application.alerts.alerts.value).toEqual([]);
    pendingLogout.resolve();
    await logout;
    expect(application.session.state.value.status).toBe("signedOut");
  });

  it("reuses authentication loss for Account suspension and retains pending audio", async () => {
    const { application, root, captures, recordingGateway } = mountApplication();
    await flushPromises();
    await openNewCapture(root);
    captures[0]!.emit({
      seq: 0,
      startMs: 0,
      endMs: 1_000,
      mediaType: "audio/webm;codecs=opus",
      data: new Blob(["pending"]),
    });
    recordingGateway.requests[0]!.result.reject(
      new ApiError("PUT", "/frames/0", 403, {
        title: "Account unavailable",
        code: "account_suspended",
        referenceId: "support-ref",
      }),
    );
    await flushPromises();

    expect(application.session.state.value.status).toBe("signedOut");
    expect(root.textContent).toContain("Contact support for help.");
    expect(application.recording.hasRetainedWork.value).toBe(true);
    expect(application.recording.snapshot.value.sections[0]!.canUploadPending).toBe(false);
    expect(application.usage.snapshot.value).toBeNull();
    expect(application.projects.list.value).toEqual({ kind: "idle" });
    expect(application.projects.detail.value).toEqual({ kind: "idle" });
  });
});

it("stops a Capture alarm on Close and starts the next Capture without old alerts", async () => {
  let starts = 0;
  let stops = 0;
  const { root, application, captures } = mountApplication({
    cues: {
      prepare() {},
      setVolume() {},
      play() {},
      dispose() {},
      loopProblem() {
        starts++;
        return () => {
          stops++;
        };
      },
    },
  });
  await flushPromises();
  await openNewCapture(root);
  testId(root, "cue-volume")!.focus();
  const focused = document.activeElement;
  captures[0]!.options.onError(new Error("Microphone ended"));
  await flushPromises();
  expect(testId(root, "capture-error")).not.toBeNull();
  expect(document.activeElement).toBe(focused);
  expect(starts).toBe(1);
  expect(testId(root, "capture-error")).not.toBeNull();
  testId(root, "close-capture")!.click();
  await flushPromises();
  expect(application.alerts.alerts.value).toEqual([]);
  expect(stops).toBe(1);
  await application.router.push({ name: "projects" });
  await flushPromises();
  expect(testId(root, "capture-error")).toBeNull();
  await openNewCapture(root);
  expect(application.recording.snapshot.value.capturing).toBe(true);
  expect(starts).toBe(1);
  expect(stops).toBe(1);
  await application.session.logout();
  await flushPromises();
  expect(testId(root, "capture-error")).toBeNull();
  expect(stops).toBe(1);
});

it("cannot start another recording or dismiss the modal while finalizing", async () => {
  const { root, application, captures } = mountApplication();
  await flushPromises();
  await openNewCapture(root);
  const finish = deferred<void>();
  captures[0]!.stop = () => finish.promise;
  testId(root, "start")!.click();
  await flushPromises();
  expect(application.recording.snapshot.value.sections[0]!.finalizingCapture).toBe(true);
  expect(testId(root, "start")).toBeNull();
  expect(testId(root, "close-capture")).toBeNull();
  expect(testId(root, "capture-message")?.textContent).toContain("Uploading final audio");
  finish.resolve();
  await flushPromises();
  expect(testId(root, "capture-modal")).toBeNull();
});

it("offers an explicit exit after Stop when the recorder never supplies a requested Blob", async () => {
  const { root, captures, recordingGateway } = mountApplication();
  await flushPromises();
  await openNewCapture(root);
  captures[0]!.emit({
    seq: 0,
    startMs: 0,
    endMs: 5_000,
    mediaType: "audio/webm;codecs=opus",
    data: new Blob(["secured"]),
  });
  recordingGateway.requests[0]!.result.resolve({
    sequence: 0,
    acknowledged: true,
    sha256: "a".repeat(64),
    nextExpectedSequence: 1,
  });
  await flushPromises();
  captures[0]!.beforeEmit();
  const complete = vi.spyOn(recordingGateway, "complete");
  const interrupt = vi.spyOn(recordingGateway, "interrupt");
  testId(root, "start")!.click();
  await flushPromises();

  expect(testId(root, "capture-error")?.textContent).toContain(
    "The end of the recording couldn’t be saved.",
  );
  expect(testId(root, "secured-through")?.textContent).toContain("00:05");
  expect(button(root, "Retry saving")).toBeNull();
  expect(button(root, "Close")).toBeNull();
  expect(complete).not.toHaveBeenCalled();

  const confirm = vi
    .spyOn(globalThis, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  try {
    button(root, "Accept incomplete recording")!.click();
    await flushPromises();
    expect(button(root, "Close")).toBeNull();
    expect(interrupt).not.toHaveBeenCalled();

    button(root, "Accept incomplete recording")!.click();
    await flushPromises();
    expect(confirm).toHaveBeenLastCalledWith(
      expect.stringContaining("Audio already saved remains available."),
    );
    expect(interrupt).toHaveBeenCalledTimes(1);
    expect(button(root, "Close")).not.toBeNull();
    button(root, "Close")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).toBeNull();
  } finally {
    confirm.mockRestore();
  }
});

it("keeps a failed seal open until a manual retry succeeds and Close is pressed", async () => {
  const { root, recordingGateway } = mountApplication();
  await flushPromises();
  await openNewCapture(root);
  const complete = recordingGateway.complete.bind(recordingGateway);
  recordingGateway.complete = async () => {
    throw new Error("Storage unavailable");
  };
  testId(root, "start")!.click();
  await flushPromises();

  expect(testId(root, "close-capture")).toBeNull();
  expect(button(root, "Retry finalization")).not.toBeNull();
  recordingGateway.complete = complete;
  button(root, "Retry finalization")!.click();
  await flushPromises();

  expect(testId(root, "capture-modal")).not.toBeNull();
  expect(testId(root, "capture-message")?.textContent).toBe("Recording complete");
  testId(root, "close-capture")!.click();
  await flushPromises();
  expect(testId(root, "capture-modal")).toBeNull();
});

it("blocks startup Retry when the latest usage response is full", async () => {
  let usedBytes = 0;
  const { root, application, recordingGateway } = mountApplication({
    usageGateway: {
      async current(): Promise<UsageSnapshot> {
        return {
          plan: "free",
          audioStorage: { usedBytes, grantedBytes: 0, warningAtBytes: 80, limitBytes: 100 },
          audioAssetDuration: { grantedMs: 0, warningAtMs: 1000, limitMs: 2000 },
        };
      },
    },
  });
  await flushPromises();
  const createProject = vi
    .spyOn(recordingGateway, "createProject")
    .mockRejectedValueOnce(new Error("Project creation failed"));
  usedBytes = 100;
  await openNewCapture(root);

  const error = testId(root, "capture-error")!;
  expect(error.textContent).toContain("Free up storage before trying again.");
  expect(button(error, "Retry")?.disabled).toBe(true);
  application.recording.start();
  await flushPromises();
  expect(createProject).toHaveBeenCalledOnce();

  usedBytes = 0;
  await application.usage.refresh();
  await flushPromises();
  expect(button(error, "Retry")?.disabled).toBe(false);
  button(error, "Retry")!.click();
  await flushPromises();
  expect(createProject).toHaveBeenCalledTimes(2);
  expect(application.recording.snapshot.value.capturing).toBe(true);
});

it("can silence an overdue-upload alarm after a saving retry fails", async () => {
  const stopAlarm = vi.fn();
  let setAvailable: (available: boolean) => void = () => {};
  const { root, application, captures, recordingGateway } = mountApplication({
    cues: {
      prepare() {},
      setVolume() {},
      play() {},
      loopProblem(onAvailabilityChange) {
        setAvailable = onAvailabilityChange;
        return stopAlarm;
      },
      dispose() {},
    },
  });
  await flushPromises();
  await openNewCapture(root);
  captures[0]!.emit({
    seq: 0,
    startMs: 0,
    endMs: 1_000,
    mediaType: "audio/webm;codecs=opus",
    data: new Blob(["pending"]),
  });
  const storageProblem = new ApiError("PUT", "/frames/0", 429, {
    code: "audio_storage_limit_exceeded",
  });
  recordingGateway.requests[0]!.result.reject(storageProblem);
  await flushPromises();
  button(root, "Retry saving")!.click();
  await flushPromises();

  const sectionId = application.recording.snapshot.value.sections[0]!.sectionId;
  application.alerts.raise({
    kind: "transport-frame-overdue",
    sectionId,
    frameId: 0,
    elapsedSeconds: 2,
  });
  recordingGateway.requests[1]!.result.reject(storageProblem);
  await flushPromises();

  const error = testId(root, "capture-error")!;
  expect(application.alerts.alerts.value.map((alert) => alert.kind)).toEqual([
    "transport-frame-overdue",
  ]);
  expect(testId(root, "capture-delay")).toBeNull();
  setAvailable(false);
  await flushPromises();
  expect(error.textContent).toContain("Alarm sound is unavailable.");
  expect(button(error, "Stop alert sound")).toBeNull();
  setAvailable(true);
  await flushPromises();
  expect(error.textContent).not.toContain("Alarm sound is unavailable.");
  stopAlarm.mockClear();
  button(error, "Stop alert sound")!.click();
  await flushPromises();
  expect(stopAlarm).toHaveBeenCalledOnce();
  expect(testId(root, "capture-error")).not.toBeNull();
  expect(button(error, "Retry saving")).not.toBeNull();
  expect(button(error, "Stop alert sound")).toBeNull();
});

it("requires confirmed discard and then explicit Close after a hard stop while paused", async () => {
  const { root, captures, recordingGateway } = mountApplication();
  await flushPromises();
  await openNewCapture(root);
  captures[0]!.emit({
    seq: 0,
    startMs: 0,
    endMs: 1_000,
    mediaType: "audio/webm;codecs=opus",
    data: new Blob(["pending"]),
  });
  button(root, "Pause")!.click();
  await flushPromises();
  expect(button(root, "Resume recording")).not.toBeNull();
  expect(testId(root, "discard-pending-audio")).toBeNull();

  recordingGateway.requests[0]!.result.reject(
    new ApiError("PUT", "/frames/0", 413, {
      code: "frame_too_large",
    }),
  );
  await flushPromises();
  expect(button(root, "Resume recording")).toBeNull();
  expect(testId(root, "microphone-off")).not.toBeNull();
  expect(testId(root, "close-capture")).toBeNull();
  expect(testId(root, "discard-pending-audio")).not.toBeNull();

  const confirm = vi
    .spyOn(globalThis, "confirm")
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  try {
    testId(root, "discard-pending-audio")!.click();
    await flushPromises();
    expect(testId(root, "close-capture")).toBeNull();
    testId(root, "discard-pending-audio")!.click();
    await flushPromises();
    expect(root.textContent).toContain("Unsaved audio was discarded.");
    expect(testId(root, "capture-modal")).not.toBeNull();
    testId(root, "close-capture")!.click();
    await flushPromises();
    expect(testId(root, "capture-modal")).toBeNull();
  } finally {
    confirm.mockRestore();
  }
});

it("plays completion when a signed-out Account's last retained Section seals", async () => {
  const played: string[] = [];
  const { application, root, captures, recordingGateway, backend } = mountApplication({
    cues: {
      prepare() {},
      setVolume() {},
      play: (cue) => {
        played.push(cue);
      },
      loopProblem: () => () => {},
      dispose() {},
    },
  });
  await flushPromises();
  await openNewCapture(root);
  captures[0]!.emit({
    seq: 0,
    startMs: 0,
    endMs: 10_000,
    mediaType: "audio/webm;codecs=opus",
    data: new Blob(["retained"]),
  });
  testId(root, "start")!.click();
  await flushPromises();
  application.session.authenticationExpired();
  await flushPromises();
  // Complete the retained work after restoring its Account, then sign out while
  // sealing is in flight. Completion must precede synchronous ownership cleanup.
  backend.current = session(ACCOUNT_A, 8 * HOUR);
  await application.session.bootstrap();
  await flushPromises();
  const sealing = deferred<AudioAssetSummary>();
  recordingGateway.complete = () => sealing.promise;
  const request = recordingGateway.requests.at(-1)!;
  request.result.resolve({
    sequence: 0,
    acknowledged: true,
    sha256: "a".repeat(64),
    nextExpectedSequence: 1,
  });
  await flushPromises();
  application.session.authenticationExpired();
  await flushPromises();
  sealing.resolve(asset(recordingGateway.assetId, "completed"));
  await flushPromises();
  expect(played).toEqual(["capture-started", "capture-completed"]);
  expect(application.recording.hasRecorder.value).toBe(false);
});
