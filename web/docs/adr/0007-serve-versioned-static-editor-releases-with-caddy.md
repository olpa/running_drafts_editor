---
status: accepted
---

# Serve versioned static editor releases with Caddy

The editor builds to static Vite files. Caddy terminates HTTPS and serves
those files directly. Each environment has its own release directory and
a stable `current` symlink. Stage a complete release before switching the
symlink atomically. Retain the previous release so the same switch can
roll back a publish. Caddy needs a reload when its site configuration
changes. Routine publishes and rollbacks use the existing document root.

The previous deployment ran Nginx in a frontend container behind Caddy.
Serving the build directly removes that runtime and its proxy hop. Replacing
files in place would allow requests to see a partially copied release and
make rollback depend on restoring files.

The release carries its public API origin in `config.js`. The API remains
on a separate HTTPS origin on the same site. Caddy serves existing files,
falls back to the SPA entry point for app routes, and returns 404 for
missing assets. The host owns the live Caddy configuration.

See [editor issue #164](https://github.com/olpa/running_drafts_editor/issues/164)
for the dev cutover and the [deployment guide](../../deployment/README.md)
for release commands.
