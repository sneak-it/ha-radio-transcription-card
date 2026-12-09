#!/bin/sh
# Runs the browser checks; CHROME picks the browser binary.
page="file://$(cd "$(dirname "$0")" && pwd)/test.html"
results="$("${CHROME:-google-chrome}" --headless --no-sandbox --allow-file-access-from-files \
  --virtual-time-budget=300000 --dump-dom "$page" | grep -E '^(PASS|FAIL|DONE) ')"
printf '%s\n' "$results"
printf '%s\n' "$results" | grep -q '^DONE ' && ! printf '%s\n' "$results" | grep -q '^FAIL '
