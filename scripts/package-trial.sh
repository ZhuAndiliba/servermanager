#!/usr/bin/env bash
set -euo pipefail

die() {
  printf 'package-trial: %s\n' "$*" >&2
  exit 1
}

if (( $# != 1 )) || [[ -z $1 ]]; then
  printf 'Usage: %s OUTPUT_DIR\n' "$0" >&2
  exit 2
fi

# Resolve existing ancestors before creating any directories, including symlinks.
resolve_output() {
  local path=$1 parent leaf
  if [[ -d $path ]]; then
    (cd -P -- "$path" && pwd -P)
    return
  fi
  [[ ! -e $path && ! -L $path ]] || return 1
  parent=$(dirname -- "$path") || return 1
  leaf=$(basename -- "$path") || return 1
  [[ $leaf != . && $leaf != .. ]] || return 1
  parent=$(resolve_output "$parent") || return 1
  printf '%s/%s\n' "${parent%/}" "$leaf"
}

repo_root=$(CDPATH= cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
backend=$repo_root/backend
trial_script=$repo_root/scripts/nexus-trial.sh
output=$1
[[ $output = /* ]] || output="$(pwd -P)/$output"
output=$(resolve_output "$output") || die "invalid output directory: $1"
case "$output" in
  "$repo_root"|"$repo_root"/*) die "output directory must be outside the repository: $output" ;;
esac
if [[ -d $output ]]; then
  [[ -r $output && -x $output ]] || die "cannot inspect output directory: $output"
  shopt -s dotglob nullglob
  entries=("$output"/*)
  (( ${#entries[@]} == 0 )) || die "output directory is not empty: $output"
  shopt -u dotglob nullglob
fi

[[ -f $trial_script && -r $trial_script ]] || die "missing or unreadable input: $trial_script"
command -v go >/dev/null || die 'go not found on PATH'
if command -v sha256sum >/dev/null; then
  checksum=(sha256sum)
elif command -v shasum >/dev/null; then
  checksum=(shasum -a 256)
else
  die 'sha256sum or shasum is required'
fi

artifacts=(nexus-trial-linux-amd64.tar.gz nexus-trial-linux-arm64.tar.gz nexus-trial.sh)
mkdir -p -- "$output"
# A single staging directory also prevents two builds from claiming the same output.
stage=$output/.nexus-trial-build
mkdir -m 700 -- "$stage" || die "cannot claim output directory: $output"
release=$stage/release
complete=false
cleanup() {
  local status=$? name
  if [[ $complete == false ]]; then
    for name in "${artifacts[@]}" SHA256SUMS; do
      if [[ "$release/$name" -ef "$output/$name" ]]; then
        rm -f -- "$output/$name" || status=1
      fi
    done
  fi
  rm -rf -- "$stage" || status=1
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

payload=$stage/payload
mkdir -p -- "$release" "$payload/migrations"
# Keep any Go module bookkeeping outside the checkout as well.
cp "$backend/go.mod" "$backend/go.sum" "$stage/"
cp "$backend/migrations/001_init.sql" "$backend/migrations/002_optional_metrics.sql" "$payload/migrations/"
cp -p "$trial_script" "$release/nexus-trial.sh"

for arch in amd64 arm64; do
  for name in serverd agent register-agent; do
    GOOS=linux GOARCH=$arch CGO_ENABLED=0 GOWORK=off \
      go -C "$backend" build -mod=readonly -modfile "$stage/go.mod" -trimpath -buildvcs=false \
      -o "$payload/$name" "./cmd/$name"
  done
  COPYFILE_DISABLE=1 tar --format ustar -czf "$release/nexus-trial-linux-$arch.tar.gz" -C "$payload" \
    serverd agent register-agent migrations/001_init.sql migrations/002_optional_metrics.sql
done

(cd -- "$release" && "${checksum[@]}" "${artifacts[@]}" > SHA256SUMS)
# Hard links in the same directory tree publish complete files without overwriting.
for name in "${artifacts[@]}" SHA256SUMS; do
  ln -- "$release/$name" "$output/"
done
complete=true
printf 'Trial packages written to %s\n' "$output"
