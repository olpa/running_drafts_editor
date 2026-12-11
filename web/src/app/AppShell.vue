<script setup lang="ts">
import StorageStatus from "../usage/StorageStatus.vue";
import CaptureAlerts from "../alerts/CaptureAlerts.vue";
import CaptureVisibilityWarnings from "../recording/CaptureVisibilityWarnings.vue";
import AllowanceFeedback from "../alerts/AllowanceFeedback.vue";
import { RouterView } from "vue-router";
</script>

<template>
  <div class="global-feedback-layer">
    <CaptureAlerts />
    <CaptureVisibilityWarnings />
    <StorageStatus />
    <AllowanceFeedback />
  </div>
  <RouterView />
</template>

<style scoped>
.global-feedback-layer[inert] {
  visibility: hidden;
}
</style>
