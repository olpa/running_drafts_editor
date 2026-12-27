<script setup lang="ts">
import { computed } from "vue";
import BillingAction from "../billing/BillingAction.vue";
import { storageLevel, useUsage } from "../usage/usage.ts";
import { useApplicationCapture } from "./application-capture.ts";

const recording = useApplicationCapture();
const usage = useUsage(true);
const showGetPro = computed(() => {
  const storage = storageLevel(usage?.snapshot.value);
  const warnings = recording.allowanceWarnings.value;
  return (
    storage === "soft" ||
    storage === "full" ||
    warnings.storageRemainingBytes !== null ||
    warnings.durationRemainingMs !== null ||
    !!recording.snapshot.value.sections.at(-1)?.allowanceRejection
  );
});
</script>

<template>
  <BillingAction v-if="showGetPro">
    <template #feedback>
      <slot name="feedback" />
    </template>
  </BillingAction>
</template>
