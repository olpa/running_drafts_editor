<script setup lang="ts">
import "./feedback-banner.css";
import { computed } from "vue";
import { useApplicationCapture } from "../recording/application-capture.ts";
import {
  captureAlertId,
  useCaptureAlerts,
  type CaptureAlert,
  type CaptureAlertId,
} from "./capture-alerts.ts";

const props = defineProps<{
  compact?: boolean;
  delaySoundOnly?: boolean;
  representedAlertIds?: readonly CaptureAlertId[] | undefined;
}>();
const captureAlerts = useCaptureAlerts();
const recording = useApplicationCapture();
function handleAlertAction(): void {
  recording.silenceAlarm();
  if (!delayOnly.value) captureAlerts.acknowledgeAll();
}
const visibleAlerts = computed(() =>
  captureAlerts.alerts.value.filter(
    (alert) => !props.representedAlertIds?.includes(captureAlertId(alert)),
  ),
);

const overdueAlerts = computed(() =>
  visibleAlerts.value.filter(
    (alert): alert is Extract<CaptureAlert, { kind: "transport-frame-overdue" }> =>
      alert.kind === "transport-frame-overdue",
  ),
);
const otherAlerts = computed(() =>
  visibleAlerts.value.filter((alert) => alert.kind !== "transport-frame-overdue"),
);
const delayOnly = computed(() => props.compact && !otherAlerts.value.length);
const canSilenceDelay = computed(
  () =>
    !captureAlerts.soundUnavailable.value &&
    !captureAlerts.soundMuted.value &&
    recording.cueVolumePercent.value > 0,
);
const delayDetails = computed(() => {
  const overdue = overdueAlerts.value;
  if (!overdue.length) return "";
  const affectedSections = new Set(overdue.map((alert) => alert.sectionId));
  const sections = recording.snapshot.value.sections.filter((section) =>
    affectedSections.has(section.sectionId),
  );
  const pending = sections.length
    ? sections.reduce((total, section) => total + section.pendingFrames, 0)
    : overdue.length;
  const currentDelays = sections.flatMap((section) =>
    section.overdueFrames
      .filter((frame) =>
        overdue.some(
          (alert) => alert.sectionId === section.sectionId && alert.frameId === frame.frameId,
        ),
      )
      .map((frame) => frame.elapsedSeconds ?? 0),
  );
  const oldest = Math.max(
    0,
    ...(currentDelays.length ? currentDelays : overdue.map((alert) => alert.elapsedSeconds)),
  );
  return `${pending} ${pending === 1 ? "piece" : "pieces"} pending · oldest delay ${oldest} ${oldest === 1 ? "second" : "seconds"}`;
});

function message(alert: CaptureAlert): string {
  switch (alert.kind) {
    case "capture-finalization-failed":
      return "Capture finalization failed. Recent audio may not be saved.";
    case "audio-asset-sealing-failed":
      return "Recording could not be completed.";
    case "unrequested-capture-stop":
      return props.compact
        ? "Recording stopped unexpectedly."
        : recording.snapshot.value.hasPendingWork
          ? "Capture stopped. Check the recording Section for retained audio and recovery details."
          : "Capture stopped unexpectedly. No audio remains pending.";
    case "transport-frame-overdue":
      return "Saving audio is delayed. Capture continues.";
  }
}
</script>

<template>
  <div
    v-if="visibleAlerts.length && (delaySoundOnly ? delayOnly && canSilenceDelay : !delayOnly)"
    class="feedback-banner capture-alerts"
    :class="{ quiet: delayOnly }"
    data-testid="capture-alerts"
  >
    <div v-if="!delayOnly" class="capture-alert-announcement" role="alert">
      <strong>Capture needs attention.</strong>
      <ul>
        <li v-if="overdueAlerts.length && !compact" data-testid="delay-message">
          Saving audio is delayed. Capture continues.
        </li>
        <li v-for="alert in otherAlerts" :key="captureAlertId(alert)">
          {{ message(alert) }}
        </li>
      </ul>
      <span v-if="captureAlerts.soundUnavailable.value">Problem sound is unavailable.</span>
    </div>
    <p v-if="!compact && delayDetails" data-testid="delay-details" aria-live="off">
      {{ delayDetails }}
    </p>
    <button type="button" @click="handleAlertAction">
      {{ delayOnly ? "Stop alert sound" : "Acknowledge" }}
    </button>
  </div>
</template>

<style scoped>
.capture-alerts.quiet {
  border: 0;
  padding: 0;
  background: transparent;
  margin: 0;
}
.quiet button {
  justify-self: start;
}
.capture-alert-announcement {
  display: grid;
  gap: 1rem;
}
ul {
  margin: 0;
}
button {
  justify-self: end;
}
</style>
