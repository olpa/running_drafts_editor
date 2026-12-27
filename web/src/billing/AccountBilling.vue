<script setup lang="ts">
import { inject } from "vue";
import BillingAction from "./BillingAction.vue";
import { billingKey } from "./billing.ts";

const billing = inject(billingKey, null);
</script>

<template>
  <div v-if="billing">
    <BillingAction />
    <BillingAction action="portal" />
  </div>
</template>
