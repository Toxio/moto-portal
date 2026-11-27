#!/bin/sh
# Run with the API and other writers stopped. PG* selects the database.
set -eu
umask 077
: "${PGDATABASE:?set PGDATABASE}" "${MEDIA_DIRECTORY:?set MEDIA_DIRECTORY}"
action=${1:?expected backup or restore}
archive=${2:?expected an archive directory}
case "$archive" in /*) ;; *) echo "Use an absolute archive path" >&2; exit 1 ;; esac
cd "$MEDIA_DIRECTORY"
media=$(pwd -P)

case "$action" in
  backup)
    # Reserve a new directory. A failed backup never publishes a checksum manifest.
    mkdir "$archive"
    cd "$archive"
    pg_dump --format=custom --no-owner --no-acl --file=database.dump
    tar czf media.tar.gz -C "$media" .
    sha256sum database.dump media.tar.gz > SHA256SUMS.tmp
    mv SHA256SUMS.tmp SHA256SUMS
    ;;
  restore)
    cd "$archive"
    sha256sum -c SHA256SUMS
    # Restore only into a separately provisioned, empty database and volume.
    tables=$(psql -XAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM information_schema.tables WHERE table_schema NOT IN ('information_schema','pg_catalog')")
    if [ "$tables" != 0 ] || [ -n "$(ls -A "$media")" ]; then
      echo "Restore needs an empty database and media directory" >&2
      exit 1
    fi
    tar xzf media.tar.gz -C "$media"
    pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname="$PGDATABASE" database.dump
    ;;
  *) echo "Use backup or restore" >&2; exit 1 ;;
esac
