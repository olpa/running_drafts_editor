# Running Drafts landing page and brand refresh

[Product #76](https://github.com/olpa/running_drafts_product/issues/76) brings the public landing page into line with the [flyer](https://github.com/olpa/running_drafts_product/blob/master/promotion/202612_flyer/flyer.pdf). This concept assumes paid checkout is available and defines the experience that depends on [editor #174](https://github.com/olpa/running_drafts_editor/issues/174).

## Landing page

Keep the existing sequence of purpose, workflow illustration, recording reassurance, and sign-in. Follow sign-in with a compact **Plans** section before the footer. The current [first-run page](../src/session/FirstRunPage.vue) is also the entry point for returning users. A prominent pricing grid would compete for attention with sign-in and make the page feel like a purchase decision before people have tried recording. Three similarly sized cards would also suggest three similar purchase flows, although Free starts with sign-in and Enterprise starts with a conversation.

Keep the desktop content in the existing centered reading column. In the Plans section, use three short vertically ordered entries with light separators. Align the Pro and Enterprise actions with their entries at wider widths. Stack actions below the descriptions on narrow screens in reading and keyboard order. Allow lines to wrap at narrow widths and keep the sign-in and plan controls easy to tap. The Plans heading should give assistive technology users a direct way to find the section.

Use the same headline and summary as the flyer and keep the existing explanation of audio saving as you speak. The sign-in box can retain its current privacy copy, session messages, and terms controls. Offer one clear Free entry point through that box.

| Entry      | Copy                                                                  | Action                                        |
| ---------- | --------------------------------------------------------------------- | --------------------------------------------- |
| Free       | Start recording for free.                                             | The existing sign-in box directly above Plans |
| Pro        | Record longer and store more. **€29/year, including applicable VAT.** | **Get Pro**                                   |
| Enterprise | On-premises deployment and custom integrations.                       | **Email info@handsfree.vc**                   |

Place “With Free and Pro, your recordings are securely stored in Germany.” once beneath the plan entries. Link the Enterprise address directly using email and keep the address visible so visitors can copy it. Use the same price and tax wording in the landing page and the linked checkout.

Swap in both revised English title assets from [promotion/media/title-image](https://github.com/olpa/running_drafts_product/blob/master/promotion/media/title-image/README.md). Keep the existing responsive picture element and its 64 rem source breakpoint. The filenames without the German suffix are the intended assets. The caption wording is already included in the artwork. Retain the AI-generated credit and supply a concise text description of the four-step workflow so people can understand it without the picture.

## Get Pro

A visitor who selects **Get Pro** signs in through the existing Google flow. For new users the path includes acceptance of the Terms of Service. Preserve their purchase intent through authentication. After sign-in, read the account’s authoritative plan. Continue directly to hosted checkout for a Free account and to subscription management for an account already on Pro. The ordinary sign-in button still goes to Projects. Use a single pending state for the purchase action and keep the action retryable if starting checkout fails. After checkout returns, use the signed-in billing experience defined by editor #174 to show the authoritative plan and payment state. The public Get Pro path ships once editor #174 supports it end to end.

## Color and brand

Use the flyer palette on the landing page. Set copy and headings in pine green (`#153F32`) over the existing warm off-white (`#F6F4ED`). Keep sign-in visually primary with white text on pine green. Use rust (`#994410`) for the Get Pro outline and text, the Enterprise link, and the mark. Use underlines for text links and a visible focus outline with an offset for interactive elements. The base pine and rust text colors have approximately 10.7:1 and 6.0:1 contrast on the warm background, respectively. Check the actual colors for hover, focus, pending, disabled, and error states. Preserve existing status and semantic colors so storage and recording feedback carry their established meaning. Apply the new palette to the landing page and the shared brand mark. A wider editor theme change would introduce work across recording and account surfaces with no benefit to this landing-page update.

Use the [selected white wave on rust](https://github.com/olpa/running_drafts_product/blob/master/promotion/media/logo/README.md), including the dip in the crossing stroke. Use one clean source with a legible silhouette at small sizes. Place the mark at roughly 24 px before the visible Running Drafts wordmark in the shared [ProductHeader](../src/app/ProductHeader.vue). On signed-in screens, include both inside the existing Projects link in the [private app shell](../src/app/PrivateAppShell.vue). Where the header currently shows a static wordmark, keep the same static behavior. The adjacent wordmark supplies the accessible name, so the mark is decorative in the header.

Use the mark for the browser favicon and installable app icon. Supply a size-appropriate favicon and install assets at 192 and 512 px, including a maskable variant with enough safe space to retain all four strokes. Supply an Apple touch icon for iOS home-screen use. Verify that app and browser metadata point to the new assets. The editor currently has no manifest or favicon wiring in [its HTML entry point](../index.html), so the install icon work includes connecting the appropriate icon metadata. Installation branding does not require adding offline behavior.

## Verification

- On desktop and a narrow phone viewport, confirm the signup flow appears before Plans, all plan content remains readable, and the browser selects the correct revised English workflow image.
- Confirm the Free, Pro, and Enterprise descriptions, the annual VAT-inclusive price, and the Germany storage note match the approved copy. Activate the Enterprise email link and verify its destination.
- Verify ordinary sign-in, new-account terms acceptance on the purchase path, Free-account checkout, existing Pro subscription management, safe failure and retry, and authoritative billing state after return.
- Tab through the page, verify visible focus and action order, and check contrast for the chosen states against their rendered backgrounds. Verify that a screen reader announces a single accessible name for the brand link.
- Confirm the mark is recognizable in the shared header, browser tab, and installed app or home-screen preview, including on an OS that masks the app icon.
- Keep the product-owned [landing copy](https://github.com/olpa/running_drafts_product/blob/master/public-site/landing-intro.html) and the bundled editor copy aligned.
