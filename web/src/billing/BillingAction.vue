<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { billingKey } from "./billing.ts";

const props = withDefaults(defineProps<{ action?: "checkout" | "portal" }>(), {
  action: "checkout",
});
const billing = inject(billingKey, null);
const failure = ref<{ message: string; details?: string }>();
const available = computed(() =>
  props.action === "checkout"
    ? billing?.capability.value?.canUpgrade
    : billing?.capability.value?.canManageSubscription,
);

async function open() {
  failure.value = undefined;
  failure.value = await billing?.open(props.action);
}
</script>

<template>
  <div
    v-if="available || failure"
    class="billing-action"
    :class="{ 'pro-offer': action === 'checkout' }"
  >
    <template v-if="action === 'checkout'">
      <p class="pro-offer-title"><strong>More room to record</strong></p>
      <p class="pro-offer-copy">Record longer and keep more audio with Pro.</p>
    </template>
    <button
      v-if="available"
      type="button"
      :class="{ primary: action === 'checkout' }"
      :disabled="billing?.busy.value"
      @click="open"
    >
      {{ action === "checkout" ? "Get Pro" : "Manage" }}
    </button>
    <slot name="feedback" />
    <div v-if="failure" role="status">
      <p>{{ failure.message }}</p>
      <label v-if="failure.details" class="billing-support">
        Support details
        <input type="text" readonly :value="failure.details" />
      </label>
    </div>
  </div>
</template>

<style scoped>
.billing-action {
  margin-block: 0.75rem;
}
.pro-offer {
  width: 100%;
  padding: 1rem;
  border: 1px solid var(--control-border);
  border-radius: 0.5rem;
  background: var(--surface-subtle);
}
.pro-offer-title {
  margin-bottom: 0.25rem;
}
.pro-offer-copy {
  margin-bottom: 0.75rem;
}
.pro-offer [role="status"],
.pro-offer :slotted([role="status"]) {
  margin-top: 0.75rem;
}
.billing-support {
  display: grid;
  gap: 0.25rem;
  max-width: 32rem;
}
</style>
