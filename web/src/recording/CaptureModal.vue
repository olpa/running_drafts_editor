<script setup lang="ts">
import StorageStatus from "../usage/StorageStatus.vue";
import { computed, ref, watch } from "vue";
import CaptureAlerts from "../alerts/CaptureAlerts.vue";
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
const snapshot = recording.snapshot;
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
const acceptedIncomplete = ref(false);
function requestDiscard(): void {
  acceptedIncomplete.value = section.value?.canAcceptIncomplete ?? false;
  emit(
    "discard",
    acceptedIncomplete.value
      ? "Accept the incomplete recording? Audio that could not be collected will be left out. Secured audio will be kept."
      : "Discard unsecured audio from this tab? This cannot be undone.",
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
            : "Unsecured audio was discarded."
        }}
      </p>
      <div v-else :inert="microphoneAccess.takeoverRequested.value || undefined">
        <slot />
        <RecordingPanel single-run>
          <template #delay-action>
            <CaptureAlerts compact delay-sound-only />
          </template>
          <template #feedback>
            <CaptureAlerts compact />
            <CaptureVisibilityWarnings />
            <StorageStatus capture />
            <AllowanceStatus duration-only />
            <AllowanceFeedback />
          </template>
          <template #recovery-actions>
            <button
              v-if="mayDiscard"
              type="button"
              class="danger-action"
              data-testid="discard-pending-audio"
              @click="requestDiscard"
            >
              {{
                section?.canAcceptIncomplete
                  ? "Accept incomplete recording"
                  : "Discard unsecured audio"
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
</style>
