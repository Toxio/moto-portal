#!/bin/sh
# Invoke from cron or by hand; the timestamped snapshot lands in BACKUP_DIRECTORY.
set -eu
env_file=${1:?pass the absolute path to the release env file}
project_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
dc() { docker compose --env-file "$env_file" -f "$project_dir/compose.yaml" "$@"; }

running=$(dc ps --status running -q api)
if [ -n "$running" ]; then
  dc stop api
  trap 'dc start api' EXIT
  trap 'exit 1' HUP INT TERM
fi
snapshot=$(date -u +%Y%m%dT%H%M%SZ)
dc run --rm snapshot backup "/backups/$snapshot"
echo "Saved $snapshot"
