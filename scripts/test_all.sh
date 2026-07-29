#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

python3 -m unittest discover -s "$PROJECT_ROOT/tests" -v
python3 -m unittest discover -s "$PROJECT_ROOT/unity/Tests" -v
npm --prefix "$PROJECT_ROOT/threejs" test
npm --prefix "$PROJECT_ROOT/threejs" run build
