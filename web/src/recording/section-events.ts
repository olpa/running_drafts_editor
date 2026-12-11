import type { StopReason } from "./section-delivery.ts";

export type SectionEvent =
  | { type: "captureStarted" }
  | { type: "capturePaused" }
  | {
      type: "transportFrameCaptured";
      bytes: number;
      totalBytes: number;
      captureActive: boolean;
    }
  | {
      type: "transportFrameSecured";
      frameId: number;
      captureActive: boolean;
      finalFrame: boolean;
      heartbeatSuppressed?: true;
    }
  | { type: "captureVisibilityLost"; warningId: number; startMs: number }
  | { type: "captureVisibilityIntervalEnded"; warningId: number; endMs: number }
  | { type: "captureVisibilityWarningEnded" }
  | { type: "transportFrameOverdue"; frameId: number; elapsedSeconds: number }
  | { type: "audioAssetSealed" }
  | { type: "captureFinalizationFailed"; reason: StopReason; error: unknown }
  | { type: "audioAssetSealingFailed"; error: unknown }
  | { type: "unrequestedCaptureStopped" }
  | { type: "allowanceRejected"; dimension: "storage" | "duration" }
  | { type: "accountSuspended" };
