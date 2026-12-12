#!/usr/bin/env bash
# Kullanım: ./scripts/optimize-character.sh public/models/developer.raw.glb public/models/developer.glb
#
# Neden bu bayraklar?
#  - meshopt: iskelet + morph target + animasyon için Draco'dan daha güvenli (loader: MeshoptDecoder)
#  - webp: GLTFLoader EXT_texture_webp'yi doğrudan okur, ek transcoder gerekmez
#  - flatten/join/palette/instance/simplify KAPALI: varsayılan olarak AÇIK gelirler ve
#    parça adlarını (Cap, Hair_Short, Beard...), malzeme adlarını (MAT_*) ve kemik
#    hiyerarşisini bozarlar → özelleştirici ve bakış sistemi çalışmaz.
set -euo pipefail

IN="${1:?giriş .glb gerekli}"
OUT="${2:?çıkış .glb gerekli}"

npx --yes @gltf-transform/cli optimize "$IN" "$OUT" \
  --compress meshopt \
  --texture-compress webp \
  --texture-size 2048 \
  --flatten false \
  --join false \
  --palette false \
  --instance false \
  --simplify false

echo
echo "── Özet ──"
npx --yes @gltf-transform/cli inspect "$OUT" | head -60
