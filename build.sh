#!/bin/sh
set -e
cd "$(dirname "$0")"
npx esbuild src/main.js --bundle --loader:.svg=dataurl --minify --format=iife --target=es2020 --outfile=dist/game.js --log-level=warning
cp index.html dist/index.html
cp data/shibuya.json dist/shibuya.json
