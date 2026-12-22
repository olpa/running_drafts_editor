<script setup lang="ts">
import { useAllowanceFeedback } from "./allowance-feedback.ts";
import { useApplicationCapture } from "../recording/application-capture.ts";

const feedback = useAllowanceFeedback();
const recording = useApplicationCapture();
</script>

<template>
  <div v-if="feedback.active.value" class="allowance-feedback" role="status">
    <span>Capture allowance warning.</span>
    <span v-if="recording.alarmUnavailable.value">Alarm sound is unavailable.</span>
    <button
      v-if="recording.alarmActive.value && recording.cueVolumePercent.value > 0"
      type="button"
      @click="recording.silenceAlarm()"
    >
      Stop warning sound
    </button>
  </div>
</template>

<style scoped>
.allowance-feedback {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  margin-bottom: 1rem;
  border: 2px solid var(--warning-indicator);
  background: var(--warning-surface);
  color: var(--warning);
}
.allowance-feedback button {
  margin-left: auto;
}
</style>
