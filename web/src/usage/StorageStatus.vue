<script setup lang="ts">
import "../alerts/feedback-banner.css";
import { computed } from "vue";
import RefreshPlanAndLimits from "../billing/RefreshPlanAndLimits.vue";
import { useApplicationCapture } from "../recording/application-capture.ts";
import { formatStorageBytes } from "./format-storage.ts";
import { storageLevel, useUsage } from "./usage.ts";

const props = defineProps<{ capture?: boolean; hideRefresh?: boolean }>();
const usage = useUsage(true);
const recording = useApplicationCapture(true);
const level = computed(() => storageLevel(usage?.snapshot.value));
const estimatedRemaining = computed(() => recording?.allowanceWarnings.value.storageRemainingBytes);
const reportedRemaining = computed(() => {
  const storage = usage?.snapshot.value?.audioStorage;
  return storage ? Math.max(0, storage.limitBytes - storage.usedBytes) : 0;
});
const soft = computed(
  () => level.value === "soft" || (props.capture && estimatedRemaining.value != null),
);
</script>

<template>
  <div
    v-if="level === 'full' || soft"
    data-testid="storage-status"
    class="feedback-banner"
    :class="{ 'feedback-banner-warning': level !== 'full' }"
  >
    <strong role="status">{{
      level === "full" ? "Storage full." : "Storage soft limit reached."
    }}</strong>
    <p v-if="level === 'full'">Free up storage before starting a new recording.</p>
    <p v-else-if="capture && estimatedRemaining != null">
      About {{ formatStorageBytes(estimatedRemaining) }} remaining, estimated by this browser.
      Available storage on the server may differ.
    </p>
    <template v-if="!capture">
      <p v-if="level === 'soft'">
        {{ formatStorageBytes(reportedRemaining) }} remaining. Confirm before starting a new
        recording.
      </p>
      <RefreshPlanAndLimits v-if="!hideRefresh" />
      <slot />
    </template>
  </div>
</template>
