<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { RouterLink, RouterView, useRoute, useRouter } from "vue-router";
import { useProjects } from "../projects/projects.ts";
import { useLeaveGuard } from "../recording/leave-guard.ts";
import AllowanceStatus from "../recording/AllowanceStatus.vue";
import CaptureModal from "../recording/CaptureModal.vue";
import { useApplicationCapture } from "../recording/application-capture.ts";
import FirstRunPage from "../session/FirstRunPage.vue";
import { useSession } from "../session/session.ts";

const session = useSession();
const recording = useApplicationCapture();
const projects = useProjects();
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
const projectNotFound = computed(
  () => route.name === "project-detail" && projects.detail.value.kind === "notFound",
);
const modalOpen = ref(false);
const discarded = ref(false);
const captureAnnouncement = ref("");
const removeNavigationGuard = router.beforeEach(() => !modalOpen.value);
onBeforeUnmount(removeNavigationGuard);
const targetProjectId = ref<string | undefined>();

function openCapture(projectId?: string): void {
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
    <AllowanceStatus v-if="route.name !== 'account' && !projectNotFound" />
    <div :data-testid="route.name === 'account' ? undefined : 'projects-workspace'">
      <RouterView v-slot="{ Component }">
        <component :is="Component" @record-more="openCapture" @new-recording="openCapture()" />
      </RouterView>
    </div>
  </main>
  <FirstRunPage v-else />
  <CaptureModal
    v-if="modalOpen"
    :discarded="discarded"
    auto-close
    @close="closeCapture"
    @discard="discardPending"
  />
</template>

<style scoped>
.read-only-notice {
  margin-bottom: 1rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #edf2eb;
}
</style>
