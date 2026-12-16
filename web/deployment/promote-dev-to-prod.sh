#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 0 ]]; then
    echo "Usage: VERSION=<version> $0" >&2
    exit 1
fi

version=${VERSION:-}
if [[ ! $version =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ || $version == current ]]; then
    echo 'Set VERSION to a release name using letters, digits, dots, underscores or hyphens.' >&2
    exit 1
fi

source_release=/rnotes/www/running-drafts-dev/$version
site_root=/rnotes/www/running-drafts-prod
destination=$site_root/$version

for required_file in index.html config.js; do
    if [[ ! -f $source_release/$required_file || ! -r $source_release/$required_file ]]; then
        echo "Dev version has no readable $required_file: $version" >&2
        exit 1
    fi
done

if [[ -e $destination || -L $destination ]]; then
    echo "Production version already exists: $version" >&2
    exit 1
fi

mkdir -p -m 755 -- "$site_root"
staging=$(mktemp -d "$site_root/.stage.XXXXXXXX")
trap 'rm -rf -- "$staging"' EXIT
cp -R -- "$source_release/." "$staging/"
diff -qr --no-dereference -- "$source_release" "$staging"

# Replace the copied entry even if the development config is a symlink.
rm -- "$staging/config.js"
printf '%s\n' 'window.__BACKEND_BASE_URL__ = "https://drafts-api.handsfree.vc";' > "$staging/config.js"
chmod -R a+rX -- "$staging"
mv -T --no-clobber -- "$staging" "$destination"
if [[ -d $staging ]]; then
    echo "Production version already exists: $version" >&2
    exit 1
fi
