#!/usr/bin/env bash
# Publishes the current files to GitHub as one new commit. The history here is never sent: it holds old private data.
# The analyse page is built into docs/ on the way, and GitHub Pages serves it from there.
set -euo pipefail
cd "$(dirname "$0")/../.."

: "${RELEASE_TOKEN_FOR_GITHUB:?add a repo secret holding a GitHub token with Contents: read/write}"
: "${RELEASE_REPO_FOR_GITHUB:?add a repo secret with the target repo URL}"

# The secret holds a full URL: strip it down to owner/name
REPO="${RELEASE_REPO_FOR_GITHUB%/}"; REPO="${REPO%.git}"; REPO="${REPO#*github.com/}"
OWNER="${REPO%%/*}"
URL="https://github.com/${REPO}.git"
BRANCH="main"

# Hand the token to git through the environment, so it never shows up in a URL or a command line
AUTH="$(printf 'x-access-token:%s' "${RELEASE_TOKEN_FOR_GITHUB}" | base64 | tr -d '\n')"
export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0="http.https://github.com/.extraheader" GIT_CONFIG_VALUE_0="Authorization: Basic ${AUTH}"
export GIT_AUTHOR_NAME="${OWNER}" GIT_AUTHOR_EMAIL="${OWNER}@users.noreply.github.com"
export GIT_COMMITTER_NAME="${GIT_AUTHOR_NAME}" GIT_COMMITTER_EMAIL="${GIT_AUTHOR_EMAIL}"

# The built page goes into what is sent, not into this repo
node build-pages.js
cp -R dist/. docs/
git add docs
TREE="$(git write-tree)"

PARENT=()
HEADS="$(git ls-remote --heads "${URL}" "refs/heads/${BRANCH}")"
if [ -n "${HEADS}" ]; then
  git fetch --quiet --depth=1 "${URL}" "refs/heads/${BRANCH}"
  if [ "$(git rev-parse 'FETCH_HEAD^{tree}')" = "${TREE}" ]; then
    echo "GitHub is already up to date."
    exit 0
  fi
  PARENT=(-p "$(git rev-parse FETCH_HEAD)")
else
  echo "No ${BRANCH} branch on GitHub yet: creating it."
fi

COMMIT="$(git commit-tree "${TREE}" ${PARENT[@]+"${PARENT[@]}"} -m "$(git log -1 --format=%s)")"
git push "${URL}" "${COMMIT}:refs/heads/${BRANCH}" # never forced: fails if GitHub has moved on meanwhile
echo "Published ${COMMIT} to ${BRANCH}."
