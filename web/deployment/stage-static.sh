#!/usr/bin/env bash
set -euo pipefail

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

if [[ $# != 1 || ! -f ${1:-}/index.html || ! -r ${1:-}/index.html ]]; then
    echo "Usage: [DEPLOY_TARGET=dev|prod] VERSION=<version> $0 <directory containing index.html>" >&2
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
cp -R -- "$1/." "$staging/"
chmod -R a+rX -- "$staging"
mv -T --no-clobber -- "$staging" "$destination"
if [[ -d $staging ]]; then
    echo "Version already exists: $version" >&2
    exit 1
fi
