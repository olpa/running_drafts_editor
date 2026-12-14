#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 0 ]]; then
    echo "Usage: [DEPLOY_TARGET=dev|prod] VERSION=<version> $0" >&2
    exit 1
fi

target=${DEPLOY_TARGET-dev}
case "$target" in
    dev) backend_origin=https://drafts-api-dev.handsfree.vc ;;
    prod) backend_origin=https://drafts-api.handsfree.vc ;;
    *)
        echo 'Set DEPLOY_TARGET to dev or prod.' >&2
        exit 1
        ;;
esac
site_root=/rnotes/www/running-drafts-$target
version=${VERSION:-}
if [[ ! $version =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ || $version == current ]]; then
    echo 'Set VERSION to a release name using letters, digits, dots, underscores or hyphens.' >&2
    exit 1
fi

destination=$site_root/$version
if [[ -e $destination || -L $destination ]]; then
    echo "Version already exists: $version" >&2
    exit 1
fi

mkdir -p -m 755 -- "$site_root"
staging=$(mktemp -d "$site_root/.stage.XXXXXXXX")
trap 'rm -rf -- "$staging"' EXIT
web_directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
npm --prefix "$web_directory" run build -- --outDir "$staging" --emptyOutDir
if [[ ! -f $staging/index.html || ! -r $staging/index.html ]]; then
    echo 'Build produced no readable index.html.' >&2
    exit 1
fi
printf 'window.__BACKEND_BASE_URL__ = "%s";\n' "$backend_origin" > "$staging/config.js"
chmod -R a+rX -- "$staging"
mv -T --no-clobber -- "$staging" "$destination"
if [[ -d $staging ]]; then
    echo "Version already exists: $version" >&2
    exit 1
fi
