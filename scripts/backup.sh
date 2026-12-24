#!/usr/bin/env bash
set -euo pipefail
# NEON RUSH ARENA 2.0 — Free Automated Database Backup Script
BACKUP_DIR="${BACKUP_DIR:-./backups}"
DB_PATH="${DB_PATH:-./arena.sqlite}"
STAMP="$(date -u +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

if [ -f "$DB_PATH" ]; then
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$DB_PATH" ".backup '$BACKUP_DIR/arena_$STAMP.sqlite'"
  else
    cp "$DB_PATH" "$BACKUP_DIR/arena_$STAMP.sqlite"
  fi
  gzip -f "$BACKUP_DIR/arena_$STAMP.sqlite"
  echo "SQLite backup written: $BACKUP_DIR/arena_$STAMP.sqlite.gz"
fi

if [ -n "${DATABASE_URL:-}" ] && command -v pg_dump >/dev/null 2>&1; then
  pg_dump "$DATABASE_URL" | gzip > "$BACKUP_DIR/postgres_$STAMP.sql.gz"
  echo "PostgreSQL backup written: $BACKUP_DIR/postgres_$STAMP.sql.gz"
fi

# Retain last 14 backups to stay well within free storage limits
find "$BACKUP_DIR" -type f -name "*.gz" -mtime +14 -delete || true
