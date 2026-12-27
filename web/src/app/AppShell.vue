<script setup lang="ts">
import BillingAction from "../billing/BillingAction.vue";
import StorageStatus from "../usage/StorageStatus.vue";
import { RouterView, useRoute } from "vue-router";

const route = useRoute();
</script>

<template>
  <div class="account-feedback-layer">
    <StorageStatus :hide-refresh="route.name === 'account'">
      <BillingAction />
    </StorageStatus>
  </div>
  <RouterView />
</template>

<style scoped>
.account-feedback-layer[inert] {
  visibility: hidden;
}
</style>
