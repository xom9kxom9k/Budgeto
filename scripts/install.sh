#!/usr/bin/env bash
set -euo pipefail

REPOSITORY="xom9kxom9k/Budgeto"
INSTALL_DIR="${BUDGETO_INSTALL_DIR:-$HOME/.local/bin}"

case "$(uname -s)" in
  Darwin) platform="macos" ;;
  Linux) platform="linux" ;;
  *) echo "Budgeto supports macOS and Linux through this installer." >&2; exit 1 ;;
esac

case "$(uname -m)" in
  x86_64)
    if [[ "$platform" == "macos" ]]; then
      echo "Intel Mac builds are not published. Use a source installation instead." >&2
      exit 1
    fi
    architecture="x64"
    ;;
  arm64|aarch64)
    if [[ "$platform" != "macos" ]]; then
      echo "Linux ARM builds are not published yet." >&2
      exit 1
    fi
    architecture="arm64"
    ;;
  *) echo "Unsupported processor architecture: $(uname -m)" >&2; exit 1 ;;
esac

archive="budgeto-${platform}-${architecture}.tar.gz"
url="https://github.com/${REPOSITORY}/releases/latest/download/${archive}"
temporary_dir="$(mktemp -d)"
trap 'rm -rf "$temporary_dir"' EXIT

echo "Downloading Budgeto for ${platform}/${architecture}..."
curl --fail --location --silent --show-error "$url" --output "$temporary_dir/$archive"
tar -xzf "$temporary_dir/$archive" -C "$temporary_dir"

mkdir -p "$INSTALL_DIR"
install -m 755 "$temporary_dir/budgeto" "$INSTALL_DIR/budgeto"
echo "Budgeto installed: $INSTALL_DIR/budgeto"

case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *) echo "Add $INSTALL_DIR to PATH, then run: budgeto" ;;
esac
