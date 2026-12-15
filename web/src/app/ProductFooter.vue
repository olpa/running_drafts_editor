<script setup lang="ts">
import { policyLinks } from "./policy-links.ts";
</script>

<template>
  <footer>
    <div class="product-status">
      <p>
        Running Drafts is a work in progress. Sharing recordings directly with AI agents is coming
        soon. For now, download the recordings from Projects and feed them to the tools of your
        choice.
      </p>
    </div>
    <div v-if="policyLinks.length" class="legal-footer">
      <p class="footer-brand">Running Drafts</p>
      <nav aria-label="Legal">
        <ul>
          <li v-for="policy in policyLinks" :key="policy.href">
            <a :href="policy.href">{{ policy.label }}</a>
          </li>
        </ul>
      </nav>
      <a href="mailto:info@handsfree.vc">info@handsfree.vc</a>
    </div>
  </footer>
</template>

<style scoped>
.product-status,
.legal-footer {
  padding-block: 1.5rem;
  border-top: 1px solid var(--line);
}
.product-status p {
  margin: 0;
}
.footer-brand {
  margin: 0 0 0.5rem;
  font-weight: 600;
}
.legal-footer ul {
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
