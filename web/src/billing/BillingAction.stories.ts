import type { Meta, StoryObj } from "@storybook/vue3-vite";
import { h, onBeforeUnmount, provide, ref } from "vue";
import type { AccountId } from "../session/gateway.ts";
import { ApiError } from "../shared/http.ts";
import BillingAction from "./BillingAction.vue";
import { billingKey, createBilling } from "./billing.ts";

const meta = {
  title: "Account/Billing",
  component: BillingAction,
} satisfies Meta<typeof BillingAction>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CheckoutRetry: Story = {
  render: () => ({
    setup() {
      const destination = ref("");
      let attempts = 0;
      const billing = createBilling(
        {
          current: async () => ({ canUpgrade: true, canManageSubscription: false }),
          async createSession(action) {
            if (action !== "checkout") throw new Error("Unexpected billing action");
            if (++attempts === 1) {
              throw new ApiError("POST", "/me/billing/checkout", 503, {
                referenceId: "example-request-123",
              });
            }
            return { url: "https://checkout.example.test/session" };
          },
        },
        (url) => {
          destination.value = url;
        },
      );
      provide(billingKey, billing);
      billing.setAccount("billing-story-account" as AccountId);
      onBeforeUnmount(() => billing.setAccount(null));

      return () =>
        h("div", [h(BillingAction), destination.value ? h("p", "Checkout would now open.") : null]);
    },
  }),
};
