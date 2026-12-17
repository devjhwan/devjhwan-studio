#!/usr/bin/env bash
# The project's check. CI runs this file as the "test" check and installs nothing itself.
set -euo pipefail
cd "$(dirname "$0")"

# Use the Node version pinned in .nvmrc. If the runner has a different one,
# download that exact release from nodejs.org and verify its checksum.
NODE_VERSION="$(tr -d '[:space:]' < .nvmrc)"
if [ "$(node --version 2>/dev/null || true)" != "v${NODE_VERSION}" ]; then
  NODE_DIST="node-v${NODE_VERSION}-linux-x64"
  NODE_DIR="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/${NODE_DIST}"
  if [ ! -x "${NODE_DIR}/bin/node" ]; then
    echo "Installing Node ${NODE_VERSION}"
    work="$(mktemp -d)"
    base="https://nodejs.org/dist/v${NODE_VERSION}"
    curl -sSfL -o "${work}/${NODE_DIST}.tar.xz" "${base}/${NODE_DIST}.tar.xz"
    curl -sSfL -o "${work}/SHASUMS256.txt" "${base}/SHASUMS256.txt"
    (cd "$work" && grep " ${NODE_DIST}.tar.xz\$" SHASUMS256.txt | sha256sum -c -)
    mkdir -p "$NODE_DIR"
    tar -xJf "${work}/${NODE_DIST}.tar.xz" -C "$NODE_DIR" --strip-components=1
    rm -rf "$work"
  fi
  export PATH="${NODE_DIR}/bin:${PATH}"
fi
echo "Node $(node --version), npm $(npm --version)"

npm ci
npx astro check
npx vitest run

# Check that the build output is deployable without deploying, for the default
# build (Worker devjhwan-studio) and the staging-mode build (Worker
# devjhwan-studio-staging). The Cloudflare credentials are removed so this
# never reaches an account.
npx astro build
env -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_ACCOUNT_ID npx cf deploy --prebuilt --dry-run
npx astro build --mode staging
env -u CLOUDFLARE_API_TOKEN -u CLOUDFLARE_ACCOUNT_ID npx cf deploy --prebuilt --dry-run --mode staging
