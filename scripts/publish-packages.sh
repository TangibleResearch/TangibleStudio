#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

REMOTE_URL="${REMOTE_URL:-https://github.com/TangibleResearch/TangibleStudio.git}"
BRANCH="${BRANCH:-main}"

echo "==> Building packages before publish"
npm run build:packages

if [ ! -d .git ]; then
  echo "==> Initializing git repository"
  git init
fi

if ! git remote get-url origin >/dev/null 2>&1; then
  echo "==> Adding origin: $REMOTE_URL"
  git remote add origin "$REMOTE_URL"
fi

git branch -M "$BRANCH"
git add README.md LICENSE package.json package-lock.json index.html vite.config.ts tsconfig.json public src src-tauri scripts

if ! git diff --cached --quiet; then
  git commit -m "${COMMIT_MESSAGE:-Prepare Tangible Studio release}"
else
  echo "==> No changes to commit"
fi

echo "==> Pushing to origin/$BRANCH"
git push -u origin "$BRANCH"
