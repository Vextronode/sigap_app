#!/usr/bin/env bash
# Membangun file peta dasar SIGAP (PMTiles) dari build harian Protomaps (data OpenStreetMap).
#
# Hanya potongan wilayah yang diunduh (HTTP range request), bukan file dunia.
# Hasil:
#   <OUT_DIR>/regional-<versi>.pmtiles    India sampai Pasifik barat termasuk Australia, zoom 0-4
#                                     (peta gempa saat zoom jauh, ADR-053)
#   <OUT_DIR>/indonesia-<versi>.pmtiles   seluruh Indonesia, zoom 0-8 (konteks peta gempa)
#   <OUT_DIR>/pangandaran-z<N>-<versi>.pmtiles  Kabupaten Pangandaran, zoom 0-N (peta evakuasi);
#                                     zoom 15 memuat bangunan dan tempat bernama
#   <OUT_DIR>/manifest.json               versi, nama file, ukuran, sha256, dan sumber tiap file
#
# Pemakaian:
#   bash scripts/maps/build-basemap.sh [TANGGAL_BUILD] [OUT_DIR]
#   TANGGAL_BUILD: YYYYMMDD build harian Protomaps (default: nilai SOURCE_DATE di bawah)
#   OUT_DIR      : default apps/frontend/public/maps
#
# Membutuhkan CLI `pmtiles` (github.com/protomaps/go-pmtiles), sha256sum, dan python3.
# Data peta: (c) OpenStreetMap contributors, ODbL; basemap Protomaps.
set -euo pipefail

SOURCE_DATE="${1:-20261118}"
OUT_DIR="${2:-apps/frontend/public/maps}"
SOURCE_URL="https://build.protomaps.com/${SOURCE_DATE}.pmtiles"

# minLon,minLat,maxLon,maxLat
REGIONAL_BBOX="60,-50,180,45"
REGIONAL_MAXZOOM=4
INDONESIA_BBOX="94.9,-11.2,141.1,6.2"
INDONESIA_MAXZOOM=8
PANGANDARAN_BBOX="108.30,-7.90,108.90,-7.45"
# Beberapa nilai dipisah spasi menghasilkan beberapa varian (untuk perbandingan).
PANGANDARAN_MAXZOOMS="${PANGANDARAN_MAXZOOMS:-15}"

[[ "$SOURCE_DATE" =~ ^[0-9]{8}$ ]] || { echo "TANGGAL_BUILD harus YYYYMMDD" >&2; exit 1; }
command -v pmtiles >/dev/null || { echo "CLI pmtiles tidak ditemukan" >&2; exit 1; }

VERSION="${SOURCE_DATE}"
REGIONAL_FILE="regional-${VERSION}.pmtiles"
INDONESIA_FILE="indonesia-${VERSION}.pmtiles"

mkdir -p "$OUT_DIR"

echo "Sumber: $SOURCE_URL"
pmtiles extract "$SOURCE_URL" "$OUT_DIR/$REGIONAL_FILE" \
  --bbox="$REGIONAL_BBOX" --maxzoom="$REGIONAL_MAXZOOM"
pmtiles extract "$SOURCE_URL" "$OUT_DIR/$INDONESIA_FILE" \
  --bbox="$INDONESIA_BBOX" --maxzoom="$INDONESIA_MAXZOOM"
LAYER_ARGS=(regional "$REGIONAL_FILE" "$REGIONAL_BBOX" "$REGIONAL_MAXZOOM")
LAYER_ARGS+=(indonesia "$INDONESIA_FILE" "$INDONESIA_BBOX" "$INDONESIA_MAXZOOM")
for zoom in $PANGANDARAN_MAXZOOMS; do
  [[ "$zoom" =~ ^[0-9]+$ ]] || { echo "PANGANDARAN_MAXZOOMS harus angka" >&2; exit 1; }
  file="pangandaran-z${zoom}-${VERSION}.pmtiles"
  pmtiles extract "$SOURCE_URL" "$OUT_DIR/$file" --bbox="$PANGANDARAN_BBOX" --maxzoom="$zoom"
  LAYER_ARGS+=(pangandaran "$file" "$PANGANDARAN_BBOX" "$zoom")
done

python3 - "$OUT_DIR" "$VERSION" "$SOURCE_URL" "${LAYER_ARGS[@]}" <<'PY'
import hashlib, json, os, sys

out_dir, version, source = sys.argv[1:4]
rest = sys.argv[4:]
layers = []
for i in range(0, len(rest), 4):
    name, file, bbox, maxzoom = rest[i:i + 4]
    path = os.path.join(out_dir, file)
    with open(path, "rb") as fh:
        digest = hashlib.sha256(fh.read()).hexdigest()
    layers.append({
        "name": name,
        "file": file,
        "bbox": [float(v) for v in bbox.split(",")],
        "maxzoom": int(maxzoom),
        "bytes": os.path.getsize(path),
        "sha256": digest,
        "source": source,
    })

manifest = {"version": version, "source": source, "layers": layers}
with open(os.path.join(out_dir, "manifest.json"), "w") as fh:
    json.dump(manifest, fh, indent=2)
    fh.write("\n")
print(json.dumps(manifest, indent=2))
PY
