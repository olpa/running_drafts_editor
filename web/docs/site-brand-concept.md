# Running Drafts site-wide brand concept

This concept extends [product #76](https://github.com/olpa/running_drafts_product/issues/76) across the public landing page, the signed-in editor, the hosted legal pages, and the browser and installed-app identity. The site should feel like the same product on first visit, during a recording, and when returning to work on a draft. The flyer supplies the mark, pine and rust, the editorial headline, and the workflow illustration. The application supplies the interaction patterns that people depend on during live capture and playback.

## What the site looks like today

The landing page already uses a warm background and pine and rust accents. The header has the selected mark alongside the wordmark, and the editor contains favicon and installed-app assets. The signed-in app still inherits the cool gray canvas and blue accent in [style.css](../src/style.css). The account menu, project actions, audio player, and microphone prompt also carry local blue tints. Changing the global accent alone would leave those surfaces mismatched.

The editor also has several independent treatments of the same kinds of feedback. The private shell has storage warning and full indicators, and recording and playback have their own alert backgrounds and borders. The [legal pages](../public/legal) share a standalone stylesheet with system typography and browser-default link colors. These are separate surfaces in the implementation and part of the same customer experience.

## Visual system

Use warm paper for the app canvas, near-white for content and controls, pine for titles and primary actions, and rust sparingly as a secondary accent. This gives the editor a visible connection to the flyer while leaving a clear hierarchy between working content, actions, and operational feedback. A literal print treatment, with the flyer face for every heading and rust across controls, would reduce the difference between routine actions and transient states. The current landing-only treatment leaves the strongest difference at the point where a visitor becomes a customer.

| Role           | Value     | Application                                                                                     |
| -------------- | --------- | ----------------------------------------------------------------------------------------------- |
| Canvas         | `#F6F4ED` | Landing, editor shell, account, legal, and error pages                                          |
| Surface        | `#FFFEFA` | Project and Section cards, text fields, dialogs, menu surfaces, legal reading area where needed |
| Subtle surface | `#EDF2EB` | Sign-in, selected rows, current playback action, and contextual callouts                        |
| Text           | `#202E27` | Running text, recorded draft titles, and form labels                                            |
| Muted text     | `#4C6054` | Supporting descriptions, times, and captions                                                    |
| Pine           | `#153F32` | Headings, links, primary fills, and focus indicator                                             |
| Pine hover     | `#0E3026` | Primary hover or pressed treatment                                                              |
| Rust           | `#994410` | Logo field, outline or text for Get Pro, and selected promotional accents                       |
| Rust hover     | `#76350D` | Hover treatment for rust actions                                                                |
| Divider        | `#C7D1C9` | Quiet separation of cards and text groups                                                       |
| Control border | `#75877E` | Boundaries needed to identify an input, checkbox, or outlined control                           |

Use white text on filled pine actions. Use underlined pine for prose links, with rust reserved for the explicit upgrade invitation and the logo. Pine and rust have approximately 10.7:1 and 6.0:1 contrast on the paper canvas. Check each chosen foreground against its actual state background. Give keyboard focus an offset ring that stays visible near dark fills, clipped containers, and overlapping surfaces. Treat menu-open and selected states with the pale pine fill plus the component’s existing text, underline, or structural cue. Show busy states with a label or progress indication and keep disabled controls legible.

Use a shared typography hierarchy. A Georgia-led serif stack suits the existing public headline and connects it to the flyer’s Pagella without requiring a new font download. Use the existing system sans stack for body copy, navigation, recording, and dense UI. Use semibold sans page titles around 24–28 px, section headings around 18–20 px, and 16 px body text with at least 1.5 line spacing where text is read continuously. Keep project names and labels flexible enough to wrap and retain tabular numerals for time and usage readouts. Use the same restrained scale for shapes: about 6–8 px for controls and cards, 12 px for dialogs, and a subtle shadow only where elevation matters, such as a menu over the editor. Preserve density and tap space in recording and playback.

## Brand by surface

- **Landing.** Keep the existing headline, workflow story, reassurance about audio saving, and sign-in order. Follow them with compact Free, Pro, and Enterprise entries. Show `€29/year, including applicable VAT` for Pro. Get Pro preserves intent through sign-in and continues directly to checkout for Free accounts or subscription management for existing Pro accounts when [editor #174](https://github.com/olpa/running_drafts_editor/issues/174) is ready. Enterprise contact is by email at `info@handsfree.vc`. Use both revised English workflow images and keep the short credit and meaningful text alternative. The display serif and full artwork belong here, where they explain the product.
- **Shared header and footer.** Use the [selected white wave on rust](https://github.com/olpa/running_drafts_product/blob/master/promotion/media/logo/README.md) at roughly 24 px before the visible Running Drafts wordmark. Keep one accessible brand name. The signed-in mark and wordmark form the existing Projects link where navigation is available. Static and fallback headers carry the same lockup. Keep Account and session controls in their existing positions. The footer can use typography and link styling without another mark.
- **Projects and Sections.** Use the paper canvas, raised near-white work surfaces, pine action states, and subtle borders. Convert blue hover and selected washes in lists, menus, editor controls, and the audio player to the shared pine treatment. Give title editing, searching, downloads, and playback the same focus and text hierarchy. Maintain the visual distinction between the playback position, buffered progress, seek affordance, and active controls. Preserve text or shape cues alongside color.
- **Recording.** Keep the start and stop controls where they are and retain their labels and prominence. Use pine for ordinary start and continue actions. Use existing active recording treatment with explicit status text, timer, and live input meter. Use semantic styling for delayed uploads, a blocked microphone, recording loss, and exhausted allowance. Keep the audible cues and their volume controls. The microphone access explanation is product chrome and takes the shared colors. The browser permission dialog retains its native appearance.
- **Account, usage, and failures.** Apply the shared canvas, surfaces, links, and controls to account, billing return, session errors, and not-found pages. Use the pale pine treatment for routine help and active navigation. Keep warning and error roles independent of rust. Usage bars, limit notices, and the private shell accent use the same semantic level for the same condition. Retain the explanation and action when the threshold is communicated with a bar or border.
- **Legal.** Bring the three editor-hosted documents into the brand with the small lockup, shared text and link colors, warm canvas, and readable system sans text. Keep the existing narrow reading measure and document language. Preserve approved wording, titles, headings, URLs, anchors, and document semantics. Keep these pages independently readable with their standalone stylesheet and shared brand values. The product repository’s legacy sandbox placeholders remain separate from the public policy pages.
- **Browser and installed app.** Use the same white wave silhouette at favicon size, and confirm the dip in the crossing stroke remains legible. Use the existing 192 px, 512 px, and Apple touch assets as the basis. Confirm there is a properly padded maskable source and a regular icon, and align app name, theme color, and startup background with Running Drafts, pine, and paper. Keep browser tabs and Chrome, Safari, and Android home-screen previews legible without depending on the wordmark.
- **Hosted and internal interfaces.** Google account screens, Stripe hosted checkout and customer portal, browser and OS controls, and developer diagnostics keep their respective interface conventions. Preserve the Google provider identity in sign-in controls. Use the Running Drafts mark and approved merchant identity in hosted billing where settings support it. Storybook previews of customer-facing components should use the same application tokens so they remain useful for regression review. Sound-lab and diagnostic chrome can keep its own utility styling.

## Operational color

Use these roles across the alert banners, allowance feedback, usage surfaces, recording panel, and playback failures:

| Meaning                               | Text      | Surface   | Border or indicator |
| ------------------------------------- | --------- | --------- | ------------------- |
| Healthy or saved                      | `#166534` | `#F0F9F4` | `#267548`           |
| Delayed, retrying, or nearing a limit | `#713F12` | `#FFFBEB` | `#A16207`           |
| Failed, blocked, or destructive       | `#7F1D1D` | `#FEE2E2` | `#991B1B`           |

Keep the semantic level tied to the existing condition. An upload retry that can recover and a failed recording that needs attention should still feel different even in grayscale. Preserve labels, icons, meter values, status announcements, and alert urgency. Use rust for brand accents without reusing it for an operational warning. Preserve the cues that distinguish an ordinary stop from a destructive action.

## Rollout and review

Review this as the concept before changing the site. Then apply the shared palette and typography in the editor’s global stylesheet, update reusable controls and local hard-coded colors, and review the public, signed-in, legal, and icon surfaces together. The sign-in and recording experiences should retain their layout and behavior as the visual system changes. Keep the product-owned landing copy synchronized with the editor bundle. Review the Get Pro action with editor #174 when its signed-in flow is available.

Compare screenshots or visual stories for desktop and narrow mobile at the landing page, Projects, project detail, open menu, account, player, live recording, and each legal page. Include empty, pending, selected, focused, error, retry, and allowance-limit states. Check keyboard focus, reflow at high zoom, visible state cues in forced-colors mode, and text and component contrast against actual backgrounds. Use test journeys to confirm Google sign-in and terms acceptance, start and stop recording, delayed upload and recovery, playback and seek, navigation and account management, plan actions, and the branded icon at browser and home-screen sizes.
