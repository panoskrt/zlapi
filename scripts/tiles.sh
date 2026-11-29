#!/usr/bin/env bash
# Builds the local basemap (PLAN §6 `make tiles`, T-006; size budget is human gate H6):
#   frontend/public/tiles/greece.pmtiles   Greece bbox extracted from a Protomaps daily build
#   frontend/public/tiles/fonts/...        Noto Sans glyph ranges (Latin + Greek) for map labels
#
# Pins (override with env vars):
#   PROTOMAPS_BUILD  daily build date of https://build.protomaps.com/<date>.pmtiles. Protomaps keeps only
#                    recent builds; if the default 404s, pick a date from https://maps.protomaps.com/builds/
#   MAXZOOM          max zoom of the extract (default 14, ~ a few hundred MB for Greece; 15 roughly doubles it)
#   TILES_SHA256     optional expected sha256 of greece.pmtiles (an extract of the same build, bbox and
#                    zoom with the same CLI version is byte-identical, so pin it after the first run)
#
# The pmtiles CLI is pinned to v1.31.2 and verified against the sha256 digests GitHub publishes for the
# release assets. `pmtiles extract` reads only the byte ranges it needs, so the planet file is never
# downloaded in full. Network is required; never run in CI.
set -euo pipefail

PROTOMAPS_BUILD="${PROTOMAPS_BUILD:-20261128}"
MAXZOOM="${MAXZOOM:-14}"
TILES_SHA256="${TILES_SHA256:-}"
PMTILES_VERSION="1.31.2"
FONTS_COMMIT="028c18f713baecad011301ff7a69acc39bcc2ae7" # protomaps/basemaps-assets, 2025-10-31
BBOX="19.3,34.7,29.7,41.8"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT/frontend/public/tiles"
OUT="$OUT_DIR/greece.pmtiles"
TOOLS="$ROOT/frontend/node_modules/.cache/pmtiles-$PMTILES_VERSION" # gitignored
SOURCE_URL="https://build.protomaps.com/${PROTOMAPS_BUILD}.pmtiles"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; else shasum -a 256 "$1" | awk '{print $1}'; fi
}

case "$(uname -s)/$(uname -m)" in
  Darwin/arm64) asset="go-pmtiles-${PMTILES_VERSION}_Darwin_arm64.zip"; expected="40528f7f616fcbf91207cd48c8fc023d213f6d86c0cbf1f748732803d1880f3d" ;;
  Darwin/x86_64) asset="go-pmtiles-${PMTILES_VERSION}_Darwin_x86_64.zip"; expected="1f0dc02eee6c58312dd6c509faee1b5c32f0596568af1bf51f1b034e7a88a65b" ;;
  Linux/aarch64 | Linux/arm64) asset="go-pmtiles_${PMTILES_VERSION}_Linux_arm64.tar.gz"; expected="f8bd47e7ea866863489cad588fbaf2f31f42e5821f7a03f009b3769f05801cb1" ;;
  Linux/x86_64) asset="go-pmtiles_${PMTILES_VERSION}_Linux_x86_64.tar.gz"; expected="3ed7dbf4ec2e6dfe5e25b6f70d1ffc932729f93c86db353bf514dd71010a312f" ;;
  *) echo "unsupported platform: $(uname -s)/$(uname -m)" >&2; exit 1 ;;
esac

mkdir -p "$TOOLS" "$OUT_DIR"
if [[ ! -x "$TOOLS/pmtiles" ]]; then
  echo "Downloading pmtiles CLI v${PMTILES_VERSION} (${asset})"
  curl -fsSL -o "$TOOLS/$asset" "https://github.com/protomaps/go-pmtiles/releases/download/v${PMTILES_VERSION}/$asset"
  actual="$(sha256 "$TOOLS/$asset")"
  if [[ "$actual" != "$expected" ]]; then
    echo "sha256 mismatch for $asset: expected $expected, got $actual" >&2
    rm -f "$TOOLS/$asset"
    exit 1
  fi
  echo "sha256 ok: $asset"
  case "$asset" in
    *.zip) unzip -oq "$TOOLS/$asset" -d "$TOOLS" ;;
    *) tar -xzf "$TOOLS/$asset" -C "$TOOLS" ;;
  esac
  chmod +x "$TOOLS/pmtiles"
fi

echo "Extracting bbox $BBOX (maxzoom $MAXZOOM) from $SOURCE_URL"
tmp="$OUT.tmp"
"$TOOLS/pmtiles" extract "$SOURCE_URL" "$tmp" --bbox="$BBOX" --maxzoom="$MAXZOOM"
actual="$(sha256 "$tmp")"
if [[ -n "$TILES_SHA256" && "$actual" != "$TILES_SHA256" ]]; then
  echo "sha256 mismatch for greece.pmtiles: expected $TILES_SHA256, got $actual" >&2
  rm -f "$tmp"
  exit 1
fi
mv "$tmp" "$OUT"
echo "$actual  greece.pmtiles" > "$OUT.sha256"
echo "Wrote $OUT ($(du -h "$OUT" | awk '{print $1}'), sha256 $actual). Pin with TILES_SHA256=$actual"

# Glyphs: Basic Latin, Latin-1/Extended, Greek and Coptic, Cyrillic (neighbouring countries), Greek Extended, punctuation.
for font in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic"; do
  dir="$OUT_DIR/fonts/$font"
  mkdir -p "$dir"
  for range in 0-255 256-511 768-1023 1024-1279 7936-8191 8192-8447; do
    [[ -s "$dir/$range.pbf" ]] && continue
    curl -fsSL -o "$dir/$range.pbf" \
      "https://raw.githubusercontent.com/protomaps/basemaps-assets/${FONTS_COMMIT}/fonts/${font// /%20}/${range}.pbf"
  done
done
curl -fsSL -o "$OUT_DIR/fonts/OFL.txt" "https://raw.githubusercontent.com/protomaps/basemaps-assets/${FONTS_COMMIT}/fonts/OFL.txt"
echo "Fonts ready in $OUT_DIR/fonts"
