<script setup lang="ts">
import { computed, watchEffect } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { useProjects } from "./projects.ts";
import ProjectSectionCard from "./ProjectSectionCard.vue";

const props = defineProps<{ projectId: string }>();
defineEmits<{ recordMore: [projectId: string] }>();

const projects = useProjects();
const route = useRoute();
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
      </template>
    </article>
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
</style>
