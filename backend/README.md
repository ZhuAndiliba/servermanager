# 控制端：验证第一条采样

已实现的是**登记 → Linux 探针只读采样 → 单机凭据鉴权 → PostgreSQL 入库并更新时间**。前端仍使用演示数据。

## Linux 一键试跑

用一台 Ubuntu / Debian 测试机即可。需要 Linux `amd64` 或 `arm64`、`curl` 和本机 Docker Engine 28+；以能访问 Docker 的普通用户运行，不用安装 Go、Git 或 PostgreSQL 客户端。

```sh
curl -fsSLo nexus-trial.sh https://github.com/ZhuAndiliba/servermanager/releases/download/probe-trial-v0.1.0/nexus-trial.sh && bash nexus-trial.sh
```

脚本从固定试跑版本下载对应架构的二进制并检查 SHA-256。它以临时容器启动 PostgreSQL，在本机运行控制端和只读探针，等两条真实采样入库后显示最新 CPU、内存、根文件系统用量和心跳。数据库和控制端仅绑定回环地址。不装常驻服务，不连接真实服务器，不改变现有数据库。退出时清理本次的进程、容器、临时数据库和令牌；首次拉取的 Docker 镜像会保留。

## 从源码运行

需要 Go 1.23+、PostgreSQL 16。以下命令从仓库根目录运行。Compose 的数据库密码只适用于本地开发。控制端直接读取进程环境，不会自动加载 `.env`；要覆盖默认值请先 `export DATABASE_URL=...`。

```sh
docker compose up -d --wait postgres
```

首次创建数据库卷会按文件名执行 `backend/migrations/` 内的 SQL。**已有卷不会重跑初始化**：若之前已应用 001，只补一次 002，无需删除数据卷。

```sh
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U servermanager -d servermanager < backend/migrations/002_optional_metrics.sql
```

启动控制端（默认只监听 `127.0.0.1:8080`）：

```sh
go -C backend run ./cmd/serverd
```

在第二个终端登记测试机，令牌只输出一次。重复 ID 会报错，不轮换旧凭据。数据库仅保存令牌的 SHA-256 哈希。不要把令牌写进仓库、URL 或业务日志。

```sh
TOKEN=$(go -C backend run ./cmd/register-agent -id test-01 -name '测试服务器' -hostname test-01)
printf 'Authorization: Bearer %s\n' "$TOKEN" | curl -i --header @- \
  -H 'Content-Type: application/json' \
  --data '{"cpu_percent":12.5,"mem_used_bytes":2147483648,"mem_total_bytes":8589934592,"disk_used_bytes":10737418240,"disk_total_bytes":42949672960}' \
  http://127.0.0.1:8080/api/v1/agents/test-01/samples
```

预期 `204 No Content`。查询入库结果：

```sh
docker compose exec -T postgres psql -U servermanager -d servermanager -c "SELECT m.server_id,m.cpu_percent,m.sampled_at,s.last_heartbeat_at FROM metric_samples m JOIN servers s ON s.id=m.server_id WHERE m.server_id='test-01' ORDER BY m.id DESC LIMIT 1;"
```

## 在 Ubuntu / Debian 运行探针

在 Linux 上用同一个普通用户编译和运行即可，不需要 sudo、SSH 密钥或 Docker 权限。控制端可用登记命令签发一个**新的主机 ID**（不要与手工样例共用 ID）。例如在主控与探针都运行于同一台 Linux 测试机时，从仓库根目录运行：

```sh
mkdir -p backend/bin
umask 077
go -C backend build -o bin/agent ./cmd/agent
(set -C; go -C backend run ./cmd/register-agent -id linux-lab -name 'Linux 测试机' > backend/bin/linux-lab.token) &&
  ./backend/bin/agent -server http://127.0.0.1:8080 -id linux-lab -token-file backend/bin/linux-lab.token
```

若探针在另一台机器，只在控制端登记。将二进制和凭据通过可信渠道交给运行探针的用户，令牌文件仅限该用户读取（如 `chmod 600`）。`-server` 指向主控 HTTPS 地址，只接受源站（例如 `https://monitor.example.com`）；HTTP 仅用于数字回环地址的本机测试。探针验证 TLS 证书，不跟随 HTTP 重定向，不监听入站端口。

默认每 15 秒采集并上报（可用 `-interval` 调整）。启动后第一轮只记录 CPU 基线。CPU 取两次 `/proc/stat` 的整机计数差，内存已用为 `MemTotal - MemAvailable`，磁盘只测 `/` 所在文件系统，不汇总其他挂载点。磁盘已用按 `statfs` 的总块数减空闲块数计算；含保留块的文件系统上，按总容量算的百分比可能和 `df` 的 `Use%` 不同。在容器内运行只适合验通流程，观测范围不保证是宿主机或容器配额。

任一必填指标不可用就跳过整轮，不以零补缺；因此最后心跳只代表**最后成功入库的有效采样**。断网不缓存、不补传旧读数，下一轮会继续上报新采样；收到 `401` 停止并提示检查主机 ID 与凭据。停探针后可以用上一节的 SQL 确认采样和心跳不再推进。

## 接口约定

- `POST /api/v1/agents/{serverID}/samples`，`Authorization: Bearer <该主机令牌>`。路径中的 ID 必须与凭据匹配，不接受客户端指定的主机 ID 字段或时间戳。
- 请求为不超过 4 KiB 的 JSON 对象。以上五个字段全部必填；CPU 为 0–100 的百分比，容量为整数字节，`total > 0` 且 `0 ≤ used ≤ total`。不接收额外或重复字段。
- `sampled_at` 目前表示数据库接收时间，不支持离线补传。每个有效请求新增一条采样（重试不去重）；只有入库成功才更新最后心跳。未上报的网络和负载存为 `NULL`，不是零。
- `400` 参数或采样无效，`401` 无效凭据（未知主机和串用令牌相同），`413` 请求过大，`415` 类型错误，`503` 暂时无法写入。`GET /healthz` 是进程存活检查，不代表数据库一定可写。
- 跨主机前必须在可信反向代理终止 HTTPS；不要将测试用 HTTP 监听、开发数据库或管理凭据直接暴露到公网。当前没有公开登记接口。

## 开发测试

`go -C backend test ./...` 运行处理器测试；设置 `TEST_DATABASE_URL` 指向专用测试库后再运行 `go -C backend test -count=1 ./...`，会额外进行真实 HTTP + PostgreSQL 集成检查。测试使用独立临时 schema 验证入库、跨机拒绝以及插入失败后的心跳回滚，并在结束后删除该 schema。
