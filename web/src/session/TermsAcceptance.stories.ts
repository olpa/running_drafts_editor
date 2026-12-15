import { defineComponent, provide } from "vue";
import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { createMemoryHistory, createRouter, routeLocationKey, routerKey } from "vue-router";
import type { AccountId } from "./gateway.ts";
import { resolveProvider } from "./providers.ts";
import { createSession, sessionKey } from "./session.ts";
import TermsAcceptance from "./TermsAcceptance.vue";

const meta = {
  title: "Account/Terms acceptance",
  component: TermsAcceptance,
} satisfies Meta<typeof TermsAcceptance>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RetryAfterFailure: Story = {
  render: () =>
    defineComponent({
      components: { TermsAcceptance },
      setup() {
        const router = createRouter({
          history: createMemoryHistory(),
          routes: [{ path: "/projects", name: "projects", component: { template: "<div />" } }],
        });
        provide(routerKey, router);
        provide(routeLocationKey, router.currentRoute.value);
        let attempts = 0;
        const session = createSession(
          {
            current: async () => ({
              account: { id: "00000000-0000-4000-8000-000000000001" as AccountId },
              provider: resolveProvider("google"),
              profile: {
                email: null,
                emailVerified: null,
                displayName: "Sample Account",
                givenName: null,
                familyName: null,
                pictureUrl: null,
                locale: null,
              },
              sessionExpiresAt: "2099-01-01T00:00:00Z",
              termsAcceptance: null,
            }),
            async acceptTerms() {
              await new Promise((resolve) => setTimeout(resolve, 700));
              if (++attempts === 1) throw new Error("Sample request failed");
              return { termsDate: "2026-12-05", acceptedAt: "2026-12-05T12:05:00Z" };
            },
            logout: async () => {
              throw new Error("This story does not support logout.");
            },
            loginUrl() {
              throw new Error("This story does not support sign-in.");
            },
          },
          {
            current: () => ({ path: "/account", search: "", href: "/account" }),
            navigate() {
              throw new Error("This story does not support navigation.");
            },
            replace() {
              throw new Error("This story does not support replacing the URL.");
            },
          },
        );
        provide(sessionKey, session);
        void session.bootstrap();
      },
      template: "<TermsAcceptance />",
    }),
};
