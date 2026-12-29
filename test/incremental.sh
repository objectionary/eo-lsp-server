#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2024-2026 Objectionary.com
# SPDX-License-Identifier: MIT

set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -pR Makefile Eo.g4 package.json tsconfig.json antlr4 src "$work/"
ln -s "$PWD/node_modules" "$work/node_modules"
cd "$work"
make build
marker=EO_INCREMENTAL_PROBE
printf '\nconsole.debug("%s");\n' "$marker" >> src/server.ts
make build
for file in tsc-compiled/src/server.js compiled/server.js dist/index.js; do
    grep -Fq "$marker" "$file" || {
        echo "Missing marker in $file" >&2
        exit 1
    }
done
