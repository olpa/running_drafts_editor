<script setup lang="ts">
import CaptureGetPro from "./CaptureGetPro.vue";
import StorageStatus from "../usage/StorageStatus.vue";
import { storageLevel, useUsage } from "../usage/usage.ts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import CaptureAlerts from "../alerts/CaptureAlerts.vue";
import { captureAlertId, useCaptureAlerts } from "../alerts/capture-alerts.ts";
import { formatClock } from "../shared/format.ts";
import CaptureVisibilityWarnings from "./CaptureVisibilityWarnings.vue";
import AllowanceFeedback from "../alerts/AllowanceFeedback.vue";
import AllowanceStatus from "./AllowanceStatus.vue";
import MicrophoneAccessPrompt from "./MicrophoneAccessPrompt.vue";
import RecordingPanel from "./RecordingPanel.vue";
import { useApplicationCapture } from "./application-capture.ts";
import { useMicrophoneAccess } from "./microphone-access.ts";
import { modalFocus as vModalFocus } from "./modal-focus.ts";

const props = defineProps<{ discarded?: boolean; autoClose?: boolean }>();
const emit = defineEmits<{ close: []; discard: [confirmation: string] }>();

const recording = useApplicationCapture();
const microphoneAccess = useMicrophoneAccess();
const alerts = useCaptureAlerts();
const usage = useUsage(true);
const snapshot = recording.snapshot;
onBeforeUnmount(recording.clearAlarm);
const section = computed(() => snapshot.value.sections.at(-1));
const mayClose = computed(
  () =>
    props.discarded ||
    snapshot.value.starting ||
    (!recording.focused.value && !recording.hasRetainedWork.value),
);
const mayDiscard = computed(
  () =>
    !!section.value?.hasUnsecuredAudio &&
    section.value.deliveryNeedsAction &&
    !recording.focused.value,
);
const captureError = computed(() => {
  const activeSection = section.value;
  const current =
    activeSection && !activeSection.capturing && !activeSection.paused ? activeSection : undefined;
  const attentionAlerts = alerts.alerts.value.filter(
    (alert) => alert.kind !== "transport-frame-overdue",
  );
  const alertIds = attentionAlerts.map(captureAlertId);
  const { startProblem } = snapshot.value;
  if (startProblem) {
    return {
      section: undefined,
      title: "Recording couldn’t start.",
      guidance: recording.storageFull.value
        ? "Free up storage before trying again."
        : "Check Details, then retry.",
      details: [startProblem],
      noTailToRetry: false,
      alertIds,
    };
  }

  let title = "";
  let guidance = "";
  const canRetry = recording.ownsCurrentSession.value;
  const sealingProblem = current?.closeProblem || current?.completionProblem;
  const missingEnd = !!(current?.captureFinalizationProblem || current?.missingAudio);
  if (current?.allowanceRejection === "storage") {
    const full = storageLevel(usage?.snapshot.value) === "full";
    title = full
      ? current.stoppedUnexpectedly
        ? "Recording stopped because storage is full."
        : "Storage is full. Audio couldn’t finish saving."
      : "There isn’t enough storage to save the end of the recording.";
    if (canRetry && current.canUploadPending)
      guidance = "Free up storage in another tab, then come back and retry saving.";
  } else if (current?.allowanceRejection === "duration") {
    title = current.stoppedUnexpectedly
      ? "Recording stopped at the duration limit."
      : "The recording reached its duration limit before all audio could be saved.";
    if (canRetry && current.canUploadPending)
      guidance = "Retry saving if the duration limit increases, or discard the unsaved tail.";
  } else if (missingEnd) {
    title = "The end of the recording couldn’t be saved.";
    if (
      current?.captureFinalizationProblem &&
      current.problem !== current.captureFinalizationProblem
    )
      guidance = current.problem;
  } else if (sealingProblem) {
    title = "The recording couldn’t be finalized.";
  } else if (current?.stopReason === "capture" && !current.diagnosticDetails.length) {
    title = "Recording stopped because the microphone became unavailable.";
  } else if (current?.problem) {
    title = current.problem;
  } else if (current?.deliveryNeedsAction && current.hasUnsecuredAudio) {
    title = "Some audio couldn’t be saved.";
  } else if (current?.stoppedUnexpectedly || attentionAlerts.length) {
    title = "Recording stopped unexpectedly.";
  }

  if (!title) return;
  if (canRetry && (current?.canRetryClose || current?.canRetryCompletion)) {
    guidance ||= "Retry finalization to finish the recording.";
  } else if (canRetry && current?.canUploadPending) {
    guidance ||= "Retry saving the audio still in this tab.";
  } else if (current?.canAcceptIncomplete) {
    guidance ||= "Accept the incomplete recording to keep the saved audio.";
  } else if (mayDiscard.value) {
    guidance ||= "Discard the unsaved tail to close Capture.";
  } else if (current?.hasUnsecuredAudio && !current.deliveryNeedsAction) {
    guidance ||= "Saving the remaining audio.";
  } else if (current && mayClose.value) {
    guidance ||= current.securedMs
      ? "Close Capture to keep the saved audio."
      : "Close Capture before starting a new recording.";
  }

  const noTailToRetry =
    missingEnd && !!current && (!current.hasUnsecuredAudio || current.canAcceptIncomplete);
  const details = [
    ...(current?.captureFinalizationProblem ? [current.captureFinalizationProblem] : []),
    ...(sealingProblem ? [sealingProblem] : []),
    ...(current?.diagnosticDetails ?? []),
  ];
  return { section: current, title, guidance, details, alertIds, noTailToRetry };
});
const discardDuration = computed(() => {
  const pendingMs = section.value?.pendingMs ?? 0;
  if (!mayDiscard.value || section.value?.canAcceptIncomplete || pendingMs <= 0) return null;
  if (pendingMs < 1000) return { status: "<1 second", confirmation: "less than 1 second" };
  const seconds = Math.round(pendingMs / 1000);
  const duration = `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  return { status: `~${duration}`, confirmation: `about ${duration}` };
});
const acceptedIncomplete = ref(false);
function retryUpload(): void {
  const current = captureError.value;
  if (!current?.section || !recording.ownsCurrentSession.value) return;
  current.alertIds.forEach((id) => alerts.resolve(id));
  recording.uploadPendingAudio(current.section.sectionId);
}

function retryFinalization(): void {
  const current = captureError.value;
  if (!current?.section || !recording.ownsCurrentSession.value) return;
  current.alertIds.forEach((id) => alerts.resolve(id));
  recording.retryClose(current.section.sectionId);
}

function requestDiscard(): void {
  acceptedIncomplete.value = section.value?.canAcceptIncomplete ?? false;
  const unsavedAudio = discardDuration.value
    ? `${discardDuration.value.confirmation} of unsaved audio`
    : "the unsaved end of this recording";
  emit(
    "discard",
    acceptedIncomplete.value
      ? "Accept the incomplete recording? The missing audio can’t be recovered. Audio already saved remains available."
      : `Discard ${unsavedAudio} from this tab? Audio already saved remains available. This cannot be undone.`,
  );
}
let requiresDismissal = false;
watch(
  snapshot,
  (current) => {
    const latest = current.sections.at(-1);
    if (
      current.startProblem ||
      latest?.stoppedUnexpectedly ||
      latest?.problem ||
      latest?.completionProblem ||
      latest?.deliveryNeedsAction ||
      latest?.canRetryCompletion ||
      latest?.canRetryClose
    )
      requiresDismissal = true;
  },
  { immediate: true, flush: "sync" },
);
watch(
  snapshot,
  (current) => {
    if (
      props.autoClose &&
      !requiresDismissal &&
      !recording.hasRetainedWork.value &&
      current.sections.at(-1)?.completion === "succeeded"
    )
      emit("close");
  },
  { flush: "post" },
);
</script>

<template>
  <div v-modal-focus class="capture-modal" data-testid="capture-modal">
    <section role="dialog" aria-modal="true" aria-labelledby="capture-modal-title" tabindex="-1">
      <div class="capture-modal-heading">
        <h2 id="capture-modal-title">Capture</h2>
        <button
          v-if="mayClose && !microphoneAccess.takeoverRequested.value"
          type="button"
          data-testid="close-capture"
          @click="$emit('close')"
        >
          {{
            !discarded && (snapshot.starting || (!section && !snapshot.startProblem))
              ? "Cancel"
              : "Close"
          }}
        </button>
      </div>
      <MicrophoneAccessPrompt />
      <p v-if="discarded" role="status">
        {{
          acceptedIncomplete
            ? "Incomplete recording accepted. Saved audio remains available."
            : "Unsaved audio was discarded. Any audio already saved remains available."
        }}
      </p>
      <div v-else :inert="microphoneAccess.takeoverRequested.value || undefined">
        <slot />
        <p>
          Keep this page visible while recording. Locking the screen or leaving the page can
          interrupt recording.
        </p>
        <RecordingPanel single-run :error-section-id="captureError?.section?.sectionId">
          <template #delay-action>
            <CaptureAlerts compact delay-sound-only />
          </template>
          <template #feedback>
            <section
              v-if="captureError"
              class="feedback-banner capture-error"
              data-testid="capture-error"
            >
              <div role="alert">
                <strong>{{ captureError.title }}</strong>
                <p v-if="captureError.guidance">
                  {{ captureError.guidance }}
                </p>
                <p v-if="recording.alarmUnavailable.value">Alarm sound is unavailable.</p>
                <div
                  v-if="
                    captureError.section?.securedMs || discardDuration || captureError.noTailToRetry
                  "
                  class="capture-audio-status"
                >
                  <span v-if="captureError.section?.securedMs" data-testid="secured-through">
                    Saved through {{ formatClock(captureError.section.securedMs).padStart(5, "0") }}
                  </span>
                  <span v-if="discardDuration">Unsaved tail: {{ discardDuration.status }}</span>
                  <span v-else-if="captureError.noTailToRetry"
                    >No unsaved audio available to retry</span
                  >
                </div>
              </div>
              <div class="capture-recovery-actions">
                <button
                  v-if="
                    snapshot.startProblem &&
                    !snapshot.hasPendingWork &&
                    recording.ownsCurrentSession.value
                  "
                  type="button"
                  data-testid="start"
                  data-mode="start"
                  :disabled="!snapshot.canStart || recording.storageFull.value"
                  @click="recording.start()"
                >
                  Retry
                </button>
                <button
                  v-if="
                    captureError.section?.canUploadPending && recording.ownsCurrentSession.value
                  "
                  type="button"
                  @click="retryUpload"
                >
                  Retry saving
                </button>
                <button
                  v-if="mayDiscard"
                  type="button"
                  class="danger-action"
                  data-testid="discard-pending-audio"
                  @click="requestDiscard"
                >
                  {{
                    captureError.section?.canAcceptIncomplete
                      ? "Accept incomplete recording"
                      : "Discard unsaved tail"
                  }}
                </button>
                <button
                  v-if="
                    (captureError.section?.canRetryCompletion ||
                      captureError.section?.canRetryClose) &&
                    recording.ownsCurrentSession.value
                  "
                  type="button"
                  @click="retryFinalization"
                >
                  Retry finalization
                </button>
                <button
                  v-if="recording.alarmActive.value && recording.cueVolumePercent.value > 0"
                  type="button"
                  @click="recording.silenceAlarm()"
                >
                  Stop alert sound
                </button>
              </div>
              <details v-if="captureError.details.length">
                <summary>Details</summary>
                <ul>
                  <li
                    v-for="detail in captureError.details"
                    :key="detail"
                    :data-testid="snapshot.startProblem ? 'start-problem' : 'problem-detail'"
                  >
                    {{ detail }}
                  </li>
                </ul>
              </details>
            </section>
            <CaptureVisibilityWarnings />
            <AllowanceFeedback />
            <StorageStatus capture />
            <AllowanceStatus duration-only />
            <CaptureGetPro>
              <template #feedback>
                <slot name="get-pro-feedback" />
              </template>
            </CaptureGetPro>
          </template>
        </RecordingPanel>
      </div>
    </section>
  </div>
</template>

<style scoped>
.capture-modal {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 1rem;
  overflow: auto;
  background: rgb(0 0 0 / 55%);
}
.capture-modal > section {
  width: min(52rem, 100%);
  max-height: calc(100vh - 2rem);
  padding: 1.5rem;
  overflow: auto;
  border-radius: 12px;
  background: var(--panel);
  box-shadow: var(--shadow);
}
.capture-modal-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}
.capture-modal-heading h2 {
  margin: 0;
}
.capture-modal [inert] {
  opacity: 0.55;
}
.danger-action {
  margin-top: 1rem;
  border-color: var(--danger);
  color: var(--danger);
}
.capture-recovery-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.capture-recovery-actions .danger-action {
  margin: 0;
}
.capture-error p {
  margin: 0.35rem 0 0;
}
.capture-audio-status {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin-top: 0.75rem;
}
</style>
