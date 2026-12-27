# Running Drafts frontend deployment

## Development static releases

Caddy serves `drafts-dev.handsfree.vc` from
`/rnotes/www/running-drafts-dev/current`. From `web/`, build and stage a
version, then activate it when ready.

```sh
DEPLOY_TARGET=dev VERSION=0.5.0 deployment/stage-static.sh
DEPLOY_TARGET=dev VERSION=0.5.0 deployment/activate-static.sh
```

Staging runs the editor build and writes `config.js` with the selected
environment's public API origin. Both scripts default to `DEPLOY_TARGET=dev`.
Install the locked Node dependencies with `npm ci` when setting up the checkout
or when the lockfile changes.

## Production static releases

Promote a tested development release using its version.

```sh
VERSION=0.5.0 deployment/promote-dev-to-prod.sh
DEPLOY_TARGET=prod VERSION=0.5.0 deployment/activate-static.sh
```

Promotion verifies the copied files and generates the production `config.js`.
It leaves activation to the second command and refuses to replace an existing
production version.

To build a production release directly from the checkout, use:

```sh
DEPLOY_TARGET=prod VERSION=0.5.0 deployment/stage-static.sh
DEPLOY_TARGET=prod VERSION=0.5.0 deployment/activate-static.sh
```

Each release is stored at `/rnotes/www/running-drafts-<target>/<version>/`.
Production releases can be staged and activated before their Caddy site is
configured. The scripts do not edit Caddy configuration.

## Rollback

Staging refuses to overwrite an existing version in the selected environment.
Activation requires a readable `index.html` and `config.js`. Activate an earlier
version to roll back. Caddy reads the new target of `current` without a reload.
The host writes the rotating editor access log to
`/rnotes/var/log/caddy/drafts-dev.access.log`.

## Verify a release

Before activating a release, match the target backend's `TERMS_DATE` to the
revision date shown in `legal/terms-and-conditions.html` in the staged release.
Publish the page and backend setting together.

```sh
curl --fail https://drafts-dev.handsfree.vc/health/live
curl --fail https://drafts-dev.handsfree.vc/config.js
curl --fail https://drafts-api-dev.handsfree.vc/health/ready
```

Open Terms and conditions, Privacy policy, and Impressum from both the
signed-out landing and the signed-in Projects footer. In a fresh browser
profile, open the three public URLs directly without signing in.

- `/legal/terms-and-conditions.html`
- `/legal/privacy-policy.html`
- `/legal/impressum.html`

Open Projects and a Project detail URL directly and check that a missing
asset returns 404.

Authentication also requires the backend to allow the exact deployed editor
origin and use its environment-specific provider registration and callback. The
editor offers Google and Apple from its source-owned catalog. Before activating
an editor release that adds a provider, verify that the target backend offers
that provider at `/api/v1/auth/providers`.
`config.js` contains only the public backend URL.

After the HTTP checks, use a fresh browser profile to verify each provider in
the editor's catalog. Start on a non-root editor path with a query, sign in,
confirm the callback restores that destination, and check that the Account appears. Log
out locally and confirm the sign-in panel returns without ending the global
provider session. In a second fresh profile, sign in independently and verify
the same Account's private data. Record the environment, provider, date, release
version, and pass/fail result without recording profile data or credentials.
