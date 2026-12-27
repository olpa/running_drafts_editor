<script setup lang="ts">
import { computed, ref } from "vue";
import ProductFooter from "../app/ProductFooter.vue";
import ProductHeader from "../app/ProductHeader.vue";
import { termsUrl } from "../app/policy-links.ts";
import landingIntro from "./landing-intro.html?raw";
import recordingWorkflowDesktop from "./recording-workflow-desktop.png";
import recordingWorkflowMobile from "./recording-workflow-mobile.png";
import { AUTH_PROVIDERS } from "./providers.ts";
import appleSignInLogo from "./apple-sign-in-logo.png";
import googleSignInLogo from "./google-sign-in-logo.png";
import { useSession } from "./session.ts";

const session = useSession();
const acceptedTerms = ref(false);
const state = computed(() => session.state.value);
const [introduction, landingDetails] = landingIntro.split("<!-- audio-saving -->");
const [audioSaving, signInAndPlans] = landingDetails!.split("<!-- sign-in -->");
const [signInCopy, plans] = signInAndPlans!.split("<!-- plans -->");
</script>

<template>
  <div v-if="state.status !== 'signedIn'" class="landing">
    <ProductHeader class="brand">Early preview</ProductHeader>
    <main class="intro" aria-labelledby="landing-title">
      <!-- The markup is a bundled, product-owned static source. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="landing-copy" v-html="introduction"></div>
      <figure class="recording-workflow">
        <picture>
          <source media="(min-width: 64rem)" :srcset="recordingWorkflowDesktop" />
          <img
            :src="recordingWorkflowMobile"
            width="900"
            height="600"
            alt="Four panels show a person speaking into a clip-on mic connected to a pocketed phone, Running Drafts saving audio as they speak, an AI agent receiving saved audio through the Running Drafts API, and the person finishing the outline."
          />
        </picture>
        <figcaption>AI-generated</figcaption>
      </figure>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="landing-copy" v-html="audioSaving"></div>
      <div class="sign-in" data-testid="authentication">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="landing-copy" v-html="signInCopy"></div>
        <div aria-live="polite">
          <p v-if="state.status === 'loading'">Checking your session…</p>
          <template v-else>
            <p v-if="state.message !== 'Sign in to continue.'">{{ state.message }}</p>
            <p v-if="state.status === 'signedOut' && state.signInError">
              Error code: {{ state.signInError }}
            </p>
            <p v-if="state.referenceId">Request ID: {{ state.referenceId }}</p>
          </template>
        </div>
        <button v-if="state.status === 'failure'" class="primary" @click="session.bootstrap()">
          Try again
        </button>
        <template v-else-if="state.status === 'signedOut'">
          <template v-if="state.loginAllowed">
            <p v-if="termsUrl" class="signup-terms">
              <label>
                <input v-model="acceptedTerms" type="checkbox" />
                For new users: I accept the Terms of Service
              </label>
              <a :href="termsUrl">Read the Terms</a>
              <span>This applies to both sign-in options.</span>
            </p>
            <div class="sign-in-options" role="group" aria-label="Sign-in options">
              <button
                v-for="provider in AUTH_PROVIDERS"
                :key="provider.key"
                class="primary provider-sign-in"
                :aria-label="`Sign in with ${provider.displayName}`"
                @click="session.login(provider.key, Boolean(termsUrl && acceptedTerms))"
              >
                <img
                  :src="provider.key === 'apple' ? appleSignInLogo : googleSignInLogo"
                  width="26"
                  height="26"
                  alt=""
                />
                <span>Sign in with {{ provider.displayName }}</span>
              </button>
            </div>
          </template>
          <button v-if="state.logoutUnconfirmed" @click="session.logout()">Retry logout</button>
        </template>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div v-html="plans"></div>
    </main>
    <ProductFooter class="policies" />
  </div>
</template>

<style scoped>
.landing {
  min-height: 100vh;
  padding: clamp(1.25rem, 5vw, 4rem);
}
.brand,
.intro,
.policies {
  width: min(100%, 52rem);
  margin-inline: auto;
}
.intro {
  padding-block: clamp(2.75rem, 10vw, 7rem) 2.5rem;
}
.landing-copy :deep(h1) {
  max-width: 14ch;
  font-family: Georgia, serif;
  font-size: clamp(2.55rem, 7vw, 5.25rem);
  line-height: 1.04;
}
.landing-copy :deep(p) {
  max-width: 36rem;
  line-height: 1.55;
}
.landing-copy :deep(.summary) {
  margin-block: 1rem 1.5rem;
  font-size: clamp(1.125rem, 3vw, 1.5rem);
}
.recording-workflow {
  position: relative;
  margin: 1.5rem 0 1rem;
}
.recording-workflow img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 8px;
}
.recording-workflow figcaption {
  position: absolute;
  bottom: 0.45rem;
  left: 0.45rem;
  padding: 0.2rem 0.45rem;
  border-radius: 4px;
  background: var(--text);
  color: var(--accent-contrast);
  font-size: 0.7rem;
}
.sign-in {
  max-width: 36rem;
  margin-top: 1.5rem;
  padding: 1rem 1.25rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-subtle);
}
.sign-in-options {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
.provider-sign-in {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  inline-size: 15rem;
  max-inline-size: 100%;
}
.provider-sign-in span {
  white-space: nowrap;
}
.provider-sign-in img {
  flex: none;
  padding: 4px;
  border-radius: 4px;
  background: white;
}
.signup-terms {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 0.8rem;
}
button {
  min-height: 48px;
}
.landing :deep(a) {
  color: var(--accent);
  text-decoration: underline;
}
.landing :deep(:is(a, button, input):focus-visible) {
  outline: 3px solid var(--focus-ring);
  outline-offset: 4px;
}
.intro :deep(.plans) {
  max-width: 36rem;
  margin-top: 2rem;
  line-height: 1.55;
}
.intro :deep(.plan-list) {
  margin: 0;
  padding: 0;
  list-style: none;
}
.intro :deep(.plan) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  column-gap: 1rem;
  padding-block: 0.75rem;
  border-bottom: 1px solid var(--line);
}
.intro :deep(.plan p) {
  margin: 0;
}
.intro :deep(.plan a) {
  overflow-wrap: anywhere;
}
@media (min-width: 48rem) {
  .landing {
    padding-top: 2rem;
  }
  .intro {
    padding-top: 2rem;
  }
  .landing-copy :deep(h1) {
    max-width: none;
    font-size: 3.75rem;
  }
}
</style>
