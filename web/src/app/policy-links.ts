declare const __RUNNING_DRAFTS_POLICY_LINKS__: ReadonlyArray<{ label: string; href: string }>;

export const policyLinks = __RUNNING_DRAFTS_POLICY_LINKS__;
export const termsUrl = policyLinks.find(({ label }) => label === "Terms")?.href;
