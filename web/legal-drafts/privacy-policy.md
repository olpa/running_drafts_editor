# Running Drafts Privacy Policy

*Version dated December 4, 2026.*

Running Drafts saves what you record so you can come back to it later. Your Projects are private to your account. You decide whether to share a recording or connect an agent that can read it.

## When you sign in

Google checks your identity and gives us an identifier so we can find your Running Drafts account next time. We also receive the profile details Google supplies, such as your email and its verification status, your names, profile picture link, and language setting. We use these details for your profile and account messages, including addressing you by name. We keep the dates you first and last signed in. If you choose to accept the Terms, we record the version and when you accepted it.

You need to sign in to save and access private Projects. A session cookie keeps your browser signed in. Signing out ends the Running Drafts session on that browser. Google handles its part of sign-in under its own [Privacy Policy](https://policies.google.com/privacy).

## When you record

Your browser asks for microphone access. During recording, it collects audio and sends it to Running Drafts in pieces. We store the audio that reaches our service, along with Project details such as titles, recording times, and usage totals. We use this information to save your work, show what has been saved, apply your account’s allowances, and let you play or download the audio later.

Our support team has no access to recordings through its support tools. If you want us to hear part of a recording to help with a problem, download it and send it to us yourself.

We use your recordings to provide the service, including support when you send us a copy. We don’t use them to train AI models. If we introduce transcription, Running Drafts will automatically turn recordings into text on hardware we operate in the EU and save the text with the Project.

## When you pay for Pro

Stripe handles checkout, payments, renewals, cancellations, and refunds. We keep Stripe customer and subscription identifiers, payment and refund information needed to manage your plan, and records we need for accounting and tax. We don’t store full payment card details. Stripe explains how it uses billing and payment data in its [Privacy Policy](https://stripe.com/privacy).

## When you connect an agent

An agent you authorize can read all your Projects, including new ones, and download their audio. We use authorization records to identify the connection and control its access. It stays connected until you revoke access. Disconnecting stops future requests to Running Drafts. The agent or its provider may keep copies it already received and handles them under its own privacy policy.

We use the Model Context Protocol (MCP) for these connections. See the [MCP authorization specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) and [MCP security guide](https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices) for technical details.

## Support and server logs

When you contact us, we use the information you send to look into the issue and reply. We delete audio you send as soon as we no longer need it, within 30 days after the case closes at the latest. We keep the written conversation for up to 12 months after closure.

We keep routine server logs for up to 30 days to troubleshoot problems and protect the service. We don’t use web analytics.

## Where data is handled

Running Drafts stores your Projects, recordings, and backups in the EU. Google and Stripe may process sign-in or billing data outside the EU. They describe their transfer safeguards, including adequacy decisions and standard contractual clauses where applicable, in their published information. An agent you connect may handle the material it receives in other countries. Check its privacy policy before giving it access.

[Google’s data transfer information](https://policies.google.com/privacy/frameworks) · [Stripe’s international data transfer information](https://stripe.com/legal/privacy-center)

## Why we use personal data

We use account details, recordings, and any transcripts to provide the service you ask for. That includes managing your plan, handling payments and refunds, providing support, and sending account messages. Under the GDPR, we rely on performance of the service agreement or steps you request before entering it where the processing is necessary for that purpose.

We have a legitimate interest in keeping Running Drafts secure, investigating faults, and preventing abuse. We use routine logs for those purposes. Where the law requires us to keep records, for example for tax or accounting, we keep the information needed to meet that obligation.

## How long we keep your work

We keep your account details while your account is open, and your Projects until you delete them or close your account. We don’t delete accounts or Projects just because you haven’t signed in for a while.

You can delete a Project in Running Drafts. To delete your account, email [info@handsfree.vc](mailto:info@handsfree.vc). When we delete a Project or account, its recordings and any transcripts are removed from the live service. Copies may remain in backups for up to 30 days after deletion. If we restore a backup, we reapply deletions before giving users access again. We keep billing records for as long as we need them to meet applicable tax and accounting obligations.

## Your privacy rights

You can ask for access to your personal data, a copy of it, or a correction. You can also ask us to delete it, limit its use, or transfer it to another service, and you can object to uses based on legitimate interests. Which rights apply depends on the circumstances. Email [info@handsfree.vc](mailto:info@handsfree.vc) to make a request.

You can also complain to a data protection authority. In North Rhine-Westphalia, Germany, you can contact [LDI NRW](https://www.ldi.nrw.de/kontakt/ihre-beschwerde).

## Changes to this policy

We date the current version and email you before material changes take effect. If a new use of your data requires your consent, we’ll ask for it separately.

## Contact

Oleg Parashchenko, in Düren, Germany, is responsible for how Running Drafts handles your personal data. For privacy questions or requests, email [info@handsfree.vc](mailto:info@handsfree.vc). Our postal address is in the [Impressum](/legal/impressum.html).

---

### Review notes

Remove this section before publication.

- Set the effective date and verify the live categories of data, legal bases, and recipients. In particular, confirm hosting and support mail providers, Stripe data fields and transfer arrangements, and the specific tax and accounting retention periods.
- Confirm browser storage beyond the session cookie, including the temporary sign-in return path and any local playback caching. Verify the production logs, expiry, and support attachment deletion against the published wording.
- Confirm deployed account deletion, backup expiry, deletion after restore, and support access controls. The related decisions are recorded in [backend #17](https://github.com/olpa/running_drafts_backend/issues/17) and [backend #15](https://github.com/olpa/running_drafts_backend/issues/15).
- Verify the MCP authorization, read-only access, audio downloads, and revocation as shipped. The transcription paragraph describes a future feature conditional on the agreed implementation.
