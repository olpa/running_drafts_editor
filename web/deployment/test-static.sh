#!/usr/bin/env bash
set -euo pipefail

deployment_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
fixture=$(mktemp -d)
trap 'rm -rf -- "$fixture"' EXIT

mkdir -p "$fixture/web/deployment" "$fixture/bin"
for script in stage-static.sh activate-static.sh; do
    sed "s|/rnotes/www|$fixture/www|g" "$deployment_dir/$script" > "$fixture/web/deployment/$script"
done

cat > "$fixture/bin/npm" <<'BUILD'
#!/usr/bin/env bash
set -euo pipefail
[[ $# == 8 && $1 == --prefix && -d $2 && $3 == run && $4 == build && $5 == -- && $6 == --outDir && $8 == --emptyOutDir ]]
[[ $VERSION != broken ]]
printf '<title>%s</title>\n' "$VERSION" > "$7/index.html"
BUILD
chmod +x "$fixture/bin/npm"
export PATH="$fixture/bin:$PATH"

stage() {
    DEPLOY_TARGET=$1 VERSION=$2 bash "$fixture/web/deployment/stage-static.sh"
}

activate() {
    DEPLOY_TARGET=$1 VERSION=$2 bash "$fixture/web/deployment/activate-static.sh"
}

expect_failure() {
    if "$@"; then
        echo "Expected failure: $*" >&2
        exit 1
    fi
}

dev_root=$fixture/www/running-drafts-dev
prod_root=$fixture/www/running-drafts-prod
stage dev 0.5.0
stage prod 0.5.0
[[ ! -e $dev_root/current && ! -e $prod_root/current ]]
[[ $(< "$dev_root/0.5.0/config.js") == 'window.__BACKEND_BASE_URL__ = "https://drafts-api-dev.handsfree.vc";' ]]
[[ $(< "$prod_root/0.5.0/config.js") == 'window.__BACKEND_BASE_URL__ = "https://drafts-api.handsfree.vc";' ]]

activate dev 0.5.0
activate prod 0.5.0
stage dev 0.5.1
activate dev 0.5.1
[[ $(readlink "$dev_root/current") == 0.5.1 && $(readlink "$prod_root/current") == 0.5.0 ]]
activate dev 0.5.0
[[ $(readlink "$dev_root/current") == 0.5.0 ]]

expect_failure stage dev 0.5.0
expect_failure stage dev broken
expect_failure stage staging 0.5.0
expect_failure stage dev ../outside
expect_failure activate dev missing
[[ ! -e $dev_root/broken && $(readlink "$dev_root/current") == 0.5.0 ]]
[[ -z $(find "$fixture/www" -type d \( -name '.stage.*' -o -name '.activate.*' \) -print -quit) ]]
