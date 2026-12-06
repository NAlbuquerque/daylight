#!/bin/sh
set -eu

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

usage='Usage: npm run release -- <major.minor.patch> [--notes <file.md>]'
notes=
case "$#" in
  1) ;;
  3) [ "$2" = --notes ] || fail "$usage" ;;
  *) fail "$usage" ;;
esac
version=${1#v}
case "$version" in
  ''|*[!0-9.]*) fail 'Use a release version such as 0.1.13.' ;;
esac
printf '%s\n' "$version" | grep -Eq '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$' \
  || fail 'Use a release version such as 0.1.13.'

[ "$(git branch --show-current)" = main ] || fail 'Run releases from main.'
changes=$(git status --porcelain)
[ -z "$changes" ] || fail 'Commit or set aside working tree changes before releasing.'

tag=v$version
commit=$(git rev-parse HEAD)
if git show-ref --verify --quiet "refs/tags/$tag"; then
  [ "$(git rev-parse "refs/tags/$tag^{commit}")" = "$commit" ] || fail "$tag already tags another commit."
else
  if [ "$#" -eq 3 ]; then
    [ -f "$3" ] || fail 'Provide a readable Markdown file for the release notes.'
    notes=$(cat < "$3") || fail 'Could not read the release notes.'
    printf '%s\n' "$notes" | grep -q '[^[:space:]]' || fail 'The release notes file is empty.'
  fi
  current_version=$(node -p 'require("./package.json").version')
  if [ "$version" != "$current_version" ]; then
    npm version "$version" --no-git-tag-version --ignore-scripts
    git add -- package.json package-lock.json
    git commit -m "chore(release): $tag"
    commit=$(git rev-parse HEAD)
  fi
  if [ -n "$notes" ]; then
    printf 'Daylight %s\n\n%s\n' "$tag" "$notes" | git tag -a "$tag" --cleanup=verbatim -F - "$commit"
  else
    git tag -a "$tag" -m "Daylight $tag" "$commit"
  fi
fi

git push --atomic origin "$commit:refs/heads/main" "refs/tags/$tag:refs/tags/$tag"
