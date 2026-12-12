#!/usr/bin/env bash
# 0.20.0: squeeze the Blender exports in tools/raw (hangar, crew) into assets/models with gltfpack (meshopt).
# The game reads them with three's MeshoptDecoder. Run after make_hangar.py / make_crew.py.
set -euo pipefail
cd "$(dirname "$0")/.."
GP=${GLTFPACK:-/tmp/gp/gltfpack}
if [ ! -x "$GP" ]; then mkdir -p /tmp/gp; curl -sSL -o /tmp/gp/g.zip https://github.com/zeux/meshoptimizer/releases/download/v1.3/gltfpack-ubuntu.zip && unzip -o -q /tmp/gp/g.zip -d /tmp/gp && chmod +x /tmp/gp/gltfpack; GP=/tmp/gp/gltfpack; fi
for f in tools/raw/*.glb; do
  n=$(basename "$f"); "$GP" -i "$f" -o "assets/models/$n" -cc -kn -km -ke -kv -ac -af 0 -vpf -vtf 2>&1 | grep -v "quantized" || true
  printf '%-20s %9d -> %9d\n' "$n" "$(wc -c < "$f")" "$(wc -c < "assets/models/$n")"
done
