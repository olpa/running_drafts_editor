import {
  billingKey,
  createBilling,
  createBillingGateway,
  type BillingGateway,
} from "../billing/billing.ts";
import {
  captureAlertsKey,
  createCaptureAlerts,
  type CaptureAlerts,
} from "../alerts/capture-alerts.ts";
import {
  allowanceFeedbackKey,
  createAllowanceFeedback,
  type AllowanceFeedback,
} from "../alerts/allowance-feedback.ts";
import {
  createMicrophoneAccess,
  microphoneAccessKey,
  type MicrophoneAccess,
} from "../recording/microphone-access.ts";
import { createApp, watch, type App } from "vue";
import type { Router } from "vue-router";
import { createProjectsGateway, type ProjectsGateway } from "../projects/gateway.ts";
import { createProjects, projectsKey, type Projects } from "../projects/projects.ts";
import { openMicrophoneCapture } from "../recording/capture.ts";
import { CuePlayer, type Cues } from "../recording/cues.ts";
import { createRecordingGateway, type RecordingGateway } from "../recording/gateway.ts";
import type { RecordingEnvironment } from "../recording/project.ts";
import {
  createApplicationCapture,
  applicationCaptureKey,
  type ApplicationCapture,
} from "../recording/application-capture.ts";
import { createSessionGateway, type SessionGateway } from "../session/gateway.ts";
import {
  browserLocation,
  createSession,
  sessionKey,
  type Session,
  type SessionLocation,
} from "../session/session.ts";
import { configKey, loadConfig, type SeedConfig } from "../shared/config.ts";
import { createApiRequester } from "../shared/http.ts";
import { createUsageGateway, type UsageGateway } from "../usage/gateway.ts";
import { createUsage, usageKey, type Usage } from "../usage/usage.ts";
import AppShell from "./AppShell.vue";
import { coordinateRoutes } from "../routing/coordinator.ts";
import { createEditorRouter } from "../routing/router.ts";

/** Replaceable external adapters; every one defaults to its production implementation. */
export interface ApplicationAdapters {
  config?: SeedConfig;
  location?: SessionLocation;
  sessionGateway?: SessionGateway;
  recordingGateway?: RecordingGateway;
  projectsGateway?: ProjectsGateway;
  environment?: Partial<Omit<RecordingEnvironment, "gateway">>;
  cues?: Cues;
  microphoneAccess?: MicrophoneAccess;
  usageGateway?: UsageGateway;
  billingGateway?: BillingGateway;
  openBillingUrl?: (url: string) => void;
  confirmDiscardPending?: () => boolean;
  router?: Router;
}

export interface Application {
  readonly app: App;
  readonly session: Session;
  readonly recording: ApplicationCapture;
  readonly projects: Projects;
  readonly alerts: CaptureAlerts;
  readonly microphoneAccess: MicrophoneAccess;
  readonly usage: Usage;
  readonly allowanceFeedback: AllowanceFeedback;
  readonly router: Router;
}

/** The composition root: wires adapters into modules and provides them to components. */
export function createApplication(adapters: ApplicationAdapters = {}): Application {
  const config = adapters.config ?? loadConfig();
  const session = createSession(
    adapters.sessionGateway ?? createSessionGateway(),
    adapters.location ?? browserLocation(),
    {
      confirmExplicitLogout: () =>
        !recording?.hasRetainedWork.value ||
        (
          adapters.confirmDiscardPending ??
          (() =>
            window.confirm(
              "Logging out will permanently discard pending audio on this page. Log out?",
            ))
        )(),
      onExplicitLogout: () => {
        recording?.discardAll();
        alerts?.acknowledgeAll();
        allowanceFeedback?.silence();
        usage?.setAccount(null);
        projects?.clear();
      },
    },
  );
  const api = createApiRequester({
    onAuthenticationExpired: () => session.authenticationExpired(),
  });
  function reportTermsRejection<Args extends unknown[], Result>(
    write: (...args: Args) => Promise<Result>,
  ): (...args: Args) => Promise<Result> {
    return async (...args) => {
      const report = session.termsRejectionHandler();
      try {
        return await write(...args);
      } catch (error) {
        report(error);
        throw error;
      }
    };
  }

  const recordingGateway = adapters.recordingGateway ?? createRecordingGateway(api);
  const projectsGateway =
    adapters.projectsGateway ?? createProjectsGateway(api, undefined, createApiRequester());
  const cues = adapters.cues ?? new CuePlayer();
  const usage = createUsage(adapters.usageGateway ?? createUsageGateway(api));
  const billing = createBilling(
    adapters.billingGateway ?? createBillingGateway(api),
    adapters.openBillingUrl ?? ((url) => window.location.assign(url)),
  );
  const allowanceFeedback = createAllowanceFeedback(cues, adapters.environment?.scheduler);
  const alerts = createCaptureAlerts(cues);
  const microphoneAccess = adapters.microphoneAccess ?? createMicrophoneAccess();
  const recording = createApplicationCapture({
    config,
    environment: {
      gateway: {
        createProject: reportTermsRejection((key, title) =>
          recordingGateway.createProject(key, title),
        ),
        createSection: reportTermsRejection((id, key) => recordingGateway.createSection(id, key)),
        getProject: (id) => recordingGateway.getProject(id),
        putFrame: (id, frame, signal) => recordingGateway.putFrame(id, frame, signal),
        complete: (id, count) => recordingGateway.complete(id, count),
        interrupt: (id) => recordingGateway.interrupt(id),
      },
      openCapture: openMicrophoneCapture,
      now: () => performance.now(),
      microphoneAccess,
      ...adapters.environment,
    },
    cues,
    alerts,
    authorizeStart: () => session.authorizeWrite() && session.authorizeRecordingStart(),
    usage,
    allowanceFeedback,
    onAccountSuspended: () =>
      session.requireLogin("Your Account is unavailable. Contact support for help."),
  });
  const projects = createProjects(
    {
      listProjects: () => projectsGateway.listProjects(),
      getProjectDetail: (id) => projectsGateway.getProjectDetail(id),
      getAudioAsset: (id) => projectsGateway.getAudioAsset(id),
      deleteProject: (id) => projectsGateway.deleteProject(id),
      renameSection: (projectId, sectionId, title, signal) =>
        projectsGateway.renameSection(projectId, sectionId, title, signal),
      renameProject: (id, title, signal) => projectsGateway.renameProject(id, title, signal),
      confirmEnded: reportTermsRejection((id, count) => projectsGateway.confirmEnded(id, count)),
      audioDownloadUrl: (id) => projectsGateway.audioDownloadUrl(id),
      resolvePlaybackUrl: (id, signal) => projectsGateway.resolvePlaybackUrl(id, signal),
      probePlayback: (url, signal) => projectsGateway.probePlayback(url, signal),
    },
    undefined,
    {
      authorizeWrite: () => session.authorizeWrite(),
      refreshUsage: () => usage.refresh({ supersedePending: true }),
      signInUrl: () => {
        const state = session.state.value;
        return state.status === "signedIn"
          ? session.loginUrl(state.session.provider.key)
          : undefined;
      },
      signInAgain: () => {
        const state = session.state.value;
        if (state.status === "signedIn") session.login(state.session.provider.key);
      },
      logPlayback: (entry) => console.info("audio-playback", entry),
    },
  );
  const router = adapters.router ?? createEditorRouter();

  // Private state follows the Account: recording is retained, everything else is dropped.
  watch(
    () => {
      const state = session.state.value;
      return state.status === "signedIn" ? state.session.account.id : state.status;
    },
    () => {
      const state = session.state.value;
      if (state.status === "loading") return;
      if (state.status === "signedIn") {
        api.markAuthenticationUsable();
        usage.setAccount(state.session.account.id);
        billing.setAccount(state.session.account.id);
        recording.setSessionAccount(state.session.account.id);
        return;
      }
      recording.setSessionAccount(null);
      usage.setAccount(null);
      billing.setAccount(null);
      projects.clear();
      recording.clearLog();
    },
    { immediate: true, flush: "sync" },
  );

  const app = createApp(AppShell);
  app.use(router);
  const stopRoutes = coordinateRoutes(router, session, projects, recording);
  app.onUnmount(() => {
    stopRoutes();
    recording.dispose();
    alerts.dispose();
    microphoneAccess.dispose();
    cues.dispose();
    usage.dispose();
    billing.setAccount(null);
    allowanceFeedback.dispose();
  });
  app.provide(captureAlertsKey, alerts);
  app.provide(allowanceFeedbackKey, allowanceFeedback);
  app.provide(microphoneAccessKey, microphoneAccess);
  app.provide(configKey, config);
  app.provide(sessionKey, session);
  app.provide(applicationCaptureKey, recording);
  app.provide(projectsKey, projects);
  app.provide(usageKey, usage);
  app.provide(billingKey, billing);
  return {
    app,
    session,
    recording,
    projects,
    alerts,
    microphoneAccess,
    usage,
    allowanceFeedback,
    router,
  };
}
