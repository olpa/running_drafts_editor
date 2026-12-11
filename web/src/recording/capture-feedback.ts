import { shallowRef } from "vue";
import {
  captureAlertId,
  type AlarmAvailability,
  type CaptureAlerts,
  type CaptureAlert,
} from "../alerts/capture-alerts.ts";
import type { Cue } from "./cues.ts";
import type { SectionEvent } from "./section-events.ts";

interface CueSink {
  play(cue: Cue): void;
  stopHealthyHeartbeat?(): void;
  loopVisibilityWarning?(onAvailabilityChange: AlarmAvailability): () => void;
}

export interface CaptureVisibilityWarning {
  readonly sectionId: string;
  readonly warningId: number;
  readonly startMs: number;
  readonly endMs: number | null;
}

export function createCaptureFeedback(cues: CueSink, alerts: CaptureAlerts) {
  const completionBlocked = new Set<string>();
  const visibilityWarnings = shallowRef<readonly CaptureVisibilityWarning[]>([]);
  const visibilitySound = shallowRef<"idle" | "playing" | "unavailable">("idle");
  let audibleSection: string | null = null;
  let stopVisibilitySound: (() => void) | null = null;
  let visibilitySoundGeneration = 0;

  function syncVisibilitySound(): void {
    if (audibleSection) {
      if (stopVisibilitySound) return;
      const generation = ++visibilitySoundGeneration;
      try {
        visibilitySound.value = cues.loopVisibilityWarning ? "playing" : "unavailable";
        stopVisibilitySound =
          cues.loopVisibilityWarning?.((available) => {
            if (generation === visibilitySoundGeneration)
              visibilitySound.value = available ? "playing" : "unavailable";
          }) ?? null;
      } catch {
        visibilitySound.value = "unavailable";
      }
    } else {
      visibilitySoundGeneration++;
      visibilitySound.value = "idle";
      const stop = stopVisibilitySound;
      stopVisibilitySound = null;
      try {
        stop?.();
      } catch {
        /* Sound cleanup cannot prevent Capture from stopping. */
      }
    }
  }

  function silenceVisibilitySound(): void {
    audibleSection = null;
    syncVisibilitySound();
  }

  function raise(alert: CaptureAlert): void {
    alerts.raise(alert);
  }
  function resolve(alert: Parameters<typeof captureAlertId>[0]): void {
    alerts.resolve(captureAlertId(alert));
  }
  function play(cue: Cue): void {
    try {
      cues.play(cue);
    } catch {
      /* Visible state remains available when a one-shot cue cannot play. */
    }
  }

  function feedback(sectionId: string, event: SectionEvent): void {
    switch (event.type) {
      case "captureStarted":
        play("capture-started");
        break;
      case "capturePaused":
        play("capture-paused");
        break;
      case "transportFrameSecured":
        resolve({ kind: "transport-frame-overdue", sectionId, frameId: event.frameId });
        if (event.captureActive && !event.finalFrame && !event.heartbeatSuppressed)
          play("healthy-heartbeat");
        break;
      case "captureVisibilityLost":
        completionBlocked.add(sectionId);
        visibilityWarnings.value = [
          ...visibilityWarnings.value,
          { sectionId, warningId: event.warningId, startMs: event.startMs, endMs: null },
        ];
        try {
          cues.stopHealthyHeartbeat?.();
        } catch {
          /* A cue failure cannot prevent the warning from starting. */
        }
        audibleSection = sectionId;
        syncVisibilitySound();
        break;
      case "captureVisibilityIntervalEnded":
        visibilityWarnings.value = visibilityWarnings.value.map((warning) =>
          warning.sectionId === sectionId && warning.warningId === event.warningId
            ? { ...warning, endMs: event.endMs }
            : warning,
        );
        break;
      case "captureVisibilityWarningEnded":
        if (audibleSection === sectionId) silenceVisibilitySound();
        break;
      case "transportFrameOverdue":
        raise({
          kind: "transport-frame-overdue",
          sectionId,
          frameId: event.frameId,
          elapsedSeconds: event.elapsedSeconds,
        });
        break;
      case "captureFinalizationFailed":
        completionBlocked.add(sectionId);
        raise({ kind: "capture-finalization-failed", sectionId });
        break;
      case "audioAssetSealingFailed":
        raise({ kind: "audio-asset-sealing-failed", sectionId });
        break;
      case "audioAssetSealed":
        resolve({ kind: "audio-asset-sealing-failed", sectionId });
        if (
          !completionBlocked.delete(sectionId) &&
          !alerts.alerts.value.some((alert) => alert.sectionId === sectionId)
        ) {
          play("capture-completed");
        }
        break;
      case "unrequestedCaptureStopped":
        completionBlocked.add(sectionId);
        raise({ kind: "unrequested-capture-stop", sectionId });
        break;
      case "allowanceRejected":
      case "accountSuspended":
      case "transportFrameCaptured":
        break;
    }
  }

  function clearVisibilityWarnings(): void {
    visibilityWarnings.value = [];
    silenceVisibilitySound();
  }

  return Object.assign(feedback, {
    visibilityWarnings,
    visibilitySound,
    acknowledgeVisibilityWarning(sectionId: string, warningId: number) {
      visibilityWarnings.value = visibilityWarnings.value.filter(
        (warning) => warning.sectionId !== sectionId || warning.warningId !== warningId,
      );
      silenceVisibilitySound();
    },
    clearVisibilityWarnings,
    silenceVisibilitySound,
    dispose: clearVisibilityWarnings,
  });
}
