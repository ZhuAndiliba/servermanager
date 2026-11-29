# NEXUS · ServerManager

> 面向个人与小团队的多主机运维控制台：**只读探针监控 + 项目/服务/部署资产建模 + 确认式 SSH 运维 + 主服务器本地 Claude 协同排查**。

[![Stage](https://img.shields.io/badge/stage-v0.1%20active%20development-2563eb)](#开发路线图)
[![Frontend](https://img.shields.io/badge/frontend-Vue%203%20%2B%20TypeScript%20%2B%20Bun-10b981)](#技术栈)
[![Backend](https://img.shields.io/badge/backend-Go%20%2B%20PostgreSQL-0ea5e9)](#技术栈)

---

## 为什么做 NEXUS

传统服务器面板往往把监控、容器、站点和命令执行揉成一团：要么在每台被管机器上装很重的高权限 Agent，要么只盯单台机器、看不清一个业务项目究竟跨了几台主机跑了哪些实例。

NEXUS 围绕三条核心原则设计：

1. **清晰的资产拓扑，而不是扁平的机器列表**  
   以 **`项目 → 服务 → 部署实例 → 服务器`** 为核心数据关系。同一台机器可以跑多个项目，同一个服务也可以跨香港、东京等多台机器以 Docker 容器或 systemd 单元同时运行；域名单独关联服务入口，并将 DNS 解析、HTTP 可达性、TLS 证书到期与注册域到期作为独立观测项。
2. **读写分离的最小权限安全边界**  
   每台被管机器只运行轻量的**只读探针 `agent`**（单二进制文件，systemd 托管），仅主动通过 HTTPS 上报心跳和系统指标，**不接收远程任意命令，也不索取 Docker 管理权限**。真正的运维变更统一由主服务器控制端 `serverd` 通过 SSH 发起，强制二次确认并记录审计日志与复检结果。
3. **嵌入工作流的主服务器 Claude 运维助手**  
   面板直接桥接主服务器本地已安装的 Claude，在任何页面（主机概览、服务详情、域名、告警）一键打开侧边快捷聊天抽屉，自动携带当前页面上下文快照；会话持久化到 PostgreSQL 并绑定原页面范围，支持跨页面、跨设备（电脑/手机）随时续聊，前期默认只读辅助排查。

---

## 系统架构

```mermaid
flowchart LR
    UI["Vue 3 管理面板<br/>Desktop & Mobile"] <-->|"REST API / SSE 实时推送"| Serverd["serverd 控制端 (Go)<br/>主服务器"]

    subgraph MainServer["主服务器"]
        Serverd <--> PG[("PostgreSQL 16<br/>资产 / 指标 / 会话 / 审计")]
        Serverd <-->|"stream-json / --resume"| Claude["主服务器本地 Claude CLI<br/>上下文注入 · 辅助排查"]
    end

    Agent1["只读探针 agent (Go)<br/>香港 · Web 01"] -->|"HTTPS 主动上报心跳与指标"| Serverd
    Agent2["只读探针 agent (Go)<br/>东京 · App 02"] -->|"HTTPS 主动上报心跳与指标"| Serverd
    Serverd -.->|"SSH 确认后执行变更 & 复检"| Agent1
    Serverd -.->|"SSH 确认后执行变更 & 复检"| Agent2
```

---

## 核心功能

### 1. 全局运维视角
- **服务器总览**：多区域节点在线状态、探针心跳、SSH 连通性、CPU / 内存 / 磁盘 / 带宽实时概览与分组筛选。
- **告警中心**：统一汇总探针失联、磁盘告警、站点 HTTP 异常与连接故障，点击直达对应主机与故障模块。
- **服务目录**：按业务项目与服务查看运行实例分布、实例健康状态与外部入口检查。
- **域名资产**：对比预期解析与主服务器观测解析，独立跟踪站点 HTTP 快照、TLS 证书到期日与域名注册到期日。

### 2. 单机深度视图
每台主机提供完整分组视图：
- **监控**：概览与资源趋势、主机事件
- **资源与服务**：磁盘挂载与容量、systemd 系统服务、Docker 容器、网络与监听端口
- **站点与访问**：网站与 Nginx 配置/日志、SSH 连接与公钥管理
- **记录**：所有变更与复检的操作审计记录

### 3. 嵌入式 Claude 快捷聊天
- **随时唤起**：桌面端侧栏底部、移动端顶栏以及单机详情页均提供快捷聊天入口。
- **范围锁定**：会话自动记录发起时的页面上下文（如「香港 · Web 01 / 概览」），从其他页面恢复历史会话时仍保持原有范围，不会串台。
- **持久化续聊**：原型阶段使用浏览器本地存储验证交互，后端接入后将统一切换至 PostgreSQL + `claude --resume` 实现多端同步。

---

## 技术栈

| 层级 | 技术选型 | 说明 |
|---|---|---|
| **前端面板** | Vue 3 + TypeScript + Vite + Tailwind CSS v4 + shadcn-vue / Reka UI | 暗色运维界面，桌面/移动端自适应，Bun 管理依赖与构建 |
| **主控后端 (`serverd`)** | Go (`net/http`) + PostgreSQL 16 | 单体清晰分模块（资产监控、Claude 桥接、SSH 执行、审计），REST + SSE |
| **主机探针 (`agent`)** | Go 单文件静态编译 | 支持 Linux `amd64` / `arm64`，零外部运行时依赖，只读采集上报 |
| **AI 协同** | 主服务器本地 Claude CLI | 通过流式输出与会话 ID 续聊接入面板，结合服务器实时快照辅助排障 |

---

## 仓库结构

```text
servermanager/
├── src/                        # Vue 3 前端管理台
│   ├── views/                  # 服务器总览、单机详情、服务目录、域名资产
│   ├── components/             # 布局壳层、监控图表、快捷聊天抽屉、UI 组件
│   ├── composables/            # 聊天会话状态、操作确认流等组合式逻辑
│   ├── router/                 # 路由与单机子视图配置
│   └── mocks/                  # 当前原型阶段的演示数据与上下文快照
├── backend/                    # Go 后端与探针
│   ├── cmd/
│   │   ├── serverd/            # 主服务器控制端入口
│   │   └── agent/              # 被管主机只读探针入口
│   ├── internal/
│   │   ├── api/                # HTTP 路由与处理器
│   │   └── config/             # 环境变量与配置加载
│   ├── migrations/
│   │   └── 001_init.sql        # PostgreSQL 核心表结构
│   └── go.mod
├── docker-compose.yml          # 本地 PostgreSQL 16 开发环境
├── .env.example                # 环境变量配置模板
└── package.json
```

---

## 核心数据模型

初始化迁移脚本见 [`backend/migrations/001_init.sql`](backend/migrations/001_init.sql)，包含以下核心表：

- **资产与拓扑**：`projects`、`services`、`servers`、`deployments`（连接服务、主机与具体容器/systemd 实例）、`domains`
- **监控时序**：`metric_samples`（按 `(server_id, sampled_at DESC)` 建索引）
- **Claude 会话**：`chat_sessions`（含 `scope_*` 与 `claude_session_id`）、`chat_messages`
- **操作审计**：`operation_logs`（记录发起人、确认时间、执行状态与输出）

---

## 快速开始

### 1. 运行前端原型（立即可体验）

当前前端已包含完整可交互的暗色面板原型与快捷聊天抽屉（本地模拟数据）：

```bash
bun install
bun run dev
```

打开终端输出的地址（默认 `http://127.0.0.1:5173`）即可体验多机总览、单机详情、服务/域名视图与 Claude 聊天原型。

### 2. 启动本地数据库与后端骨架

**当前可用：** [Linux 一键试跑](backend/README.md#linux-一键试跑)可验证只读探针采集 CPU、内存和根文件系统，并真实上报到 PostgreSQL；无需在测试机安装 Go。前端尚未接入真实读数。

1. 复制环境变量配置：
   ```bash
   cp .env.example .env
   ```
2. 启动 PostgreSQL 16（新卷会自动执行所有初始化 SQL；已有卷的升级方式见后端说明）：
   ```bash
   docker compose up -d
   ```
3. 启动控制端 `serverd`（需 Go 1.23+）：
   ```bash
   cd backend
   go run ./cmd/serverd
   ```
   健康检查：`curl http://127.0.0.1:8080/healthz`
4. 按 [后端说明](backend/README.md#在-ubuntu--debian-运行探针) 在 Ubuntu / Debian 上运行只读探针 `agent`。

---

## 开发路线图

- [x] **Phase 0 · 产品原型与仓库初始化**
  - 完成多机总览、告警中心、单机 9 大视图、服务目录与域名资产前端交互原型
  - 完成嵌入式 Claude 快捷聊天抽屉与范围锁定续聊原型
  - 完成 Go 控制端/探针目录骨架、PostgreSQL 核心表结构与 Docker 开发编排
- [ ] **Phase 1 · 探针与真实只读监控闭环**
  - 接入 PostgreSQL（`pgx`）与真实 REST / SSE 接口
  - 已实现 Linux 探针的 CPU、内存、根文件系统采集与认证上报；网络采样与心跳超时展示待接入
  - 将前端首页与单机概览从演示数据切换至真实后端
- [ ] **Phase 2 · 主服务器 Claude 桥接与跨端会话同步**
  - 在 `serverd` 桥接主服务器本地 Claude CLI（SSE 流式输出 + `--resume` 续聊）
  - 将页面资产/告警实时状态注入对话上下文，会话历史全面迁移至 PostgreSQL
- [ ] **Phase 3 · 确认式 SSH 运维与操作审计**
  - 实现 SSH 连接管理、服务/容器/Nginx 巡检与二次确认写操作
  - 记录完整 `operation_logs` 并执行变更后自动复检
- [ ] **Phase 4 · 生产部署与告警通知**
  - 提供 `serverd` 与 `agent` 一键安装脚本、systemd 单元模板及跨平台编译流水线
  - 增加访问鉴权、域名/TLS 定时巡检与多渠道告警通知

---

## 安全约定

- 严禁将 `.env`、SSH 私钥、探针密钥或数据库凭据提交到仓库。
- 探针 `agent` 始终坚持**只读采集、主动上报**原则，不暴露高危控制面。
- 涉及服务重启、配置修改等写操作必须经过显式确认并留痕。
