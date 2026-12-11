<script setup lang="ts">
import { computed } from "vue";
import { formatClock } from "../shared/format.ts";
import SectionCard from "./SectionCard.vue";
import { useApplicationCapture } from "./application-capture.ts";

const recording = useApplicationCapture();

const snapshot = recording.snapshot;
const idle = computed(() => !recording.hasRecorder.value);
const busyStarting = computed(() => snapshot.value.starting);

const props = defineProps<{ singleRun?: boolean; errorSectionId?: string | undefined }>();
const section = computed(() => snapshot.value.sections.at(-1));
const stopped = computed(
  () =>
    !snapshot.value.capturing && !snapshot.value.paused && !busyStarting.value && !!section.value,
);
const mode = computed(() => {
  if (snapshot.value.capturing || snapshot.value.paused) return "stop";
  if (busyStarting.value) return "busy";
  return snapshot.value.sections.length ? "start-new" : "start";
});
const label = computed(() => {
  if (busyStarting.value) return "Starting…";
  if (props.singleRun && snapshot.value.startProblem) return "Retry";
  return snapshot.value.sections.length ? "Start new recording" : "Start";
});
const message = computed(() => {
  if (busyStarting.value) return "Getting the microphone ready. Wait to speak.";
  if (snapshot.value.capturing) return "Recording";
  if (snapshot.value.paused) return "Paused · audio isn’t being recorded";
  if (snapshot.value.startProblem) return "Recording could not start";
  const current = section.value;
  if (!current) return idle.value ? "Sign in to start recording." : "Ready to start recording.";
  if (current.sectionId === props.errorSectionId) return "Microphone off";
  if (current.missingAudio)
    return current.deliveryNeedsAction
      ? "Recording stopped. Some audio could not be collected."
      : "Some audio could not be collected. Uploading the remaining audio.";
  if (current.finalizingCapture || (current.hasUnsecuredAudio && !current.deliveryNeedsAction))
    return "Recording stopped. Uploading final audio.";
  if (current.hasUnsecuredAudio) return "Recording stopped. Unsecured audio is still in this tab.";
  if (current.canRetryClose || current.canRetryCompletion)
    return "Audio secured. Finalization failed.";
  if (current.awaitingSeal) return "Audio secured. Finalizing recording…";
  if (current.stoppedUnexpectedly || current.problem)
    return "Recording stopped. Finalization complete.";
  return current.completion === "succeeded" ? "Recording complete" : "Recording stopped";
});
const disabled = computed(() => {
  if (idle.value) return true;
  return busyStarting.value || !snapshot.value.canStart || !recording.ownsCurrentSession.value;
});
const title = computed(() => snapshot.value.project?.title ?? "New Project");
const microphoneLevel = computed(() => snapshot.value.microphoneLevel);
const microphoneValue = computed(() => microphoneLevel.value?.valuePercent ?? 0);
const delayed = computed(
  () =>
    !!section.value?.overdueFrames.length &&
    !section.value.deliveryNeedsAction &&
    (snapshot.value.capturing || snapshot.value.paused || section.value.hasUnsecuredAudio),
);
const secured = computed(() => section.value?.securedMs || 0);
</script>

<template>
  <section aria-labelledby="project-recording-title">
    <header class="toolbar">
      <h2 id="project-recording-title" data-testid="project-title">{{ title }}</h2>
      <div class="record-controls">
        <div class="elapsed-controls">
          <span data-testid="elapsed" role="timer" aria-label="Elapsed recording time">{{
            formatClock(snapshot.elapsedMs)
          }}</span>
          <button
            v-if="snapshot.canPause || snapshot.paused"
            type="button"
            class="recording-action"
            @click="snapshot.paused ? recording.resumeCapture() : recording.pause()"
          >
            <span :class="snapshot.paused ? 'play-icon' : 'pause-icon'" aria-hidden="true"></span>
            {{ snapshot.paused ? "Resume recording" : "Pause" }}
          </button>
        </div>
        <button
          v-if="
            mode !== 'stop' &&
            (!singleRun || !stopped || (snapshot.startProblem && !snapshot.hasPendingWork))
          "
          type="button"
          data-testid="start"
          :data-mode="mode"
          :disabled="disabled"
          @click="recording.start()"
        >
          {{ label }}
        </button>
      </div>
    </header>
    <div
      class="capture-indicator"
      data-testid="capture-indicator"
      :data-capturing="String(snapshot.capturing)"
    >
      <div
        v-if="snapshot.capturing"
        class="microphone-history"
        data-testid="microphone-level"
        role="meter"
        aria-label="Recent microphone activity"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="microphoneValue"
        :data-active="String(!!microphoneLevel)"
      >
        <span
          v-for="(sample, index) in snapshot.microphoneHistory"
          :key="index"
          aria-hidden="true"
          :style="{ '--level': sample + '%' }"
        ></span>
      </div>
      <div v-else class="microphone-off" data-testid="microphone-off" aria-hidden="true">
        <span v-for="index in 12" :key="index"><i></i></span>
      </div>
      <span class="capture-message" data-testid="capture-message" role="status">{{ message }}</span>
    </div>
    <div class="secured-status">
      <span v-if="secured && section?.sectionId !== errorSectionId" data-testid="secured-through">
        Audio secured through {{ formatClock(secured).padStart(5, "0") }}
      </span>
    </div>
    <span class="visually-hidden" role="status">{{
      delayed ? "Upload delayed. Retrying." : ""
    }}</span>
    <button
      v-if="mode === 'stop'"
      type="button"
      class="primary recording-action stop-control"
      data-testid="start"
      data-mode="stop"
      @click="recording.stop()"
    >
      <span class="stop-icon" aria-hidden="true"></span>
      Stop recording
    </button>
    <div v-if="delayed" class="delivery-delay">
      <span data-testid="capture-delay" aria-hidden="true">Upload delayed. Retrying.</span>
      <slot name="delay-action" />
    </div>
    <slot name="feedback" />
    <p
      class="start-problem"
      data-testid="start-problem"
      role="status"
      aria-live="polite"
      :hidden="!snapshot.startProblem"
    >
      {{ snapshot.startProblem }}
    </p>
    <p
      class="ownership-warning"
      data-testid="ownership-warning"
      role="status"
      aria-live="polite"
      :hidden="!recording.ownershipWarning.value"
    >
      {{ recording.ownershipWarning.value }}
    </p>
    <div
      class="section-deliveries"
      data-testid="sections"
      role="group"
      aria-label="Recording sections"
    >
      <SectionCard
        v-for="recordedSection in snapshot.sections.filter(
          ({ sectionId }) => sectionId !== errorSectionId,
        )"
        :key="recordedSection.sectionId"
        :compact="singleRun"
        :section="recordedSection"
        @upload-pending="recording.uploadPendingAudio(recordedSection.sectionId)"
        @retry-close="recording.retryClose(recordedSection.sectionId)"
      />
    </div>
    <slot name="recovery-actions" />
    <footer class="audio-feedback">
      <div class="cue-volume">
        <label for="cue-volume">Cue sound volume</label>
        <input
          id="cue-volume"
          type="range"
          min="0"
          max="100"
          step="5"
          :value="recording.cueVolumePercent.value"
          data-testid="cue-volume"
          @input="recording.setCueVolume(Number(($event.target as HTMLInputElement).value))"
        />
        <output for="cue-volume" aria-hidden="true" data-testid="cue-volume-value">
          {{ recording.cueVolumePercent.value }}%
        </output>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.toolbar,
.record-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}
.toolbar h2 {
  flex: 1 1 10rem;
  margin: 0;
}
.toolbar [data-testid="elapsed"] {
  font-size: 1.75rem;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}
.record-controls {
  flex-basis: 100%;
  column-gap: 1.25rem;
  justify-content: space-between;
}
@media (max-width: 36rem) {
  .elapsed-controls {
    flex-basis: 100%;
  }
}
.recording-action.stop-control {
  display: flex;
  justify-content: center;
  width: min(100%, 20rem);
  min-height: 3rem;
  margin: 0.5rem auto 0.75rem;
}
.elapsed-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.recording-action {
  display: inline-flex;
  align-items: center;
  gap: 0.5em;
}
.pause-icon {
  inline-size: 0.62em;
  block-size: 0.72em;
  border-inline: 0.19em solid currentColor;
}
.stop-icon {
  inline-size: 0.64em;
  block-size: 0.64em;
  background: currentColor;
}
.play-icon {
  inline-size: 0;
  block-size: 0;
  border-block: 0.4em solid transparent;
  border-inline-start: 0.65em solid currentColor;
}
.capture-indicator {
  position: relative;
  display: grid;
  grid-template-rows: minmax(1.25em, 1fr) auto;
  block-size: 6.5em;
  overflow: hidden;
  margin-top: 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #f8fafc;
  font-weight: 650;
}
.capture-indicator[data-capturing="true"] {
  border-color: #7cc99d;
  background: #f0f9f4;
  color: #166534;
}
.microphone-history,
.microphone-off {
  display: flex;
  align-items: center;
  justify-content: end;
  gap: 0.25%;
  overflow: hidden;
}
.microphone-history span {
  flex: 0 0 1%;
  height: max(2px, var(--level));
  border-radius: 2px;
  background: currentColor;
}
.microphone-off {
  justify-content: space-between;
  gap: 0.6rem;
  color: var(--muted);
}
.microphone-off span {
  position: relative;
  display: grid;
  place-items: center;
  flex: 0 0 1.25rem;
  height: 1.3rem;
}
.microphone-off i {
  width: 0.45rem;
  height: 0.75rem;
  margin-bottom: 0.2rem;
  border-radius: 0.5rem;
  background: currentColor;
  box-shadow: 0 0.25rem 0 -0.12rem currentColor;
}
.microphone-off span::after {
  position: absolute;
  top: 50%;
  left: 0;
  width: 100%;
  height: 2px;
  transform: rotate(-45deg);
  background: currentColor;
  content: "";
}
.capture-message {
  align-self: end;
}
.secured-status {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  min-height: 1.6rem;
  padding-top: 0.25rem;
  font-variant-numeric: tabular-nums;
}
.delivery-delay {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid #e6b188;
  border-radius: 8px;
  background: #fff4eb;
  color: #79381b;
}
.section-deliveries:not(:empty) {
  margin-top: 0.75rem;
}
.audio-feedback {
  margin-top: 1rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line);
}
.cue-volume {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}
.start-problem,
.ownership-warning {
  color: var(--danger);
}
</style>
