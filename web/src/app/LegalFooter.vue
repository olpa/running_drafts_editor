<script setup lang="ts">
import { policyLinks } from "./policy-links.ts";
</script>

<template>
  <footer v-if="policyLinks.length" class="legal-footer">
    <p class="footer-brand">Running Drafts</p>
    <nav aria-label="Legal">
      <ul>
        <li v-for="policy in policyLinks" :key="policy.href">
          <a :href="policy.href">{{ policy.label }}</a>
        </li>
      </ul>
    </nav>
    <a href="mailto:info@handsfree.vc">info@handsfree.vc</a>
  </footer>
</template>

<style scoped>
.legal-footer {
  margin-inline: auto;
  width: 100%;
  padding-block: 1.5rem;
  border-top: 1px solid var(--line);
}
.footer-brand {
  margin: 0 0 0.5rem;
  font-weight: 600;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
a {
  display: inline-block;
  padding-block: 0.25rem;
  color: var(--accent-dark);
}
</style>
