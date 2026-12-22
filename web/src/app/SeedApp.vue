<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import { useProjects } from "../projects/projects.ts";
import { useLeaveGuard } from "../recording/leave-guard.ts";
import { storageLevel, useUsage } from "../usage/usage.ts";
import { modalFocus as vModalFocus } from "../recording/modal-focus.ts";
import CaptureModal from "../recording/CaptureModal.vue";
import { useApplicationCapture } from "../recording/application-capture.ts";
import FirstRunPage from "../session/FirstRunPage.vue";
import { useSession } from "../session/session.ts";

const session = useSession();
const recording = useApplicationCapture();
const projects = useProjects();
const usage = useUsage();
const storage = computed(() => storageLevel(usage?.snapshot.value));
const route = useRoute();
const router = useRouter();
useLeaveGuard(recording);

const signedIn = computed(() => session.state.value.status === "signedIn");
const readOnly = computed(() => {
  const state = session.state.value;
  return state.status === "signedIn" && !state.session.termsAcceptance;
});
const accountLocation = computed(() => ({
  name: "account",
  query: route.query,
  hash: route.hash,
}));
const modalOpen = ref(false);
watch(
  [modalOpen, () => recording.snapshot.value.sections.at(-1)?.completion],
  ([open, completion], [wasOpen, previousCompletion]) => {
    if (
      !open &&
      signedIn.value &&
      (wasOpen || (completion === "succeeded" && previousCompletion !== completion))
    ) {
      void usage?.refresh({ supersedePending: true });
    }
  },
  { flush: "post" },
);
const discarded = ref(false);
const captureAnnouncement = ref("");
const removeNavigationGuard = router.beforeEach(() => !modalOpen.value);
onBeforeUnmount(removeNavigationGuard);
const targetProjectId = ref<string | undefined>();

const startPrompt = ref<{ projectId: string | undefined } | null>(null);
watch(signedIn, (authenticated) => {
  if (!authenticated) startPrompt.value = null;
});

function openCapture(projectId?: string): void {
  if (readOnly.value || storage.value === "soft") {
    startPrompt.value = { projectId };
    return;
  }
  startCapture(projectId);
}

function confirmStart(): void {
  const request = startPrompt.value;
  startPrompt.value = null;
  if (request) startCapture(request.projectId);
}

function startCapture(projectId?: string): void {
  if (storage.value === "full" && !readOnly.value) return;
  if (!session.authorizeWrite() || !recording.prepare(projectId)) return;
  targetProjectId.value = projectId;
  discarded.value = false;
  captureAnnouncement.value = "";
  modalOpen.value = true;
  recording.start();
}

async function closeCapture(): Promise<void> {
  const projectId = recording.snapshot.value.project?.id ?? targetProjectId.value;
  if (recording.snapshot.value.starting && !recording.cancelStartup()) return;
  const completed = recording.snapshot.value.sections.at(-1)?.completion === "succeeded";
  if (!recording.release()) return;
  modalOpen.value = false;
  discarded.value = false;
  targetProjectId.value = undefined;
  if (projectId && route.params.projectId !== projectId) {
    await router.push({
      name: "project-detail",
      params: { projectId },
      query: route.query,
      hash: route.hash,
    });
  } else if (projectId) {
    await projects.loadProject(projectId);
  }
  await nextTick();
  if (completed && signedIn.value && !modalOpen.value)
    captureAnnouncement.value = "Recording complete.";
}

function discardPending(confirmation: string): void {
  if (!globalThis.confirm(confirmation)) return;
  targetProjectId.value = recording.ownsCurrentSession.value
    ? (recording.snapshot.value.project?.id ?? targetProjectId.value)
    : undefined;
  if (recording.discardPending()) discarded.value = true;
}

let shownTermsPrompt = session.termsPrompt.value;
watch(
  [session.termsPrompt, recording.focused, signedIn],
  ([prompt, focused, authenticated]) => {
    if (!authenticated || !readOnly.value) {
      shownTermsPrompt = prompt;
      return;
    }
    if (prompt === shownTermsPrompt || focused) return;
    shownTermsPrompt = prompt;
    if (recording.hasRetainedWork.value) return;
    if (modalOpen.value) {
      if (!recording.release()) return;
      modalOpen.value = false;
      discarded.value = false;
      targetProjectId.value = undefined;
    }
    if (route.name !== "account") void router.push(accountLocation.value);
  },
  { flush: "post" },
);

// When a Session expires during Capture, retained audio keeps the dialog open.
// In-dialog sign-in or a Session recheck is intentionally deferred.
watch([signedIn, recording.hasRetainedWork], ([authenticated, retained]) => {
  if (!authenticated && !retained && modalOpen.value && !discarded.value) {
    modalOpen.value = false;
    recording.release();
  }
});
</script>

<template>
  <main v-if="signedIn">
    <p class="visually-hidden" data-testid="capture-announcement" role="status">
      {{ captureAnnouncement }}
    </p>
    <p v-if="readOnly && route.name !== 'account'" class="read-only-notice">
      <strong>Read-only access.</strong> To edit Projects or record, accept the Terms of Service in
      <RouterLink :to="accountLocation">Account</RouterLink>.
    </p>
    <div :data-testid="route.name === 'account' ? undefined : 'projects-workspace'">
      <RouterView v-slot="{ Component }">
        <component :is="Component" @record-more="openCapture" @new-recording="openCapture()" />
      </RouterView>
    </div>
  </main>
  <main v-else-if="session.state.value.status === 'loading'">
    <p role="status">Checking your session…</p>
  </main>
  <FirstRunPage v-else />
  <div v-if="startPrompt" v-modal-focus class="start-prompt" @keydown.esc="startPrompt = null">
    <section role="dialog" aria-modal="true" aria-labelledby="start-prompt-title" tabindex="-1">
      <h2 id="start-prompt-title">
        {{ readOnly ? "Accept the Terms of Service to record" : "Storage soft limit reached" }}
      </h2>
      <p v-if="readOnly">Accept the Terms in Account, then start your recording.</p>
      <p v-else-if="storage === 'full'">Free up storage before starting a new recording.</p>
      <p v-else>Recording may stop when storage is full.</p>
      <button type="button" @click="startPrompt = null">Cancel</button>
      <button
        type="button"
        class="primary"
        :disabled="!readOnly && storage === 'full'"
        @click="confirmStart"
      >
        {{ readOnly ? "Go to Account" : "Start anyway" }}
      </button>
    </section>
  </div>
  <CaptureModal
    v-if="modalOpen"
    :discarded="discarded"
    auto-close
    @close="closeCapture"
    @discard="discardPending"
  />
</template>

<style scoped>
.start-prompt {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(0 0 0 / 45%);
}
.start-prompt section {
  max-width: 32rem;
  padding: 1.5rem;
  border-radius: 12px;
  background: var(--panel);
}
.start-prompt button + button {
  margin-left: 0.5rem;
}
.read-only-notice {
  margin-bottom: 1rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-subtle);
}
</style>
