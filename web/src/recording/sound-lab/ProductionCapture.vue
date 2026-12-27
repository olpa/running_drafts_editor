<script setup lang="ts">
import { provide } from "vue";
import RecordingPanel from "../RecordingPanel.vue";
import CaptureGetPro from "../CaptureGetPro.vue";
import AllowanceStatus from "../AllowanceStatus.vue";
import CaptureModal from "../CaptureModal.vue";
import CaptureAlertsView from "../../alerts/CaptureAlerts.vue";
import AllowanceFeedbackView from "../../alerts/AllowanceFeedback.vue";
import { captureAlertsKey } from "../../alerts/capture-alerts.ts";
import { allowanceFeedbackKey } from "../../alerts/allowance-feedback.ts";
import { applicationCaptureKey } from "../application-capture.ts";
import { microphoneAccessKey } from "../microphone-access.ts";
import { configKey } from "../../shared/config.ts";
import { billingKey } from "../../billing/billing.ts";
import { usageKey } from "../../usage/usage.ts";
import type { LabScenario } from "./scenario.ts";
const props = defineProps<{
  scenario: LabScenario;
  presentation?: "workbench" | "experience";
  modalOpen?: boolean;
  discarded?: boolean;
}>();
defineEmits<{ close: []; discard: [confirmation: string] }>();
provide(applicationCaptureKey, props.scenario.app);
provide(configKey, props.scenario.config);
provide(captureAlertsKey, props.scenario.alerts);
provide(allowanceFeedbackKey, props.scenario.allowanceFeedback);
provide(microphoneAccessKey, props.scenario.microphoneAccess);
provide(usageKey, props.scenario.usage);
provide(billingKey, props.scenario.billing);
</script>

<template>
  <div v-if="presentation !== 'experience'">
    <CaptureAlertsView />
    <AllowanceFeedbackView />
  </div>
  <CaptureModal
    v-if="presentation === 'experience' && modalOpen"
    :discarded="!!discarded"
    @close="$emit('close')"
    @discard="$emit('discard', $event)"
  >
    <template #get-pro-feedback>
      <p v-if="scenario.checkoutOpened.value" role="status">
        Simulated Checkout opened. No payment was started.
      </p>
    </template>
  </CaptureModal>
  <div v-else-if="presentation !== 'experience'" class="arranged-production">
    <AllowanceStatus />
    <CaptureGetPro>
      <template #feedback>
        <p v-if="scenario.checkoutOpened.value" role="status">
          Simulated Checkout opened. No payment was started.
        </p>
      </template>
    </CaptureGetPro>
    <div inert aria-describedby="arranged-controls-note">
      <RecordingPanel />
    </div>
  </div>
</template>
