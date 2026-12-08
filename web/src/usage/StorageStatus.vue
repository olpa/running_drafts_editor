<script setup lang="ts">
import "../alerts/feedback-banner.css";
import { computed, ref } from "vue";
import { useApplicationCapture } from "../recording/application-capture.ts";
import { formatStorageBytes } from "./format-storage.ts";
import { storageLevel, useUsage } from "./usage.ts";

const props = defineProps<{ capture?: boolean }>();
const usage = useUsage(true);
const recording = useApplicationCapture(true);
const level = computed(() => storageLevel(usage?.snapshot.value));
const estimatedRemaining = computed(() => recording?.allowanceWarnings.value.storageRemainingBytes);
const soft = computed(
  () => level.value === "soft" || (props.capture && estimatedRemaining.value != null),
);
const rechecking = ref(false);

async function recheck(): Promise<void> {
  rechecking.value = true;
  try {
    await usage?.refresh({ supersedePending: true });
  } finally {
    rechecking.value = false;
  }
}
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
    <p v-else>
      {{ formatStorageBytes(estimatedRemaining ?? 0) }} remaining.
      <span v-if="!capture">Confirm before starting a new recording.</span>
    </p>
    <template v-if="!capture">
      <button type="button" :disabled="rechecking" @click="recheck">
        {{ rechecking ? "Rechecking storage…" : "Recheck storage" }}
      </button>
      <p v-if="usage?.problem.value" role="status">Couldn’t recheck storage. Try again.</p>
    </template>
  </div>
</template>
