#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 0 ]]; then
    echo "Usage: [DEPLOY_TARGET=dev|prod] VERSION=<version> $0" >&2
    exit 1
fi

target=${DEPLOY_TARGET-dev}
case "$target" in
    dev|prod) site_root=/rnotes/www/running-drafts-$target ;;
    *)
        echo 'Set DEPLOY_TARGET to dev or prod.' >&2
        exit 1
        ;;
esac
version=${VERSION:-}
if [[ ! $version =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ || $version == current ]]; then
    echo 'Set VERSION to a release name using letters, digits, dots, underscores or hyphens.' >&2
    exit 1
fi

for required_file in index.html config.js; do
    release_file=$site_root/$version/$required_file
    if [[ ! -f $release_file || ! -r $release_file ]]; then
        echo "Version has no readable $required_file: $version" >&2
        exit 1
    fi
done

staging=$(mktemp -d "$site_root/.activate.XXXXXXXX")
trap 'rm -rf -- "$staging"' EXIT
ln -s -- "$version" "$staging/current"
mv -Tf -- "$staging/current" "$site_root/current"
