#!/usr/bin/env bash
# Downloads a pinned Protomaps daily build and extracts the Greece bbox to
# frontend/public/tiles/greece.pmtiles (PLAN §6, T-006; size budget is human gate H6).
#
# Pins (override with env vars):
#   PROTOMAPS_BUILD   daily build date of https://build.protomaps.com/<date>.pmtiles
#   PMTILES_VERSION   go-pmtiles CLI release (https://github.com/protomaps/go-pmtiles/releases)
#   PMTILES_SHA256    expected sha256 of the CLI archive for this platform. When empty, the archive is
#                     verified against the release's published checksums.txt instead.
#   TILES_SHA256      optional expected sha256 of the extracted greece.pmtiles (extraction of the same
#                     build with the same CLI version is byte-identical, so pin it after the first run).
#
# `pmtiles extract` reads only the byte ranges it needs over HTTP, so the planet file is never
# downloaded in full. Network is required; never run in CI.
set -euo pipefail

PROTOMAPS_BUILD="${PROTOMAPS_BUILD:-20261101}"
PMTILES_VERSION="${PMTILES_VERSION:-1.28.0}"
PMTILES_SHA256="${PMTILES_SHA256:-}"
TILES_SHA256="${TILES_SHA256:-}"
BBOX="19.3,34.7,29.7,41.8"
MAXZOOM=15

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT/frontend/public/tiles"
OUT="$OUT_DIR/greece.pmtiles"
TOOLS="$ROOT/frontend/node_modules/.cache/pmtiles-$PMTILES_VERSION"  # gitignored
SOURCE_URL="https://build.protomaps.com/${PROTOMAPS_BUILD}.pmtiles"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | awk '{print $1}'; else shasum -a 256 "$1" | awk '{print $1}'; fi
}

case "$(uname -s)" in
  Linux) os="Linux" ;;
  Darwin) os="Darwin" ;;
  *) echo "unsupported OS: $(uname -s)" >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64 | amd64) arch="x86_64" ;;
  arm64 | aarch64) arch="arm64" ;;
  *) echo "unsupported architecture: $(uname -m)" >&2; exit 1 ;;
esac
if [[ "$os" == "Darwin" ]]; then ext="zip"; else ext="tar.gz"; fi
asset="go-pmtiles-${PMTILES_VERSION}_${os}_${arch}.${ext}"
release="https://github.com/protomaps/go-pmtiles/releases/download/v${PMTILES_VERSION}"

mkdir -p "$TOOLS" "$OUT_DIR"
if [[ ! -x "$TOOLS/pmtiles" ]]; then
  echo "Downloading pmtiles CLI v${PMTILES_VERSION} (${asset})"
  curl -fsSL -o "$TOOLS/$asset" "$release/$asset"
  actual="$(sha256 "$TOOLS/$asset")"
  if [[ -n "$PMTILES_SHA256" ]]; then
    expected="$PMTILES_SHA256"
  else
    curl -fsSL -o "$TOOLS/checksums.txt" "$release/checksums.txt"
    expected="$(awk -v f="$asset" '$2 == f {print $1}' "$TOOLS/checksums.txt")"
  fi
  if [[ -z "$expected" || "$actual" != "$expected" ]]; then
    echo "sha256 mismatch for $asset: expected '${expected}', got '${actual}'" >&2
    rm -f "$TOOLS/$asset"
    exit 1
  fi
  echo "sha256 ok: $asset"
  if [[ "$ext" == "zip" ]]; then unzip -oq "$TOOLS/$asset" -d "$TOOLS"; else tar -xzf "$TOOLS/$asset" -C "$TOOLS"; fi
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
echo "Wrote $OUT ($(du -h "$OUT" | awk '{print $1}'), sha256 $actual)"
echo "Pin it with TILES_SHA256=$actual for reproducible runs."
