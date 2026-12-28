<script setup lang="ts">
import { computed } from "vue";
import { useSession } from "./session.ts";

const session = useSession();
const current = computed(() => {
  const state = session.state.value;
  return state.status === "signedIn" ? state.session : null;
});
const identity = computed(() => {
  if (!current.value) return "";
  const { account, profile } = current.value;
  return profile.displayName ?? profile.email ?? `Account ${account.id.slice(0, 8)}`;
});
const secondaryEmail = computed(() => {
  const email = current.value?.profile.email;
  return email && email !== identity.value ? email : null;
});
</script>

<template>
  <section v-if="current" class="authentication" data-testid="authentication" aria-live="polite">
    <div class="identity">
      <p>{{ identity }}</p>
      <p v-if="secondaryEmail" class="email">{{ secondaryEmail }}</p>
    </div>
    <button type="button" @click="session.logout()">Log out</button>
  </section>
</template>

<style scoped>
.authentication {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 1rem;
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-subtle);
}
.authentication p {
  margin: 0;
}
.identity {
  flex: 1 1 16rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.email {
  color: var(--muted);
}
</style>
