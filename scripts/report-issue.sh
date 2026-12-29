#!/usr/bin/env bash
# usage: report-issue.sh TITLE [BODY_FILE]   (body from stdin by default)
set -euo pipefail

ISSUE_LIMIT=1000
title=$1
body=$(cat "${2:--}")
run_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
report=$(printf '%s\n\n%s. Run: %s' "$body" "$(date -u +%F)" "$run_url")

number=$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --limit "$ISSUE_LIMIT" --json number,title |
  jq -r --arg title "$title" 'map(select(.title == $title)) | .[0].number // empty')

if [ -n "$number" ]; then
  echo "$(date -u +%T) [devlog] report-issue.comment number=$number" >&2
  gh issue comment "$number" --repo "$GITHUB_REPOSITORY" --body-file - <<< "$report"
else
  echo "$(date -u +%T) [devlog] report-issue.create title=$title" >&2
  gh issue create --repo "$GITHUB_REPOSITORY" --title "$title" --body-file - <<< "$report"
fi
