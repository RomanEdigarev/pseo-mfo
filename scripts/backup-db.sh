#!/bin/sh
set -eu

if [ "$#" -ne 1 ]; then
    printf 'Usage: %s BACKUP_DIR\n' "$0" >&2
    exit 2
fi

umask 077
mkdir -p -- "$1"
directory=$(cd -- "$1" && pwd)
archive="$directory/app-db-$(date -u +%Y%m%dT%H%M%SZ)-$$.dump"
temporary=$(mktemp "$directory/.app-db.XXXXXXXX")
trap 'rm -f -- "$temporary"' EXIT
trap 'exit 1' HUP INT TERM

docker compose exec -T db sh -ec 'pg_dump --format=custom --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' > "$temporary"
docker compose exec -T db pg_restore --list < "$temporary" > /dev/null
mv -- "$temporary" "$archive"
printf '%s\n' "$archive"
