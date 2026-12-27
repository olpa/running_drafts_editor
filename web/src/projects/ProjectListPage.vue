<script setup lang="ts">
import BillingAction from "../billing/BillingAction.vue";
import { storageLevel, useUsage } from "../usage/usage.ts";
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { describeProjectList } from "./project-list-presentation.ts";
import { useProjects } from "./projects.ts";

defineEmits<{ newRecording: [] }>();

const projects = useProjects();
const route = useRoute();
const rows = computed(() => {
  const list = projects.list.value;
  return list.kind === "ready" ? describeProjectList(list.value) : [];
});
const empty = computed(() => projects.list.value.kind === "ready" && rows.value.length === 0);
const usage = useUsage(true);
const storageFull = computed(() => storageLevel(usage?.snapshot.value) === "full");
</script>

<template>
  <section data-testid="project-list-page" aria-labelledby="projects-title">
    <h1 id="projects-title" tabindex="-1">Projects</h1>
    <BillingAction />
    <div v-if="empty" class="projects-empty" data-testid="projects-empty">
      <h2>No projects yet</h2>
      <p>Your first recording creates a project. You can add related recordings to it later.</p>
    </div>
    <button
      type="button"
      class="primary"
      data-testid="new-recording"
      :disabled="storageFull"
      @click="$emit('newRecording')"
    >
      New recording
    </button>
    <div v-if="projects.list.value.kind === 'loading'" class="route-skeleton" aria-hidden="true">
      <span></span><span></span><span></span>
    </div>
    <p
      v-if="projects.list.value.kind === 'loading' && projects.list.value.slow"
      data-testid="project-route-status"
      role="status"
    >
      Loading Projects…
    </p>
    <div v-else-if="projects.list.value.kind === 'failure'" role="alert">
      <p>Projects could not be loaded.</p>
      <button type="button" @click="projects.loadList()">Retry Projects</button>
    </div>
    <ol v-else-if="rows.length > 0" class="project-list" data-testid="project-list">
      <li
        v-for="{ project, duration, updated } in rows"
        :key="project.id"
        data-testid="project-list-item"
        :data-project-id="project.id"
      >
        <RouterLink
          :to="{
            name: 'project-detail',
            params: { projectId: project.id },
            query: route.query,
            hash: route.hash,
          }"
        >
          {{ project.title }}
        </RouterLink>
        <p class="project-metadata">
          <span data-testid="project-recording-duration">
            <template v-if="duration">
              <span aria-hidden="true">{{ duration.clock }}</span>
              <span class="screen-reader-text">Total recording duration: {{ duration.words }}</span>
            </template>
            <template v-else>No recordings yet</template>
          </span>
          <span aria-hidden="true"> · </span>
          <time :datetime="project.updatedAt" :title="updated.exact">
            <span aria-hidden="true">{{ updated.short }}</span>
            <span class="screen-reader-text">Updated {{ updated.exact }}</span>
          </time>
        </p>
      </li>
    </ol>
    <button
      v-if="projects.list.value.kind === 'ready' && projects.list.value.value.length > 0"
      type="button"
      class="primary"
      data-testid="new-recording-after-list"
      :disabled="storageFull"
      @click="$emit('newRecording')"
    >
      New recording
    </button>
  </section>
</template>

<style scoped>
h1 {
  margin-bottom: 0.75rem;
  overflow-wrap: anywhere;
}
.projects-empty {
  margin-block: 1.25rem 1rem;
}
.projects-empty p {
  margin-bottom: 0;
}
.project-list {
  display: grid;
  gap: 0.75rem;
  padding: 0;
  list-style: none;
}
.project-list > li {
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
}
.project-list a {
  color: var(--accent-dark);
  overflow-wrap: anywhere;
}
.project-metadata {
  margin: 0.2rem 0 0;
  overflow-wrap: anywhere;
  color: var(--muted);
  font-size: 0.85rem;
}
.screen-reader-text {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.route-skeleton {
  display: grid;
  gap: 0.75rem;
}
.route-skeleton span {
  height: 3.5rem;
  border-radius: 8px;
  background: var(--surface-subtle);
}
</style>
