#!/bin/bash
set -euo pipefail

# Runs only in the remote (Claude Code on the web) environment.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

PROJECT_DIR="${CLAUDE_PROJECT_DIR:-$PWD}"
cd "$PROJECT_DIR"

# The pinned tovarna checkout the routines run their scripts from ({{tovarnaDir}}). A cloud session starts without it: fetch exactly the pin of
# the project (the ref of .tovarna/manifest.json, the repository of the installed workflow calls). Never from the PR / working copy. No dependencies to install.
TOVARNA_DIR="{{tovarnaDir}}"
if [ ! -f "$TOVARNA_DIR/bin/tovarna.mjs" ]; then
  TOVARNA_REF="$(node -e 'try{process.stdout.write(String(JSON.parse(require("fs").readFileSync(".tovarna/manifest.json","utf8")).ref||""))}catch{}' || true)"
  TOVARNA_SLUG="$(sed -nE 's#.*uses: *([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)/(\.github/workflows/tovarna-|actions/)[^@ ]*@.*#\1#p' .github/workflows/*.yml 2>/dev/null | head -n 1 || true)"
  if [ -n "$TOVARNA_REF" ] && [ -n "$TOVARNA_SLUG" ] && mkdir -p "$TOVARNA_DIR" && git -C "$TOVARNA_DIR" init -q \
     && git -C "$TOVARNA_DIR" fetch -q --depth 1 "${TOVARNA_GIT_BASE:-https://github.com}/$TOVARNA_SLUG" "$TOVARNA_REF" \
     && git -C "$TOVARNA_DIR" checkout -q FETCH_HEAD; then
    echo "tovarna $TOVARNA_REF from $TOVARNA_SLUG is in $TOVARNA_DIR."
  else
    # The session goes on (the project itself still works); a routine would stop at the missing path, so say it loudly.
    echo "WARNING: tovarna (${TOVARNA_SLUG:-no tovarna repository in .github/workflows} @ ${TOVARNA_REF:-no ref in .tovarna/manifest.json}) could not be fetched into $TOVARNA_DIR; routines will fail." >&2
  fi
fi

echo "Installing dependencies for {{repo}}..."

# Lockfile is binding (the install command must not write it, no lifecycle scripts).
{{commands.install}}

# Build once so the first check of the session does not pay for it.
{{commands.build}}

echo "Dependencies installed and project built."
