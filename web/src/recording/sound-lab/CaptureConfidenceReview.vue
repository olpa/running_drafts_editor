<script setup lang="ts">
import { computed, onBeforeUnmount, provide, ref } from "vue";
import { allowanceFeedbackKey } from "../../alerts/allowance-feedback.ts";
import { captureAlertsKey, createCaptureAlerts } from "../../alerts/capture-alerts.ts";
import { configKey } from "../../shared/config.ts";
import StorageStatus from "../../usage/StorageStatus.vue";
import { billingKey } from "../../billing/billing.ts";
import { usageKey } from "../../usage/usage.ts";
import { applicationCaptureKey } from "../application-capture.ts";
import CaptureModal from "../CaptureModal.vue";
import { CuePlayer } from "../cues.ts";
import { microphoneAccessKey } from "../microphone-access.ts";
import { createLabScenario } from "./scenario.ts";

const props = defineProps<{
  example: "healthy" | "delay" | "recovery" | "storage";
  goal: string;
  expected: string;
  instructions: string;
}>();
const cues = new CuePlayer();
const alerts = createCaptureAlerts(cues);
const scenario = createLabScenario({
  name: props.example === "storage" ? "allowance-storage-transitions" : "healthy",
  manual: true,
  intervalMs: 5000,
  deadlineMs: 2000,
  log() {},
  cues,
  alerts,
  captureReview: true,
});
const capture = scenario.app;
const snapshot = capture.snapshot;
const modalOpen = ref(false);
const discarded = ref(false);
const played = ref(false);
const held = ref(false);
const resolved = ref(false);
const busy = ref(false);
const softLimitReached = ref(false);
const storageFull = ref(false);
const section = computed(() => snapshot.value.sections.at(-1));
const canAdvanceDelivery = computed(
  () =>
    !!section.value?.hasUnsecuredAudio &&
    !section.value.deliveryNeedsAction &&
    !snapshot.value.capturing &&
    !snapshot.value.paused,
);
const canConfirmSealing = computed(
  () => !!section.value?.awaitingSeal && !section.value.hasUnsecuredAudio && !resolved.value,
);
const hasSimulationControls = computed(
  () =>
    snapshot.value.starting ||
    snapshot.value.capturing ||
    snapshot.value.paused ||
    (storageFull.value && !!section.value?.deliveryNeedsAction) ||
    canAdvanceDelivery.value ||
    canConfirmSealing.value,
);

provide(applicationCaptureKey, capture);
provide(microphoneAccessKey, scenario.microphoneAccess);
provide(captureAlertsKey, alerts);
provide(allowanceFeedbackKey, scenario.allowanceFeedback);
provide(configKey, scenario.config);
provide(usageKey, scenario.usage);
provide(billingKey, scenario.billing);

async function setStorageFull(full: boolean) {
  storageFull.value = full;
  scenario.setStorageFull(full);
  if (full) await advance(5000);
  else await scenario.usage.refresh();
}

function record() {
  if (!capture.prepare()) return;
  scenario.prepareReview();
  alerts.acknowledgeAll();
  played.value = false;
  held.value = false;
  resolved.value = false;
  discarded.value = false;
  softLimitReached.value = false;
  storageFull.value = false;
  scenario.setStorageFull(false);
  modalOpen.value = true;
  capture.start();
}

function close() {
  if (snapshot.value.starting) {
    if (!capture.cancelStartup()) return;
    scenario.allowMicrophone();
  }
  if (capture.release()) modalOpen.value = false;
}

function discard(confirmation: string) {
  if (globalThis.confirm(confirmation) && capture.discardPending()) discarded.value = true;
}

async function advance(ms: number) {
  busy.value = true;
  try {
    await scenario.advance(ms);
  } finally {
    busy.value = false;
  }
}

async function delay() {
  scenario.holdAcknowledgements();
  held.value = true;
  await advance(7100);
}

async function acknowledge() {
  resolved.value = true;
  await scenario.acknowledgeFrames();
}

async function reject() {
  scenario.failNextSeal();
  scenario.confirmSealing();
  resolved.value = true;
  await scenario.rejectPendingAudio();
}

onBeforeUnmount(() => {
  scenario.dispose();
  alerts.dispose();
  cues.dispose();
});
</script>

<template>
  <main class="review">
    <h1>Capture confidence</h1>
    <p>Simulated microphone and delivery.</p>
    <dl class="story-guide">
      <dt>Goal</dt>
      <dd>{{ goal }}</dd>
      <dt>What you’ll see</dt>
      <dd>{{ expected }}</dd>
    </dl>
    <p>{{ instructions }}</p>
    <StorageStatus v-if="example === 'storage' && !modalOpen" />
    <button
      type="button"
      class="primary"
      :disabled="scenario.session.state.value.status !== 'signedIn'"
      @click="record"
    >
      Record
    </button>
    <p v-if="played && !modalOpen" role="status">Back to the Project.</p>
  </main>
  <CaptureModal
    v-if="modalOpen"
    auto-close
    :discarded="discarded"
    @close="close"
    @discard="discard"
  >
    <details v-if="!discarded && hasSimulationControls" open class="review-controls">
      <summary>Simulation controls</summary>
      <div class="actions">
        <button v-if="snapshot.starting" type="button" @click="scenario.allowMicrophone()">
          Allow microphone
        </button>
        <button
          v-if="snapshot.capturing && !played"
          type="button"
          :disabled="busy"
          @click="
            played = true;
            advance(5100);
          "
        >
          {{
            example === "recovery"
              ? "Capture a sentence and confirm its upload"
              : "Capture a sentence"
          }}
        </button>
        <template v-if="snapshot.capturing && played && example === 'storage'">
          <button
            v-if="!softLimitReached"
            type="button"
            :disabled="busy"
            @click="
              softLimitReached = true;
              advance(5000);
            "
          >
            Capture until the soft limit
          </button>
          <button v-else type="button" :disabled="busy" @click="setStorageFull(true)">
            Fill storage and send the next upload
          </button>
        </template>
        <button
          v-if="storageFull && section?.deliveryNeedsAction"
          type="button"
          :disabled="busy"
          @click="setStorageFull(false)"
        >
          Free up simulated storage
        </button>
        <template
          v-if="
            snapshot.capturing && played && !held && (example === 'delay' || example === 'recovery')
          "
        >
          <button type="button" :disabled="busy" @click="delay">Hold the next upload</button>
        </template>
        <template v-if="held && !resolved && example === 'delay'">
          <button type="button" :disabled="busy" @click="advance(950)">Wait for a retry</button>
          <button type="button" :disabled="busy" @click="acknowledge">
            Simulate server acknowledgement
          </button>
        </template>
        <template v-if="held && example === 'recovery' && !resolved">
          <button
            type="button"
            :disabled="busy || !snapshot.paused"
            :aria-describedby="snapshot.paused ? undefined : 'reject-upload-hint'"
            @click="reject"
          >
            Reject the pending upload
          </button>
          <p v-if="!snapshot.paused" id="reject-upload-hint" class="action-hint">
            Pause the recording to enable rejection.
          </p>
        </template>
        <button
          v-if="snapshot.paused && example === 'healthy'"
          type="button"
          :disabled="busy"
          @click="advance(1500)"
        >
          Wait while paused
        </button>
        <button
          v-if="snapshot.capturing && played && example === 'healthy'"
          type="button"
          :disabled="busy"
          @click="advance(850)"
        >
          Capture a little more
        </button>
        <button v-if="canAdvanceDelivery" type="button" :disabled="busy" @click="advance(500)">
          Advance delivery
        </button>
        <button v-if="canConfirmSealing" type="button" @click="scenario.confirmSealing()">
          Confirm sealing
        </button>
      </div>
    </details>
  </CaptureModal>
</template>

<style scoped>
.review {
  max-width: 42rem;
  margin: auto;
  padding: 1.5rem;
}
.story-guide dt {
  font-weight: 650;
}
.story-guide dd {
  margin: 0 0 0.75rem;
}
.review-controls {
  margin-block: 0.75rem;
  border: 1px dashed var(--line);
  padding: 0.5rem;
}
.action-hint {
  flex-basis: 100%;
  margin: 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
</style>
