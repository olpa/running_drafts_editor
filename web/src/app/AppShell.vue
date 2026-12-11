<script setup lang="ts">
import StorageStatus from "../usage/StorageStatus.vue";
import { RouterView } from "vue-router";
</script>

<template>
  <div class="account-feedback-layer">
    <StorageStatus />
  </div>
  <RouterView />
</template>

<style scoped>
.account-feedback-layer[inert] {
  visibility: hidden;
}
</style>
