#!/usr/bin/env bash
# Checks what crowd-3d needs and says how to fix anything missing. Works on Linux and macOS.
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/crowd-3d" check
