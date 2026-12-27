<script setup lang="ts">
import { inject, ref } from "vue";
import { useUsage } from "../usage/usage.ts";
import { billingKey } from "./billing.ts";

const billing = inject(billingKey, null);
const usage = useUsage(true);
const refreshing = ref(false);
const failed = ref(false);

async function refresh() {
  if (!usage || refreshing.value) return;
  refreshing.value = true;
  failed.value = false;
  try {
    const [billingRefreshed] = await Promise.all([
      billing?.refresh() ?? true,
      usage.refresh({ supersedePending: true }),
    ]);
    failed.value = !billingRefreshed || usage.status.value !== "ready";
  } finally {
    refreshing.value = false;
  }
}
</script>

<template>
  <div v-if="usage">
    <button type="button" :disabled="refreshing" @click="refresh">Refresh plan and limits</button>
    <p v-if="failed" role="status">Couldn’t refresh plan and limits. Try again.</p>
  </div>
</template>
