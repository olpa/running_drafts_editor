<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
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
  if (!recording.prepare(projectId)) return;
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
