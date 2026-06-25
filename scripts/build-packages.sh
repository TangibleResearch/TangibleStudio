#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Installing dependencies"
npm install

echo "==> Building web assets"
npm run build

echo "==> Building native installers with Tauri"
npm run tauri:build

echo "==> Build artifacts"
find src-tauri/target/release/bundle -maxdepth 3 -type f 2>/dev/null || true
