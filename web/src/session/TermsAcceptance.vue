<script setup lang="ts">
import { computed, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { termsUrl } from "../app/policy-links.ts";
import { formatDateTime } from "../shared/format.ts";
import { useSession } from "./session.ts";

const session = useSession();
const route = useRoute();
const checked = ref(false);
const submission = ref<"idle" | "saving" | "saved" | "error">("idle");
const acceptance = computed(() => {
  const state = session.state.value;
  return state.status === "signedIn" ? state.session.termsAcceptance : null;
});

async function submit(): Promise<void> {
  if (!checked.value || submission.value === "saving" || acceptance.value) return;
  submission.value = "saving";
  try {
    submission.value = (await session.acceptTerms()) ? "saved" : "idle";
  } catch {
    checked.value = false;
    submission.value = "error";
  }
}
</script>

<template>
  <section class="terms" aria-labelledby="account-terms-title">
    <h2 id="account-terms-title">Terms of Service</h2>
    <p v-if="termsUrl"><a :href="termsUrl">Read the Terms of Service</a></p>
    <p v-if="acceptance">
      Terms dated <time :datetime="acceptance.termsDate">{{ acceptance.termsDate }}</time>
      accepted on
      <time :datetime="acceptance.acceptedAt">{{ formatDateTime(acceptance.acceptedAt) }}</time
      >.
    </p>
    <template v-else>
      <p>
        No acceptance recorded. You can browse, play, and download recordings. Editing and recording
        require acceptance.
      </p>
      <form v-if="termsUrl" @submit.prevent="submit">
        <label>
          <input v-model="checked" type="checkbox" :disabled="submission === 'saving'" />
          I accept the Terms of Service
        </label>
        <button type="submit" :disabled="!checked || submission === 'saving'">Accept Terms</button>
      </form>
    </template>
    <p v-if="submission === 'saving' || submission === 'saved'" role="status">
      <template v-if="submission === 'saving'">
        <span class="spinner" aria-hidden="true"></span>
        Saving acceptance…
      </template>
      <template v-else>Terms accepted. You can now edit and record.</template>
    </p>
    <p v-if="submission === 'error'" role="alert">
      Could not save your acceptance. Check the box and try again.
    </p>
    <p>
      <RouterLink :to="{ name: 'projects', query: route.query, hash: route.hash }">
        Go to Projects
      </RouterLink>
    </p>
  </section>
</template>

<style scoped>
.terms {
  margin-bottom: 1rem;
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: 8px;
}
form {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
}
.spinner {
  display: inline-block;
  width: 0.85em;
  height: 0.85em;
  margin-right: 0.25em;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spinner {
    animation: none;
  }
}
</style>
