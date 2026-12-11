<script setup lang="ts">
import "../alerts/feedback-banner.css";
import { formatClock } from "../shared/format.ts";
import { useApplicationCapture } from "./application-capture.ts";
import type { CaptureVisibilityWarning } from "./capture-feedback.ts";

const recording = useApplicationCapture();

function intervalText(warning: CaptureVisibilityWarning): string {
  const start = formatClock(warning.startMs);
  return warning.endMs === null
    ? `since ${start}`
    : `from ${start} to ${formatClock(warning.endMs)}`;
}
</script>

<template>
  <div
    v-for="warning in recording.visibilityWarnings.value"
    :key="JSON.stringify([warning.sectionId, warning.warningId])"
    class="feedback-banner"
    data-testid="capture-visibility-warning"
  >
    <p role="alert">
      Capture may have been interrupted. Some speech may be missing {{ intervalText(warning) }}.
    </p>
    <p v-if="recording.alarmUnavailable.value">Alarm sound is unavailable.</p>
    <button
      type="button"
      @click="recording.acknowledgeVisibilityWarning(warning.sectionId, warning.warningId)"
    >
      Acknowledge
    </button>
  </div>
</template>

<style scoped>
p {
  margin: 0;
}
button {
  justify-self: end;
}
</style>
