#!/bin/sh
set -e

echo "Syncing Prisma schema..."
npx prisma db push --skip-generate

echo "Starting AuthX server..."
exec "$@"
