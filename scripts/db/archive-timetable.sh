#!/usr/bin/env bash
# usage: archive-timetable.sh NAME URL
set -euo pipefail

RELEASE=timetables
MEMBERS=(stop_times.txt trips.txt)
USER_AGENT="Mozilla/5.0"
RETRIES=5
RETRY_DELAY_S=30
MAX_TIME_S=300
HASH_LENGTH=12
NOTES="GTFS timetables of Renfe Cercanias and long distance, one asset per version: NAME-DATE-HASH.zip, with the UTC date it was first seen and the start of the sha256 of its contents. The files are stored unchanged.
Source: Renfe Data (data.renfe.com). Licence: Creative Commons Attribution 4.0 (CC BY 4.0)."

name=$1
url=$2
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
zip=$dir/timetable.zip

curl -fsSL --retry "$RETRIES" --retry-all-errors --retry-delay "$RETRY_DELAY_S" --max-time "$MAX_TIME_S" -A "$USER_AGENT" -o "$zip" "$url"
unzip -tqq "$zip" >&2
members=$(unzip -Z1 "$zip")
for member in "${MEMBERS[@]}"; do
  grep -qxF "$member" <<< "$members" || { echo "$name: $member is missing from the zip" >&2; exit 1; }
done
# Renfe's servers zip the same files into different bytes: hash the contents
hash=$(sort <<< "$members" | while read -r member; do echo "$member $(unzip -p "$zip" "$member" | shasum -a 256)"; done | shasum -a 256 | cut -c "1-$HASH_LENGTH")
echo "$(date -u +%T) [devlog] archive-timetable.checked name=$name hash=$hash" >&2

gh release view "$RELEASE" --repo "$GITHUB_REPOSITORY" > /dev/null 2>&1 ||
  gh release create "$RELEASE" --repo "$GITHUB_REPOSITORY" --title "$RELEASE" --latest=false --notes "$NOTES"
assets=$(gh release view "$RELEASE" --repo "$GITHUB_REPOSITORY" --json assets --jq '.assets[].name')
if grep -qE -- "-$hash\.zip$" <<< "$assets"; then
  echo "$name: version $hash is already archived"
  exit 0
fi
asset=$name-$(date -u +%F)-$hash.zip
mv "$zip" "$dir/$asset"
gh release upload "$RELEASE" "$dir/$asset" --repo "$GITHUB_REPOSITORY"
echo "$name: archived $asset"
