<script setup lang="ts">
import { computed } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { useProjects } from "../projects/projects.ts";
import { storageLevel, useUsage } from "../usage/usage.ts";
import { useSession } from "../session/session.ts";
import AccountMenu from "./AccountMenu.vue";
import ProductFooter from "./ProductFooter.vue";
import ProductHeader from "./ProductHeader.vue";
import SeedApp from "./SeedApp.vue";

const session = useSession();
const projects = useProjects();
const usage = useUsage(true);
const storage = computed(() => storageLevel(usage?.snapshot.value));
const route = useRoute();
const showNavigation = computed(
  () => route.name !== "project-detail" || projects.detail.value.kind !== "notFound",
);
</script>

<template>
  <div
    :class="{
      'private-app-shell':
        session.state.value.status === 'signedIn' || session.state.value.status === 'loading',
    }"
    :data-storage-level="storage"
  >
    <ProductHeader v-if="session.state.value.status === 'signedIn'">
      <template v-if="showNavigation" #brand>
        <RouterLink :to="{ name: 'projects', query: route.query, hash: route.hash }">
          Running Drafts
        </RouterLink>
      </template>
      <template v-if="showNavigation" #navigation>
        <AccountMenu />
      </template>
    </ProductHeader>
    <SeedApp />
    <ProductFooter v-if="session.state.value.status === 'signedIn'" />
  </div>
</template>

<style scoped>
.private-app-shell {
  display: grid;
  align-content: start;
  gap: 1.25rem;
  width: min(100%, 72rem);
  min-height: 100vh;
  margin-inline: auto;
  padding: clamp(1rem, 3vw, 2rem);
}
.private-app-shell[data-storage-level="soft"] {
  box-shadow: inset 0 4px #a16207;
}
.private-app-shell[data-storage-level="full"] {
  box-shadow: inset 0 4px #991b1b;
}
</style>
