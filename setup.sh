
#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"

echo "==> Checking prerequisites"

for cmd in curl git tar; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing prerequisite: $cmd"
    echo "On Ubuntu/Mint: sudo apt install curl git tar"
    exit 1
  fi
done

# Install Node.js 24 via nvm
if [[ ! -s "$NVM_DIR/nvm.sh" ]]; then
  echo "==> Installing nvm"
  curl -fsSL \
    https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh \
    | bash
fi

source "$NVM_DIR/nvm.sh"

echo "==> Installing Node.js 24"
nvm install 24
nvm use 24

# Install pinned .NET SDK locally (no sudo required)
export DOTNET_ROOT="$HOME/.dotnet"
export PATH="$DOTNET_ROOT:$PATH"

SDK_VERSION="10.0.401"

if ! dotnet --list-sdks 2>/dev/null | grep -q "^${SDK_VERSION} "; then
  echo "==> Installing .NET SDK $SDK_VERSION"
  installer="$(mktemp)"
  trap 'rm -f "$installer"' EXIT

  curl -fsSL \
    https://dot.net/v1/dotnet-install.sh \
    -o "$installer"

  bash "$installer" \
    --version "$SDK_VERSION" \
    --install-dir "$DOTNET_ROOT"
fi

echo "==> Installing WebAssembly tools"
dotnet workload install wasm-tools

echo "==> Building pkhex-wasm"
npm run setup:pkhex-wasm

echo "==> Installing npm dependencies"
npm ci

echo ""
echo "Setup complete!"
echo "Start pkCamp with:"
echo "  npm run dev"

