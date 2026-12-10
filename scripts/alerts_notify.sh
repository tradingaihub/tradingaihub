#!/usr/bin/env bash
# Sends the alerts selected by scripts/alerts_poll.mjs (poll job of .github/workflows/alerts-issues.yml).
# Reads new.jsonl, writes failed.txt (keys not confirmed delivered). The alert topic comes from NTFY_TOPIC and is never echoed.
# Every selected item is listed in failed.txt first; a key is removed only after its alert got ntfy http 200.
# So an early exit (missing topic, curl transport error, a bad row) leaves the undelivered items in failed.txt
# and the next poll retries them. The saved poll time is written only when failed.txt exists: it advances to the
# end of the window when failed.txt is empty, and is held back to just before the oldest undelivered item otherwise.
set -uo pipefail
NEW_FILE=${NEW_FILE:-new.jsonl}
FAILED_FILE=${FAILED_FILE:-failed.txt}
rm -f "$FAILED_FILE"
if [ ! -f "$NEW_FILE" ] || ! jq -r '.key // empty' "$NEW_FILE" > "$FAILED_FILE.pre" 2>/dev/null; then
  rm -f "$FAILED_FILE.pre"
  echo "could not read the selected alerts; the poll time is not stored"
  exit 1
fi
mv "$FAILED_FILE.pre" "$FAILED_FILE"
[ -n "${NTFY_TOPIC:-}" ] || { echo "NTFY_TOPIC missing"; exit 1; }
while IFS= read -r row; do
  repo=$(printf '%s' "$row" | jq -r .repo)
  key=$(printf '%s' "$row" | jq -r .key)
  url=$(printf '%s' "$row" | jq -r .url | tr -d '\r\n')
  user=$(printf '%s' "$row" | jq -r .user | tr -d '\r\n')
  raw_title=$(printf '%s' "$row" | jq -r .title)
  is_pr=$(printf '%s' "$row" | jq -r .is_pr)
  name="$(printf '%s' "$raw_title" | tr -d '\r\n' | cut -c1-120)"
  if [ "$repo" = "$GITHUB_REPOSITORY" ]; then
    if [ "$is_pr" = "true" ]; then
      hdr="New pull request"; tags="mailbox_with_mail"
    elif printf '%s' "$raw_title" | grep -q '^\[Submit\]'; then
      hdr="New tool submission"; tags="toolbox"
    else
      hdr="New issue"; tags="inbox"
    fi
  elif [ "$is_pr" = "true" ]; then
    hdr="New awesome-list PR"; tags="mailbox_with_mail"
  elif printf '%s' "$raw_title" | grep -q '^\[Submit\]'; then
    hdr="New awesome-list submission"; tags="toolbox"
  else
    hdr="New awesome-list issue"; tags="inbox"
  fi
  printf '%s\nby @%s\n%s\n' "$name" "$user" "$url" > msg.txt
  code=$(curl -sS --max-time 20 --retry 2 -o /dev/null -w '%{http_code}' \
    -H "Title: $hdr" -H "Tags: $tags" -H "Priority: 3" -H "Click: $url" \
    --data-binary @msg.txt "https://ntfy.sh/$NTFY_TOPIC") || code=000
  echo "ntfy http $code"
  if [ "$code" = 200 ]; then
    awk -v k="$key" '$0 != k' "$FAILED_FILE" > "$FAILED_FILE.next" && mv "$FAILED_FILE.next" "$FAILED_FILE"
  fi
done < "$NEW_FILE"
[ ! -s "$FAILED_FILE" ] || { echo "$(wc -l < "$FAILED_FILE") alert(s) not delivered; they are retried on the next poll"; exit 1; }
