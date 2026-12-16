#!/usr/bin/env bash
set -euo pipefail

release="$RUNNER_TEMP/font-release"
text="$RUNNER_TEMP/review-text"
jq -r '.scopes[] | select(.status == "ready") | [.kind, .id, .destination] | @tsv' \
  "$release/manifest.json" > "$RUNNER_TEMP/packages.tsv"
if [[ ! -s "$RUNNER_TEMP/packages.tsv" ]]; then
  echo 'No package replacements to review.'
  exit 0
fi

# Read the actual sealed archives, not a second build or the current registry.
pnpm fonts:publish --dry-run --from "$release" --offline --out "$text"
cd .font-files
base=$(git rev-parse HEAD)
cut -f3 "$RUNNER_TEMP/packages.tsv" > "$RUNNER_TEMP/destinations"
node ../packages/publish/src/replaced-paths.ts "$release/manifest.json" > "$RUNNER_TEMP/replaced"
if [[ -s "$RUNNER_TEMP/replaced" ]]; then
  git rm -qr --sparse --pathspec-from-file="$RUNNER_TEMP/replaced"
fi
while IFS=$'\t' read -r kind id destination; do
  mkdir -p "${destination%/*}" "metadata/artifacts/$kind"
  test ! -e "$destination"
  mv "$text/$kind/$id" "$destination"
  mv "$text/inventory/$kind/$id.json" "metadata/artifacts/$kind/$id.json"
  echo "metadata/artifacts/$kind/$id.json"
done < "$RUNNER_TEMP/packages.tsv" >> "$RUNNER_TEMP/destinations"
git add --sparse -f --pathspec-from-file="$RUNNER_TEMP/destinations"
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -q -m 'chore(fonts): preview unpublished packages for review only'
git branch package-review HEAD
git bundle create "$RUNNER_TEMP/package-review.bundle" package-review "^$base"
echo 'ready=true' >> "$GITHUB_OUTPUT"
