<script setup lang="ts">
import { computed, ref } from "vue";
import { formatStorageBytes } from "./format-storage.ts";
import { storageLevel, useUsage } from "./usage.ts";

const usage = useUsage(true);
const snapshot = computed(() => usage?.snapshot.value ?? null);

const rechecking = ref(false);
async function recheck(): Promise<void> {
  rechecking.value = true;
  try {
    await usage?.refresh({ supersedePending: true });
  } finally {
    rechecking.value = false;
  }
}

function duration(value: number): string {
  const minutes = value / 60_000;
  if (minutes < 60) {
    const rounded = Math.round(minutes);
    return `${rounded} ${rounded === 1 ? "minute" : "minutes"}`;
  }
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hours`;
}
</script>

<template>
  <section
    v-if="usage"
    class="usage-summary"
    data-testid="usage-summary"
    aria-labelledby="usage-summary-title"
    aria-live="polite"
  >
    <h3 id="usage-summary-title">Usage</h3>
    <p v-if="usage.status.value === 'loading' && !snapshot">Loading usage…</p>
    <p v-else-if="usage.problem.value && !snapshot" role="status">{{ usage.problem.value }}</p>
    <dl v-if="snapshot">
      <div>
        <dt>Plan</dt>
        <dd>{{ snapshot.plan === "free" ? "Free" : "Pro" }}</dd>
      </div>
      <div>
        <dt>Stored audio</dt>
        <dd>
          <p>
            {{
              formatStorageBytes(
                Math.max(0, snapshot.audioStorage.limitBytes - snapshot.audioStorage.usedBytes),
              )
            }}
            remaining
          </p>
          <progress
            aria-label="Stored audio"
            :data-storage-level="storageLevel(snapshot)"
            :value="Math.min(snapshot.audioStorage.usedBytes, snapshot.audioStorage.limitBytes)"
            :max="Math.max(1, snapshot.audioStorage.limitBytes)"
          />
          <details>
            <summary>Storage details</summary>
            <p>{{ snapshot.audioStorage.usedBytes }} bytes used</p>
            <p>Soft limit {{ snapshot.audioStorage.warningAtBytes }} bytes</p>
            <p>Hard limit {{ snapshot.audioStorage.limitBytes }} bytes</p>
          </details>
        </dd>
      </div>
      <div v-if="snapshot.audioStorage.grantedBytes > 0">
        <dt>Storage grants</dt>
        <dd>{{ formatStorageBytes(snapshot.audioStorage.grantedBytes) }}</dd>
      </div>
      <div>
        <dt>Recording duration</dt>
        <dd>
          Up to {{ duration(snapshot.audioAssetDuration.limitMs) }} per recording.
          <details>
            <summary>Duration details</summary>
            <p>Warning threshold {{ snapshot.audioAssetDuration.warningAtMs }} milliseconds</p>
            <p>Hard limit {{ snapshot.audioAssetDuration.limitMs }} milliseconds</p>
          </details>
        </dd>
      </div>
      <div v-if="snapshot.audioAssetDuration.grantedMs > 0">
        <dt>Duration grants</dt>
        <dd>{{ duration(snapshot.audioAssetDuration.grantedMs) }}</dd>
      </div>
    </dl>
    <p v-if="snapshot && usage.problem.value" class="usage-refresh-problem" role="status">
      {{ usage.problem.value }} Showing the last available values.
    </p>
    <button
      v-if="storageLevel(snapshot) === 'available' || !snapshot"
      type="button"
      :disabled="rechecking || usage.status.value === 'loading'"
      @click="recheck"
    >
      {{ rechecking ? "Rechecking storage…" : "Recheck storage" }}
    </button>
  </section>
</template>

<style scoped>
.usage-summary {
  margin-bottom: 1rem;
}
.usage-summary h3 {
  margin-bottom: 0.6rem;
  font-size: 1rem;
}
.usage-summary dl {
  display: grid;
  gap: 0.6rem;
  margin: 0;
}
.usage-summary dl > div {
  display: grid;
  grid-template-columns: minmax(7rem, 10rem) 1fr;
  gap: 0.75rem;
}
.usage-summary dt {
  color: var(--muted);
}
.usage-summary dd {
  margin: 0;
}
progress[data-storage-level="soft"] {
  accent-color: var(--warning-indicator);
}
progress[data-storage-level="full"] {
  accent-color: var(--danger-indicator);
}
.usage-refresh-problem {
  margin: 0.6rem 0 0;
  color: var(--warning);
}
@media (max-width: 560px) {
  .usage-summary dl > div {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
