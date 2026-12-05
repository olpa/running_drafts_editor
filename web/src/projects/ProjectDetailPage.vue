<script setup lang="ts">
import { computed, ref, useTemplateRef, watchEffect } from "vue";
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  RouterLink,
  useRoute,
  useRouter,
} from "vue-router";
import { modalFocus as vModalFocus } from "../recording/modal-focus.ts";
import { useSession } from "../session/session.ts";
import { ApiError, isTermsAcceptanceRequired } from "../shared/http.ts";
import { useProjects } from "./projects.ts";
import ProjectSectionCard from "./ProjectSectionCard.vue";

const props = defineProps<{ projectId: string }>();
defineEmits<{ recordMore: [projectId: string] }>();

const projects = useProjects();
const session = useSession();
const route = useRoute();
const router = useRouter();
const deletionOpen = ref(false);
const deleting = ref(false);
const deleteError = ref<ApiError | "unconfirmed" | null>(null);
const deleteAction = useTemplateRef("deleteAction");
const signInUrl = computed(() => projects.signInUrl());
const sessionExpired = computed(
  () => deleteError.value instanceof ApiError && deleteError.value.status === 401,
);

function openDeletion(): void {
  if (!projects.authorizeWrite()) return;
  deleteAction.value?.focus({ preventScroll: true });
  deleteError.value = null;
  deletionOpen.value = true;
}

function dismissDeletion(): void {
  if (!deleting.value) deletionOpen.value = false;
}

onBeforeRouteLeave(() => !deleting.value);
onBeforeRouteUpdate(() => {
  if (deleting.value) return false;
  dismissDeletion();
  return true;
});

async function confirmDeletion(): Promise<void> {
  if (deleting.value || deleteError.value === "unconfirmed") return;
  if (!projects.authorizeWrite()) return;
  deleting.value = true;
  deleteError.value = null;
  const reportTermsRejection = session.termsRejectionHandler();
  let deleted: boolean;
  try {
    deleted = await projects.deleteProject(props.projectId);
  } catch (error) {
    if (isTermsAcceptanceRequired(error)) {
      deleting.value = false;
      deletionOpen.value = false;
      reportTermsRejection(error);
    } else {
      deleteError.value = error instanceof ApiError ? error : "unconfirmed";
    }
    return;
  } finally {
    deleting.value = false;
  }
  if (deleted) {
    deletionOpen.value = false;
    await router.replace(projectsLocation.value);
  }
}
const projectsLocation = computed(() => ({
  name: "projects",
  query: route.query,
  hash: route.hash,
}));

const detail = projects.detail;
const heading = computed(() => {
  switch (detail.value.kind) {
    case "ready":
      return detail.value.value.title;
    case "notFound":
      return "Project not found";
    case "failure":
      return "Project could not be loaded";
    default:
      return "Project";
  }
});

watchEffect(() => {
  const state = detail.value;
  globalThis.document.title =
    state.kind === "ready" || state.kind === "notFound"
      ? `${heading.value} — Running Drafts`
      : "Running Drafts";
});
</script>

<template>
  <section
    class="project-detail-page"
    data-testid="project-detail-page"
    aria-labelledby="project-detail-title"
  >
    <article
      :data-testid="
        detail.kind === 'ready'
          ? 'project-detail'
          : detail.kind === 'notFound'
            ? 'project-not-found'
            : undefined
      "
      :data-project-id="detail.kind === 'ready' ? detail.value.id : undefined"
    >
      <RouterLink v-if="detail.kind === 'ready'" class="back-link" :to="projectsLocation">
        <span aria-hidden="true">«</span>
        Back to all projects
      </RouterLink>
      <h1 id="project-detail-title" tabindex="-1">{{ heading }}</h1>
      <template v-if="detail.kind === 'loading'">
        <div class="route-skeleton" aria-hidden="true"><span></span><span></span></div>
        <p v-if="detail.slow" role="status">Loading Project…</p>
      </template>
      <template v-else-if="detail.kind === 'notFound'">
        <p>This Project is unavailable.</p>
        <RouterLink class="back-link" :to="projectsLocation">
          <span aria-hidden="true">«</span>
          Back to all projects
        </RouterLink>
      </template>
      <div v-else-if="detail.kind === 'failure'" role="alert">
        <button type="button" @click="projects.loadProject(props.projectId)">Retry Project</button>
        <RouterLink class="back-link" :to="projectsLocation">
          <span aria-hidden="true">«</span>
          Back to all projects
        </RouterLink>
      </div>
      <template v-else-if="detail.kind === 'ready'">
        <p v-if="detail.value.document.sections.length === 0" class="empty-sections">
          No recordings yet.
        </p>
        <ol v-else class="project-sections" aria-label="Project sections">
          <ProjectSectionCard
            v-for="section in detail.value.document.sections"
            :key="section.audioAsset.id"
            :section="section"
            :server-time="detail.value.serverTime"
          />
        </ol>
        <div class="record-more">
          <button
            type="button"
            class="primary"
            data-testid="record-more"
            aria-describedby="record-more-help"
            @click="$emit('recordMore', detail.value.id)"
          >
            Record more
          </button>
          <p id="record-more-help">Adds audio to this Project.</p>
        </div>
        <RouterLink class="back-link" :to="projectsLocation">
          <span aria-hidden="true">«</span>
          Back to all projects
        </RouterLink>
        <button
          ref="deleteAction"
          class="danger-action delete-project"
          type="button"
          @click="openDeletion"
        >
          Delete Project
        </button>
      </template>
    </article>
    <div
      v-if="deletionOpen"
      v-modal-focus="'.cancel-deletion'"
      class="delete-backdrop"
      @keydown.esc.prevent="dismissDeletion"
    >
      <section
        class="delete-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-project-title"
        aria-describedby="delete-project-description"
        tabindex="-1"
      >
        <h2 id="delete-project-title">Delete Project?</h2>
        <p id="delete-project-description">
          This permanently deletes the Project, including all its sections and saved audio.
        </p>
        <p v-if="deleting" role="status">Deleting Project…</p>
        <div v-if="deleteError" role="alert">
          <p v-if="deleteError === 'unconfirmed'">
            Couldn’t confirm deletion. Reload the page to check whether the Project is still
            available.
          </p>
          <template v-else-if="deleteError.status === 401">
            <p>Your session has expired.</p>
            <a v-if="signInUrl" :href="signInUrl">Sign in</a>
          </template>
          <template v-else>
            <p>Something went wrong.</p>
            <p v-if="deleteError.problem?.detail">{{ deleteError.problem.detail }}</p>
          </template>
        </div>
        <div class="delete-dialog-actions">
          <button
            class="cancel-deletion"
            type="button"
            :disabled="deleting"
            @click="dismissDeletion"
          >
            Cancel
          </button>
          <button
            class="danger-action"
            type="button"
            :disabled="deleting || deleteError === 'unconfirmed' || sessionExpired"
            @click="confirmDeletion"
          >
            Delete Project
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.project-detail-page {
  max-width: 48rem;
}
article[data-testid="project-detail"] {
  display: grid;
  gap: 1.25rem;
}
h1 {
  margin: 0;
  font-size: clamp(1.5rem, 4vw, 2rem);
  overflow-wrap: anywhere;
}
.back-link {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  gap: 0.5rem;
  min-height: 48px;
  padding: 0.5rem 0.9rem;
  border: 1px solid #aabfdb;
  border-radius: 6px;
  background: var(--panel);
  color: var(--accent-dark);
  font-weight: 650;
  text-decoration: none;
}
.back-link:hover {
  border-color: var(--accent-dark);
  background: #e8f1ff;
}
.back-link span {
  font-size: 1.25em;
  line-height: 1;
}
.record-more {
  padding-block: 1rem;
  border-block: 1px solid var(--line);
}
.record-more button {
  min-height: 48px;
}
#record-more-help,
.empty-sections {
  margin: 0.5rem 0 0;
  color: var(--muted);
}
.project-sections {
  display: grid;
  gap: 0.75rem;
  margin: 0.75rem 0 0;
  padding: 0;
  list-style: none;
}
.route-skeleton {
  display: grid;
  gap: 0.75rem;
}
.route-skeleton span {
  height: 5rem;
  border-radius: 8px;
  background: #eef2f7;
}
.delete-project {
  justify-self: start;
  margin-block-start: 4rem;
  min-height: 48px;
}
.delete-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(15 23 42 / 65%);
}
.delete-dialog {
  width: min(100%, 28rem);
  max-height: 100%;
  overflow: auto;
  padding: 1.25rem;
  border-radius: 8px;
  background: var(--panel);
}
.delete-dialog h2 {
  margin: 0;
}
.delete-dialog-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.75rem;
  margin-top: 1.25rem;
}
.delete-dialog-actions button {
  min-height: 48px;
}
.danger-action {
  color: #a32121;
  border-color: currentColor;
}
</style>
