#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

release_url='https://github.com/ZhuAndiliba/servermanager/releases/download/probe-trial-v0.1.0'
pg_image='postgres:16-alpine'
server_id='linux-trial'
workdir=''
pg_name=''
server_pid=''
agent_pid=''
local_bundle=''

fail() { printf '试跑失败：%s\n' "$*" >&2; exit 1; }
cleanup() {
  local rc=$?
  trap - EXIT INT TERM
  if [[ "$rc" != 0 && -n "$workdir" ]]; then
    for log in "$workdir/serverd.log" "$workdir/agent.log"; do
      if [[ -s "$log" ]]; then printf '\n--- %s ---\n' "${log##*/}" >&2; tail -n 8 -- "$log" >&2 || true; fi
    done
  fi
  local pid
  for pid in "$agent_pid" "$server_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ -n "$pg_name" ]] && ! docker rm -fv "$pg_name" >/dev/null 2>&1; then
    printf '无法确认 PostgreSQL 容器已清理，请检查：%s\n' "$pg_name" >&2
    if [[ "$rc" = 0 ]]; then rc=1; fi
  fi
  if [[ -n "$workdir" ]]; then rm -rf -- "$workdir"; fi
  exit "$rc"
}

if [[ "$#" == 2 && "$1" == '--from-dir' ]]; then
  local_bundle=$(cd -- "$2" && pwd -P) || fail '无法打开本地发布包目录。'
elif [[ "$#" != 0 ]]; then
  fail '用法：bash nexus-trial.sh [--from-dir <本地发布包目录>]'
fi
[[ "$(uname -s)" == Linux ]] || fail '请在 Ubuntu / Debian 测试机运行，不是在 Mac 上运行。'
(( EUID != 0 )) || fail '请用能访问本机 Docker 的普通用户运行，不要用 root 执行试跑脚本。'
case "$(uname -m)" in
  x86_64) arch=amd64 ;;
  aarch64 | arm64) arch=arm64 ;;
  *) fail '仅支持 Linux amd64 / arm64。' ;;
esac
for tool in docker curl sha256sum tar; do command -v "$tool" >/dev/null || fail "缺少 $tool，请先安装。"; done
# All temporary services must run on this machine, never on a remote Docker context.
endpoint=${DOCKER_HOST:-}
if [[ -z "$endpoint" || -n "${DOCKER_CONTEXT:-}" ]]; then
  endpoint=$(docker context inspect --format '{{.Endpoints.docker.Host}}') || fail '无法读取 Docker context。'
fi
[[ "$endpoint" == unix://* ]] || fail '请选择本机 Docker context（Unix socket）。'
docker_version=$(docker info --format '{{.ServerVersion}}') || fail 'Docker 未运行或当前用户没有访问权限。'
[[ "$docker_version" =~ ^([0-9]+)\. ]] && (( BASH_REMATCH[1] >= 28 )) || fail '为避免旧版 Docker 的回环端口暴露问题，试跑要求 Docker Engine 28 或更新版本。'

workdir=$(mktemp -d "${TMPDIR:-/tmp}/nexus-trial.XXXXXXXX")
[[ "$workdir" == /* ]] || workdir="$PWD/$workdir"
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cd "$workdir"

fetch() {
  if [[ -n "$local_bundle" ]]; then
    cp -- "$local_bundle/$1" "$1"
    return
  fi
  curl -q -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 10 --max-time 180 \
    --retry 2 --retry-max-time 200 "$release_url/$1" -o "$1"
}
archive="nexus-trial-linux-$arch.tar.gz"
printf '1/3 下载并校验 %s 试跑包…\n' "$arch"
fetch SHA256SUMS && fetch "$archive" || fail '无法下载 GitHub Release 资产。'
awk -v file="$archive" '$2 == file { print; count++ } END { if (count != 1) exit 1 }' SHA256SUMS > archive.sha256 || fail '发布包缺少唯一校验项。'
sha256sum --check --status archive.sha256 || fail '发布包 SHA-256 校验未通过。'
tar -xzf "$archive"

printf '2/3 启动临时 PostgreSQL 和控制端（仅回环地址）…\n'
db_password=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
[[ "${#db_password}" == 48 ]] || fail '无法生成临时数据库密码。'
pg_candidate="nexus-trial-${workdir##*.}"
pg_name=$(POSTGRES_PASSWORD="$db_password" docker create --name "$pg_candidate" \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev \
  -p 127.0.0.1::5432 -e POSTGRES_PASSWORD -e POSTGRES_USER=nexus_trial -e POSTGRES_DB=nexus_trial "$pg_image") || fail '无法创建临时 PostgreSQL 容器。'
docker start "$pg_name" >/dev/null || fail '临时 PostgreSQL 启动失败。'
pg_endpoint=$(docker port "$pg_name" 5432/tcp)
[[ "$pg_endpoint" =~ ^127\.0\.0\.1:[0-9]+$ ]] || fail '没有取得数据库的回环地址。'
psql() { docker exec -i "$pg_name" psql -X -v ON_ERROR_STOP=1 -U nexus_trial -d nexus_trial "$@"; }
for ((i=0; ; i++)); do
  if docker exec "$pg_name" pg_isready -h 127.0.0.1 -U nexus_trial -d nexus_trial >/dev/null 2>&1; then break; fi
  (( i < 59 )) || fail '等待 PostgreSQL 就绪超时。'
  sleep 1
done
for migration in migrations/*.sql; do psql -q < "$migration" || fail '迁移执行失败。'; done
export DATABASE_URL="postgres://nexus_trial:$db_password@$pg_endpoint/nexus_trial?sslmode=disable"
SERVERD_ADDR=127.0.0.1:0 ./serverd > serverd.log 2>&1 &
server_pid=$!
for ((i=0; ; i++)); do
  addr=$(awk '/serverd listening on 127[.]0[.]0[.]1:/ { print $NF; exit }' serverd.log)
  if [[ "$addr" =~ ^127\.0\.0\.1:[0-9]+$ ]] && curl -q --noproxy '*' -fsS --max-time 2 "http://$addr/healthz" >/dev/null 2>&1; then break; fi
  kill -0 "$server_pid" 2>/dev/null || fail '控制端已退出。'
  (( i < 14 )) || fail '等待控制端就绪超时。'
  sleep 1
done
./register-agent -id "$server_id" -name 'Linux trial' > agent.token || fail '登记试跑节点失败。'
unset DATABASE_URL db_password

printf '3/3 启动只读探针，等待两条真实采样…\n'
./agent -server "http://$addr" -id "$server_id" -token-file "$workdir/agent.token" -interval 2s > agent.log 2>&1 &
agent_pid=$!
for ((i=0; ; i++)); do
  count=$(psql -qAt -c "SELECT count(*) FROM metric_samples WHERE server_id='linux-trial';") || fail '无法检查已入库的采样。'
  if (( count >= 2 )); then break; fi
  kill -0 "$agent_pid" 2>/dev/null || fail '探针已退出。'
  (( i < 29 )) || fail '没有在 30 秒内收到两条采样。'
  sleep 1
done
psql -P pager=off -c "SELECT m.sampled_at AT TIME ZONE 'UTC' AS sampled_utc, round(m.cpu_percent::numeric, 1) AS cpu_pct,
  pg_size_pretty(m.mem_used_bytes) AS memory_used, pg_size_pretty(m.disk_used_bytes) AS root_used,
  s.last_heartbeat_at AT TIME ZONE 'UTC' AS heartbeat_utc
FROM metric_samples m JOIN servers s ON s.id=m.server_id
WHERE m.server_id='linux-trial' ORDER BY m.sampled_at DESC, m.id DESC LIMIT 1;" || fail '无法读取最新采样。'
printf '试跑通过：收到真实 Linux 采样。退出时清理临时服务和数据；不保留监控进程。\n'
