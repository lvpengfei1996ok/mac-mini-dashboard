#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
mkdir -p .runtime
clang -std=c11 -O2 -Wall -Wextra -Werror tools/sensors.c -framework IOKit -framework CoreFoundation -o ".runtime/sensors-$$"
mv ".runtime/sensors-$$" .runtime/sensors
# The standalone helper remains available when Node headers are not installed.
inc="$(node -p "require('path').resolve(process.execPath,'../../include/node')")"
if [ -f "$inc/node_api.h" ]; then
 clang -std=c11 -O2 -Wall -Wextra -Werror -DPANEL_NODE -I"$inc" -bundle -undefined dynamic_lookup tools/sensors.c -framework IOKit -framework CoreFoundation -o ".runtime/sampler-$$.node"
 mv ".runtime/sampler-$$.node" .runtime/sampler.node
fi
