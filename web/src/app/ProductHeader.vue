<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";
import mark from "./running-drafts-mark.png";

defineProps<{ brandTo?: RouteLocationRaw | undefined }>();
</script>

<template>
  <header class="product-header">
    <strong>
      <component :is="brandTo ? RouterLink : 'span'" :to="brandTo" class="wordmark">
        <img :src="mark" alt="" width="24" height="24" />
        <span>Running Drafts</span>
      </component>
    </strong>
    <span v-if="$slots.default"><slot /></span>
    <slot name="navigation" />
  </header>
</template>

<style scoped>
.product-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}
strong {
  font-size: 1.25rem;
}
strong :deep(a) {
  color: inherit;
  text-decoration: none;
}
strong :deep(a:hover) {
  text-decoration: underline;
}
.wordmark {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}
.product-header > span {
  color: #4c6054;
  font-size: 0.875rem;
}
</style>
