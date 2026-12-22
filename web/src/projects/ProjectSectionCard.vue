<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId, useTemplateRef } from "vue";
import { describeDuration, formatDateTime } from "../shared/format.ts";
import { useTitleRename } from "./title-rename.ts";
import type { SectionSummary } from "./gateway.ts";
import { useProjects } from "./projects.ts";
import { withSectionActionFocus } from "./section-action-focus.ts";
import SectionAudioPlayer from "./SectionAudioPlayer.vue";

const props = defineProps<{ projectId: string; section: SectionSummary; serverTime: string }>();
const projects = useProjects();
const resolution = projects.createAssetResolution({
  audioAsset: props.section.audioAsset,
  serverTime: props.serverTime,
});
const {
  asset,
  open,
  validCount,
  recent,
  lastActivity,
  busy,
  unavailable,
  auth,
  retryRead,
  message,
  announcement,
} = resolution;
const heading = ref<globalThis.HTMLElement | null>(null);
const action = ref<globalThis.HTMLButtonElement | null>(null);
const actions = ref<globalThis.HTMLButtonElement | null>(null);
const actionsOpen = ref(false);
const actionsId = useId();
const empty = computed(() => asset.value.frameCount === 0);
const canDownload = computed(
  () => !unavailable.value && asset.value.isSealed !== false && !empty.value,
);
const duration = computed(() =>
  empty.value ? null : describeDuration(asset.value.observedDurationMs),
);
const metadataConflict = computed(() => {
  const reason = asset.value.sealReason;
  return (
    (asset.value.isSealed === false && reason != null) ||
    (asset.value.isSealed === true &&
      reason !== "completed" &&
      reason !== "interrupted" &&
      reason !== "user_resolved")
  );
});
const buttonLabel = computed(() => {
  if (unavailable.value || auth.value) return "";
  if (retryRead.value) return "Retry refresh";
  if (!open.value) return "";
  return recent.value ? "Check again" : "Confirm recording has ended";
});
const signInUrl = computed(() => projects.signInUrl());

function closeActions(restoreFocus = false): void {
  if (!actionsOpen.value) return;
  actionsOpen.value = false;
  if (restoreFocus) actions.value?.focus();
}

function handleActionsFocusOut(event: globalThis.FocusEvent): void {
  const container = event.currentTarget;
  if (
    container instanceof globalThis.HTMLElement &&
    event.relatedTarget instanceof globalThis.Node &&
    container.contains(event.relatedTarget)
  ) {
    return;
  }
  closeActions();
}

function activateDownload(event: globalThis.MouseEvent): void {
  if (event.defaultPrevented || (event.type === "auxclick" && event.button !== 1)) return;
  if (!projects.allowAudioDownload(asset.value.id, event.timeStamp)) {
    event.preventDefault();
    return;
  }
  closeActions(true);
}

function activate(event: globalThis.MouseEvent): Promise<void> | void {
  if (!retryRead.value && !recent.value && !projects.authorizeWrite()) return;
  return withSectionActionFocus(
    event,
    retryRead.value || recent.value ? resolution.refresh : resolution.confirm,
    () => action.value ?? heading.value,
  );
}

const sectionTitle = computed(() => props.section.title ?? `Section ${props.section.position + 1}`);
const titleErrorId = useId();
const titleFieldId = useId();

const titleField = useTemplateRef<globalThis.HTMLTextAreaElement>("titleField");
const {
  renameOpen,
  draftTitle,
  savingTitle,
  titleError,
  invalidTitle,
  renameBlocked,
  renameAnnouncement,
  clearTitleError,
  resetRename,
  openRename,
  cancelRename,
  saveTitle,
} = useTitleRename({
  resource: "Section",
  field: titleField,
  title: () => sectionTitle.value,
  authorize: projects.authorizeWrite,
  save: (title, signal) => projects.renameSection(props.projectId, props.section.id, title, signal),
  focusTarget: () => actions.value ?? heading.value,
});
function activateRename(): void {
  closeActions(true);
  void openRename();
}

onBeforeUnmount(() => {
  resetRename();
  resolution.dispose();
});
</script>

<template>
  <li
    class="project-section"
    data-testid="project-section"
    :data-section-id="section.id"
    :data-audio-asset-id="asset.id"
    :data-sealed="String(!open)"
    :data-seal-reason="asset.sealReason ?? (open ? 'open' : undefined)"
  >
    <div class="section-heading">
      <h2
        ref="heading"
        class="section-title"
        :class="{ 'screen-reader-text': renameOpen }"
        tabindex="-1"
      >
        {{ sectionTitle }}
      </h2>
      <form v-if="renameOpen" class="rename-form" @submit.prevent="saveTitle">
        <label :for="titleFieldId" class="screen-reader-text">Section title</label>
        <textarea
          :id="titleFieldId"
          ref="titleField"
          v-model="draftTitle"
          rows="1"
          :readonly="savingTitle"
          :aria-invalid="invalidTitle || undefined"
          :aria-describedby="titleError || renameBlocked ? titleErrorId : undefined"
          @input="clearTitleError"
          @keydown.enter.exact.prevent="saveTitle"
        />
        <div
          v-if="titleError || renameBlocked"
          :id="titleErrorId"
          class="rename-error"
          role="alert"
        >
          <p v-if="renameBlocked === 'signIn'">Your session has expired.</p>
          <p v-else-if="renameBlocked === 'unavailable'">This section is unavailable.</p>
          <p v-else>{{ titleError }}</p>
          <a v-if="renameBlocked === 'signIn' && signInUrl" :href="signInUrl">Sign in</a>
        </div>
        <div class="rename-actions">
          <button type="submit" class="primary" :disabled="savingTitle || !!renameBlocked">
            Save
          </button>
          <button type="button" @click="cancelRename">Cancel</button>
        </div>
      </form>
      <p class="screen-reader-text" role="status" data-testid="section-rename-announcement">
        {{ renameAnnouncement }}
      </p>
      <p v-if="!unavailable" class="section-metadata">
        <template v-if="duration">
          <span aria-hidden="true">{{ duration.clock }} · </span>
          <span class="screen-reader-text">Recording duration: {{ duration.words }}. </span>
        </template>
        <time :datetime="asset.createdAt">{{ formatDateTime(asset.createdAt) }}</time>
      </p>
    </div>
    <SectionAudioPlayer
      v-if="!unavailable && !empty"
      class="row-player"
      :audio-asset-id="asset.id"
      :frame-count="asset.frameCount"
      :section-title="sectionTitle"
    />
    <div
      v-if="canDownload || !renameBlocked"
      class="section-actions"
      @focusout="handleActionsFocusOut"
      @keydown.esc.stop="closeActions(true)"
    >
      <button
        ref="actions"
        type="button"
        :aria-label="`Actions for ${sectionTitle}`"
        :aria-expanded="actionsOpen"
        :aria-controls="actionsId"
        @click="actionsOpen = !actionsOpen"
      >
        <span aria-hidden="true">⋮</span>
      </button>
      <div v-show="actionsOpen" :id="actionsId" class="actions-popup">
        <button v-if="!renameBlocked" type="button" :disabled="renameOpen" @click="activateRename">
          Rename
        </button>
        <a
          v-if="canDownload"
          data-testid="audio-download"
          :href="projects.audioDownloadUrl(asset.id)"
          @click="activateDownload"
          @auxclick="activateDownload"
        >
          Download
        </a>
      </div>
    </div>
    <div v-if="(open && !unavailable) || message || buttonLabel" class="unfinished">
      <template v-if="open && !unavailable">
        <h3>Unfinished audio</h3>
        <p>
          This recording may still be running in another browser, or its page may have closed before
          it finished.{{ empty ? "" : " Audio secured so far is available to play." }}
        </p>
        <p v-if="!empty && lastActivity !== null">
          Last activity {{ formatDateTime(new Date(lastActivity).toISOString()) }}
        </p>
        <p v-if="!validCount" class="asset-error" role="alert">
          Could not load the frame count for this audio.
        </p>
        <p v-if="recent">
          Audio activity was recorded less than a minute ago. Check again before confirming that
          recording has ended.
        </p>
        <p v-else-if="validCount && !retryRead && !auth">
          Confirm only if you know recording has ended. This prevents any browser from adding more
          audio. Unsecured audio in another browser will not be included.
        </p>
      </template>
      <p v-if="message" class="asset-error" role="alert">{{ message }}</p>
      <a v-if="auth && signInUrl" :href="signInUrl">Sign in</a>
      <button
        v-if="buttonLabel"
        ref="action"
        type="button"
        :aria-disabled="busy || (!retryRead && !recent && !validCount)"
        @click="activate"
      >
        {{ buttonLabel }}
      </button>
    </div>
    <p role="status" class="seal-announcement">{{ announcement }}</p>
    <template v-if="!unavailable">
      <p v-if="metadataConflict" class="asset-error" role="alert">
        Some audio status information could not be loaded.
      </p>
      <p v-if="empty" class="empty-audio">No audio has been secured yet</p>
    </template>
  </li>
</template>

<style scoped>
.project-section {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 4.5rem 3rem;
  align-items: center;
  column-gap: 0.5rem;
  padding: 0.35rem 0.65rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
}
.section-heading {
  grid-area: 1 / 1;
  min-width: 0;
  padding-inline-start: 0.25rem;
}
.rename-form {
  display: grid;
  gap: 0.5rem;
  min-width: 0;
}
.rename-form textarea {
  width: 100%;
  min-height: 48px;
  padding: 0.25rem 0.4rem;
  field-sizing: content;
  resize: vertical;
  font-family: inherit;
}
.rename-form textarea[aria-invalid="true"] {
  border-color: var(--danger);
}
.rename-error {
  padding: 0.65rem 0.8rem;
  border-inline-start: 3px solid var(--danger);
  border-radius: 4px;
  background: var(--danger-surface);
  color: var(--danger);
}
.rename-error p {
  margin: 0;
  overflow-wrap: anywhere;
}
.rename-error a {
  display: inline-block;
  margin-top: 0.35rem;
}
.rename-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.rename-actions button {
  min-height: 48px;
}
.section-title {
  margin: 0;
  font-size: 1rem;
  overflow-wrap: anywhere;
}
.section-metadata {
  margin: 0.2rem 0 0;
  color: var(--muted);
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.screen-reader-text {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.row-player {
  display: contents;
}
.row-player :deep(.play-audio) {
  grid-area: 1 / 2;
  justify-self: stretch;
}
.row-player :deep(.playback-controls),
.unfinished,
.asset-error,
.empty-audio {
  grid-column: 1 / -1;
  margin-block: 0.5rem;
}
.section-actions {
  position: relative;
  grid-area: 1 / 3;
}
.section-actions > button {
  width: 100%;
  min-height: 48px;
  padding: 0;
  font-size: 1.35rem;
}
.actions-popup {
  position: absolute;
  z-index: 1;
  inset-block-start: calc(100% + 0.25rem);
  inset-inline-end: 0;
  min-width: 8rem;
  padding: 0.25rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--panel);
  box-shadow: var(--shadow);
}
.actions-popup a,
.actions-popup button {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding-inline: 0.75rem;
  border-radius: 4px;
  color: var(--accent-dark);
  text-decoration: none;
}
.actions-popup button {
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
}
.actions-popup a:hover,
.actions-popup a:focus-visible,
.actions-popup button:hover:enabled,
.actions-popup button:focus-visible {
  background: var(--surface-subtle);
}
.unfinished {
  padding: 0.75rem;
  border: 1px solid var(--line);
  border-radius: 6px;
  margin-bottom: 0.5rem;
  overflow-wrap: anywhere;
}
.unfinished h3 {
  margin-top: 0;
}
.unfinished p:last-child {
  margin-bottom: 0;
}
.asset-error {
  padding: 0.6rem 0.75rem;
  border-inline-start: 4px solid var(--danger);
  background: var(--danger-surface);
  color: var(--danger);
}
.seal-announcement {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
