import { shallowRef, type InjectionKey } from "vue";
import type { AccountId } from "../session/gateway.ts";
import { ApiError, type ApiRequester } from "../shared/http.ts";

type BillingAction = "checkout" | "portal";

interface BillingCapability {
  readonly canUpgrade: boolean;
  readonly canManageSubscription: boolean;
}

export interface BillingGateway {
  current(signal: AbortSignal): Promise<BillingCapability>;
  createSession(action: BillingAction, signal: AbortSignal): Promise<{ url: string }>;
}

export function createBillingGateway(api: ApiRequester): BillingGateway {
  return {
    current: (signal) =>
      api.json("GET", "/me/billing", {
        signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
      }),
    createSession: (action, signal) =>
      api.json("POST", `/me/billing/${action}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
      }),
  };
}

export function createBilling(gateway: BillingGateway, navigate: (url: string) => void) {
  const capability = shallowRef<BillingCapability | null>(null);
  const busy = shallowRef(false);
  let account: AccountId | null = null;
  let refreshRequest: AbortController | undefined;
  let actionRequest: AbortController | undefined;

  async function refresh(): Promise<boolean> {
    if (account === null) return false;
    refreshRequest?.abort();
    const request = new AbortController();
    refreshRequest = request;
    try {
      const current = await gateway.current(request.signal);
      if (request.signal.aborted) return false;
      capability.value = current;
      return true;
    } catch {
      return false;
    } finally {
      if (refreshRequest === request) refreshRequest = undefined;
    }
  }

  return {
    capability,
    busy,
    refresh,
    setAccount(next: AccountId | null) {
      if (next === account) return;
      refreshRequest?.abort();
      actionRequest?.abort();
      actionRequest = undefined;
      account = next;
      capability.value = null;
      busy.value = false;
      if (account !== null) void refresh();
    },
    async open(action: BillingAction) {
      if (account === null || busy.value) return;
      const allowed =
        action === "checkout"
          ? capability.value?.canUpgrade
          : capability.value?.canManageSubscription;
      if (!allowed) {
        return {
          message:
            action === "checkout"
              ? "Pro signup is currently unavailable."
              : "Subscription management is currently unavailable.",
        };
      }

      const request = new AbortController();
      actionRequest = request;
      busy.value = true;
      const time = new Date().toISOString();
      try {
        const { url } = await gateway.createSession(action, request.signal);
        if (request.signal.aborted) return;
        const destination = new URL(url);
        if (destination.protocol !== "https:" || destination.username || destination.password) {
          throw new Error("Invalid hosted billing URL");
        }
        navigate(destination.href);
      } catch (error) {
        if (request.signal.aborted) return;
        const referenceId = error instanceof ApiError ? error.problem?.referenceId : undefined;
        return {
          message:
            action === "checkout"
              ? "Couldn’t open Checkout. Try again."
              : "Couldn’t open subscription management. Try again.",
          details: [
            action === "checkout" ? "Get Pro" : "Manage subscription",
            time,
            ...(referenceId ? [`Request ID ${referenceId}`] : []),
          ].join(" · "),
        };
      } finally {
        if (actionRequest === request) {
          actionRequest = undefined;
          busy.value = false;
        }
      }
    },
  };
}

export const billingKey: InjectionKey<ReturnType<typeof createBilling>> = Symbol("billing");
