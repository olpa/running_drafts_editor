<script setup lang="ts">
import StorageStatus from "../usage/StorageStatus.vue";
import { computed, ref, watch } from "vue";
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
const snapshot = recording.snapshot;
const section = computed(() => snapshot.value.sections.at(-1));
const storageStop = computed(() => (section.value?.storageRejected ? section.value : undefined));
const storageStopAlertId = computed(() =>
  storageStop.value
    ? captureAlertId({ kind: "unrequested-capture-stop", sectionId: storageStop.value.sectionId })
    : undefined,
);
const storageStopNeedsAcknowledgement = computed(() =>
  alerts.alerts.value.some((alert) => captureAlertId(alert) === storageStopAlertId.value),
);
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
const acceptedIncomplete = ref(false);
function retryStorageUpload(): void {
  const current = storageStop.value;
  if (!current) return;
  if (storageStopAlertId.value) alerts.resolve(storageStopAlertId.value);
  recording.uploadPendingAudio(current.sectionId);
}

function requestDiscard(): void {
  acceptedIncomplete.value = section.value?.canAcceptIncomplete ?? false;
  emit(
    "discard",
    acceptedIncomplete.value
      ? "Accept the incomplete recording? Audio that could not be collected will be left out. Secured audio will be kept."
      : "Discard the unsaved end of this recording from this tab? Audio already saved remains available. This cannot be undone.",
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
            ? "Incomplete recording accepted. Secured audio was kept."
            : "Unsaved audio was discarded. Any audio already saved remains available."
        }}
      </p>
      <div v-else :inert="microphoneAccess.takeoverRequested.value || undefined">
        <slot />
        <RecordingPanel single-run>
          <template #delay-action>
            <CaptureAlerts compact delay-sound-only />
          </template>
          <template #feedback>
            <section v-if="storageStop" class="feedback-banner" data-testid="capture-storage-error">
              <div role="alert">
                <strong>
                  {{
                    storageStop.stoppedUnexpectedly
                      ? "Recording stopped because storage is full."
                      : "Storage is full. Audio couldn’t finish saving."
                  }}
                </strong>
                <p v-if="storageStop.securedMs" data-testid="secured-through">
                  Audio saved through {{ formatClock(storageStop.securedMs).padStart(5, "0") }}.
                </p>
                <p>Free up storage, then retry uploading the unsaved audio still in this tab.</p>
              </div>
              <div class="storage-recovery-actions">
                <button
                  v-if="storageStop.canUploadPending"
                  type="button"
                  @click="retryStorageUpload"
                >
                  Retry upload of unsaved audio
                </button>
                <button
                  v-if="mayDiscard"
                  type="button"
                  class="danger-action"
                  data-testid="discard-pending-audio"
                  @click="requestDiscard"
                >
                  {{
                    storageStop.canAcceptIncomplete
                      ? "Accept incomplete recording"
                      : "Discard unsaved end of recording"
                  }}
                </button>
                <button
                  v-if="storageStopNeedsAcknowledgement"
                  type="button"
                  @click="alerts.acknowledgeAll()"
                >
                  Acknowledge
                </button>
              </div>
              <details v-if="storageStop.diagnosticDetails.length">
                <summary>Details</summary>
                <ul>
                  <li
                    v-for="detail in storageStop.diagnosticDetails"
                    :key="detail"
                    data-testid="problem-detail"
                  >
                    {{ detail }}
                  </li>
                </ul>
              </details>
            </section>
            <CaptureAlerts compact :storage-stop-section-id="storageStop?.sectionId" />
            <CaptureVisibilityWarnings />
            <StorageStatus capture />
            <AllowanceStatus duration-only />
            <AllowanceFeedback />
          </template>
          <template #recovery-actions>
            <button
              v-if="mayDiscard && !storageStop"
              type="button"
              class="danger-action"
              data-testid="discard-pending-audio"
              @click="requestDiscard"
            >
              {{
                section?.canAcceptIncomplete
                  ? "Accept incomplete recording"
                  : "Discard unsaved end of recording"
              }}
            </button>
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
  border-radius: 10px;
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
.storage-recovery-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.storage-recovery-actions .danger-action {
  margin: 0;
}
[data-testid="capture-storage-error"] p {
  margin: 0.35rem 0 0;
}
</style>
