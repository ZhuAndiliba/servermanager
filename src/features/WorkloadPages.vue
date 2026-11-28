<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { servicesOnHost } from '@/mocks/serviceCatalog'
import { hasDomain } from '@/mocks/domains'
import {
  PhArrowLeft, PhArrowUpRight, PhArrowsClockwise, PhCaretRight, PhCheckCircle, PhCube,
  PhFileCode, PhGlobe, PhListChecks, PhPlay, PhStop, PhTerminalWindow, PhWarningCircle,
} from '@phosphor-icons/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDemoOperations } from '@/composables/useDemoOperations'
import type { Host, Section } from '@/mocks/hosts'
import {
  applyContainerRestart, applyNginxReload, applyServiceAction, checkNginxPreset, getNginxPreset, getSiteStatus,
  getWorkloads, nginxPresets, nginxRunning, selectNginxPreset, siteStatusLabels, workloadBlockedReason,
} from '@/mocks/workloads'
import type { ServiceAction, WorkloadLog, WorkloadSection } from '@/mocks/workloads'

const props = defineProps<{ host: Host; section: Section }>()
const emit = defineEmits<{ navigate: [section: Section] }>()
const { request } = useDemoOperations()

const pages = {
  services: { name: '系统服务', code: 'SYSTEMD', object: '服务单元', metadata: '开机启用', time: '状态变更', icon: PhTerminalWindow, description: '查看本机 systemd 单元的运行状态、开机启用设置和日志。' },
  docker: { name: 'Docker', code: 'CONTAINERS', object: '容器', metadata: '宿主监听', time: '状态变更', icon: PhCube, description: '查看本机容器的镜像、端口映射和退出原因。' },
  sites: { name: '网站与 Nginx', code: 'REVERSE PROXY', object: '站点', metadata: '代理上游', time: '健康检查', icon: PhGlobe, description: '从站点响应追踪到代理上游，预览并检查 Nginx 配置差异。' },
}

const currentSection = computed<WorkloadSection | null>(() => {
  const section = props.section
  return section === 'services' || section === 'docker' || section === 'sites' ? section : null
})
const page = computed(() => currentSection.value && pages[currentSection.value])
const workloads = computed(() => getWorkloads(props.host.id))
const blocked = computed(() => workloadBlockedReason(props.host))
const service = computed(() => workloads.value.services.find((item) => item.id === workloads.value.selection.services))
const container = computed(() => workloads.value.containers.find((item) => item.id === workloads.value.selection.docker))
const site = computed(() => workloads.value.sites.find((item) => item.id === workloads.value.selection.sites))
const siteContainer = computed(() => workloads.value.containers.find((item) => item.id === site.value?.containerId))
const containerSite = computed(() => workloads.value.sites.find((item) => item.containerId === container.value?.id))
const nginxActive = computed(() => nginxRunning(workloads.value))
const preset = computed(() => site.value && getNginxPreset(site.value))
const currentDirective = computed(() => site.value ? `proxy_read_timeout ${site.value.timeout};` : '')
const hasDiff = computed(() => Boolean(preset.value && preset.value.line !== currentDirective.value))
const reloadDisabled = computed(() => Boolean(blocked.value) || !nginxActive.value || !site.value?.check?.ok || !hasDiff.value)

const tones = {
  ok: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300',
  error: 'border-rose-500/25 bg-rose-500/10 text-rose-300',
  idle: 'border-border bg-muted/40 text-muted-foreground',
}

type StatusPill = { label: string; tone: keyof typeof tones }
type Row = { id: string; summary: string; status: StatusPill; metadata: string; time: string }
type Field = { label: string; value: string; mono?: boolean }
type Selection = { id: string; heading: string; logsHeading: string; status: StatusPill; fields: Field[]; logs: WorkloadLog[] }

function serviceStatus(state: 'active' | 'inactive'): StatusPill {
  return state === 'active' ? { label: '运行中', tone: 'ok' } : { label: '未运行', tone: 'idle' }
}

function containerStatus(state: 'running' | 'exited'): StatusPill {
  return state === 'running' ? { label: '运行中', tone: 'ok' } : { label: '已退出', tone: 'error' }
}

const rows = computed<Row[]>(() => {
  switch (currentSection.value) {
    case 'services':
      return workloads.value.services.map((item) => ({ id: item.id, summary: item.description, status: serviceStatus(item.state), metadata: item.enabled ? '已启用' : '未启用', time: item.changedAt }))
    case 'docker':
      return workloads.value.containers.map((item) => ({ id: item.id, summary: item.image, status: containerStatus(item.state), metadata: item.endpoint, time: item.changedAt }))
    case 'sites':
      return workloads.value.sites.map((item) => {
        const status = getSiteStatus(workloads.value, item)
        return { id: item.id, summary: 'Nginx 虚拟主机', status: { label: siteStatusLabels[status], tone: status === '200' ? 'ok' : 'error' }, metadata: item.upstream, time: item.checkedAt }
      })
    default: return []
  }
})

const route = useRoute()
const router = useRouter()
const selectedId = computed(() => currentSection.value ? workloads.value.selection[currentSection.value] : '')
const ownerServices = computed(() => servicesOnHost(props.host.id).filter((entry) => entry.instances.some((instance) => instance.section === currentSection.value && instance.target === selectedId.value)))
watch(() => [route.query.object, props.host.id, currentSection.value] as const, ([object, , section]) => {
  if (typeof object === 'string' && section && route.params.hostId === props.host.id && route.params.section === section) {
    workloads.value.selection[section] = rows.value.some((row) => row.id === object) ? object : ''
  }
}, { immediate: true })
const selection = computed<Selection | undefined>(() => {
  const row = rows.value.find((item) => item.id === selectedId.value)
  if (!row) return
  if (currentSection.value === 'services' && service.value) {
    const item = service.value
    return {
      id: row.id, status: row.status, heading: '单元详情', logsHeading: '服务日志', logs: item.logs,
      fields: [
        { label: '用途', value: item.description }, { label: '开机启用', value: row.metadata },
        { label: '运行状态', value: item.state, mono: true }, { label: '最近状态变更', value: `${row.time} UTC`, mono: true },
      ],
    }
  }
  if (currentSection.value === 'docker' && container.value) {
    const item = container.value
    return {
      id: row.id, status: row.status, heading: '容器详情', logsHeading: '容器日志', logs: item.logs,
      fields: [
        { label: '镜像', value: item.image, mono: true }, { label: '退出码', value: item.exitCode === null ? '—' : String(item.exitCode), mono: true },
        { label: '端口映射（宿主 → 容器）', value: `${item.endpoint} → ${item.containerPort}/tcp`, mono: true }, { label: '最近状态变更', value: `${row.time} UTC`, mono: true },
      ],
    }
  }
  if (currentSection.value === 'sites' && site.value) {
    const item = site.value
    return {
      id: row.id, status: row.status, heading: '站点详情', logsHeading: 'Nginx 日志', logs: item.logs,
      fields: [
        { label: 'Nginx 状态', value: nginxActive.value ? '运行中' : '未运行' }, { label: 'TLS 证书有效期至', value: item.certificateExpiry, mono: true },
        { label: '检查路径', value: 'GET /health', mono: true }, { label: '最近模拟检查', value: `${row.time} UTC`, mono: true },
      ],
    }
  }
})

const serviceActions = [
  { action: 'start', name: '启动', icon: PhPlay, variant: 'outline' },
  { action: 'stop', name: '停止', icon: PhStop, variant: 'destructive' },
  { action: 'restart', name: '重启', icon: PhArrowsClockwise, variant: 'outline' },
] as const

function selectRow(id: string) {
  const section = currentSection.value
  if (!section) return
  workloads.value.selection[section] = id
  void router.replace({ name: 'host', params: { hostId: props.host.id, section }, query: { object: id } })
}

function openContainer() {
  if (!siteContainer.value) return
  workloads.value.selection.docker = siteContainer.value.id
  emit('navigate', 'docker')
}

function openSite() {
  if (!containerSite.value) return
  workloads.value.selection.sites = containerSite.value.id
  emit('navigate', 'sites')
}

function serviceActionDisabled(action: ServiceAction) {
  if (blocked.value || !service.value) return true
  return action === 'start' ? service.value.state === 'active' : service.value.state !== 'active'
}

function requestServiceAction(action: ServiceAction, name: string) {
  if (!service.value || serviceActionDisabled(action)) return
  const { host } = props
  const target = service.value.id
  request({ hostId: host.id, label: `${name}服务`, target, detail: '只修改本地模拟运行状态。开机启用设置不会改变。', apply: () => applyServiceAction(host, target, action) })
}

function requestContainerRestart() {
  if (!container.value || blocked.value) return
  const { host } = props
  const target = container.value.id
  const linkedSite = containerSite.value?.id
  request({
    hostId: host.id, label: '重启容器', target,
    detail: linkedSite ? `模拟重启后会复检关联站点 ${linkedSite}，不会访问该域名。` : '只更新该容器的本地模拟状态和日志。',
    apply: () => applyContainerRestart(host, target),
  })
}

function changePreset(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  const choice = nginxPresets.find((item) => item.id === value)
  if (site.value && choice) selectNginxPreset(site.value, choice.id)
}

function runCheck() {
  if (site.value) checkNginxPreset(site.value)
}

function requestReload() {
  if (!site.value || !preset.value || reloadDisabled.value) return
  const { host } = props
  const target = site.value.id
  const { id, line } = preset.value
  request({
    hostId: host.id, label: '重载 Nginx', target,
    detail: `把 ${target} 的本地配置片段修改为 ${line} 不会写入任何服务器配置。`,
    apply: () => applyNginxReload(host, target, id),
  })
}
</script>

<template>
  <section v-if="page" class="min-w-0 space-y-4" aria-labelledby="section-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div class="flex min-w-0 items-center gap-3">
        <span class="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><component :is="page.icon" class="size-5" aria-hidden="true" /></span>
        <div class="min-w-0">
          <p class="eyebrow">{{ page.code }}</p>
          <h2 id="section-title" class="mt-0.5 text-xl font-semibold tracking-tight">{{ page.name }}</h2>
        </div>
      </div>
      <Badge variant="outline" class="rounded-full text-muted-foreground">{{ blocked ? '预置快照 · 只读' : '本地模拟' }}</Badge>
      <p class="w-full text-sm text-muted-foreground">{{ page.description }}</p>
    </header>

    <div v-if="blocked" id="workload-readonly" class="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
      <PhWarningCircle class="mt-0.5 size-5 shrink-0 text-amber-300" aria-hidden="true" />
      <div>
        <p class="font-medium text-amber-200">仅供查看 · {{ blocked }}</p>
        <p class="mt-0.5 text-muted-foreground">以下仅为预置快照，不代表当前状态。探针最后上报 {{ host.observedAt }} UTC；已禁用管理变更。</p>
      </div>
    </div>

    <section class="ops-panel overflow-hidden" aria-labelledby="workload-inventory">
      <header class="flex items-center justify-between gap-3 border-b px-4 py-3.5">
        <h3 id="workload-inventory" class="text-sm font-semibold">{{ page.object }}清单</h3>
        <span class="text-subtle font-mono text-xs tabular-nums">{{ rows.length }} 项</span>
      </header>
      <div v-if="rows.length" class="overflow-x-auto">
        <table class="ops-table w-full text-left">
          <thead>
            <tr>
              <th scope="col">{{ page.object }}</th>
              <th scope="col">{{ currentSection === 'sites' ? '响应' : '运行状态' }}</th>
              <th scope="col" class="hidden sm:table-cell">{{ page.metadata }}</th>
              <th scope="col" class="hidden lg:table-cell">{{ page.time }} <span class="text-subtle">UTC</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id" :class="row.id === selectedId ? 'bg-primary/[0.07]' : 'hover:bg-muted/35'">
              <td>
                <button
                  type="button" class="group flex w-full cursor-pointer items-center gap-2 rounded-sm text-left focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                  :aria-pressed="row.id === selectedId" aria-controls="workload-object-detail" @click="selectRow(row.id)"
                >
                  <PhCaretRight class="size-3 shrink-0" :class="row.id === selectedId ? 'text-primary' : 'text-muted-foreground group-hover:text-primary'" aria-hidden="true" />
                  <span class="min-w-0">
                    <span class="block font-mono text-xs font-semibold break-all" :class="row.id === selectedId && 'text-primary'">{{ row.id }}</span>
                    <span class="mt-0.5 block text-xs break-all text-muted-foreground">{{ row.summary }}</span>
                  </span>
                </button>
              </td>
              <td><Badge variant="outline" class="rounded-full" :class="tones[row.status.tone]"><span class="size-1.5 rounded-full bg-current" aria-hidden="true" />{{ row.status.label }}</Badge></td>
              <td class="hidden sm:table-cell text-muted-foreground" :class="currentSection !== 'services' && 'font-mono'">{{ row.metadata }}</td>
              <td class="hidden lg:table-cell font-mono text-muted-foreground">{{ row.time }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="grid min-h-32 content-center justify-items-center gap-2 p-4 text-center">
        <component :is="page.icon" class="size-6 text-muted-foreground" aria-hidden="true" />
        <p class="text-sm font-medium">预置快照中没有{{ page.object }}记录</p>
        <p class="text-xs text-muted-foreground">这不代表服务器的实际状态。</p>
      </div>
    </section>

    <p v-if="route.query.object && !selection" role="status" class="text-sm text-muted-foreground">该对象不在当前主机的样例清单中，请选择其他对象。</p>
    <div v-if="selection" id="workload-object-detail" class="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      <section class="ops-panel min-w-0" aria-labelledby="workload-detail-heading">
        <header class="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3.5">
          <div class="min-w-0">
            <h3 id="workload-detail-heading" class="text-sm font-semibold">{{ selection.heading }}</h3>
            <p class="mt-1 font-mono text-xs break-all text-primary">{{ selection.id }}</p>
            <RouterLink v-if="currentSection === 'sites' && hasDomain(selection.id)" class="ops-link text-xs" :to="{ name: 'domain-detail', params: { domainId: selection.id } }">查看域名、DNS 与到期信息 <PhArrowUpRight class="inline" aria-hidden="true" /></RouterLink>
            <p v-if="ownerServices.length" class="mt-1 text-xs text-muted-foreground">所属服务：<RouterLink v-for="owner in ownerServices" :key="owner.id" :to="{ name: 'service-detail', params: { serviceId: owner.id } }" class="ops-link mr-2">{{ owner.name }}</RouterLink></p>
          </div>
          <Badge variant="outline" class="rounded-full" :class="tones[selection.status.tone]">{{ selection.status.label }}</Badge>
        </header>
        <dl class="grid grid-cols-2 gap-x-3 gap-y-4 p-4">
          <div v-for="field in selection.fields" :key="field.label" class="min-w-0">
            <dt class="text-xs text-muted-foreground">{{ field.label }}</dt>
            <dd class="mt-1 text-sm [overflow-wrap:anywhere]" :class="field.mono && 'font-mono text-xs'">{{ field.value }}</dd>
          </div>
        </dl>
        <div v-if="currentSection === 'services'" class="border-t p-4">
          <div class="flex flex-wrap gap-2">
            <Button
              v-for="action in serviceActions" :key="action.action" type="button" :variant="action.variant" size="sm" class="rounded-md"
              :aria-label="`${action.name}服务`" :aria-describedby="blocked ? 'workload-readonly' : undefined" :disabled="serviceActionDisabled(action.action)"
              @click="requestServiceAction(action.action, action.name)"
            ><component :is="action.icon" aria-hidden="true" /> {{ action.name }}</Button>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">启动、停止和重启不改变开机启用设置。</p>
        </div>
        <div v-else-if="currentSection === 'docker'" class="flex flex-wrap items-center gap-2 border-t p-4">
          <Button type="button" size="sm" class="rounded-md" :aria-describedby="blocked ? 'workload-readonly' : undefined" :disabled="Boolean(blocked)" @click="requestContainerRestart"><PhArrowsClockwise aria-hidden="true" /> 模拟重启</Button>
          <Button v-if="containerSite" type="button" variant="ghost" size="sm" class="rounded-md text-primary" @click="openSite"><PhArrowLeft aria-hidden="true" /> 查看关联站点</Button>
        </div>
        <div v-else-if="site" class="border-t p-4">
          <p class="mb-2 text-xs text-muted-foreground">代理上游</p>
          <div class="flex flex-wrap items-center gap-2 rounded-lg border bg-background/60 px-3 py-2">
            <span class="text-xs text-muted-foreground">Nginx</span><PhCaretRight class="size-3 text-muted-foreground" aria-hidden="true" />
            <code class="text-xs break-all">{{ site.upstream }}</code>
            <Button v-if="siteContainer" type="button" variant="link" size="sm" class="h-auto max-w-full p-0 font-mono" :aria-label="`转到 Docker 容器 ${siteContainer.id}`" @click="openContainer"><PhArrowUpRight aria-hidden="true" /> {{ siteContainer.id }}</Button>
          </div>
          <p v-if="selection.status.label === 'HTTP 502'" class="mt-2 text-xs text-rose-300">上游容器已退出。可进入 Docker 查看日志并模拟重启。</p>
        </div>
      </section>

      <section class="ops-panel min-w-0" aria-labelledby="workload-log-heading">
        <header class="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5">
          <h3 id="workload-log-heading" class="inline-flex items-center gap-2 text-sm font-semibold"><PhTerminalWindow class="size-4 text-muted-foreground" aria-hidden="true" />{{ selection.logsHeading }}</h3>
          <span class="text-subtle font-mono text-xs">{{ blocked ? '快照 · UTC' : '模拟日志 · UTC' }}</span>
        </header>
        <div class="p-4">
          <ul class="ops-log min-h-32 space-y-2 rounded-lg p-3 font-mono text-xs leading-relaxed" :aria-label="`${selection.id} 日志`">
            <li v-for="(log, index) in selection.logs.slice(-8)" :key="index" class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <time class="text-muted-foreground">{{ log.time }}</time>
              <span class="font-semibold" :class="log.level === 'ERROR' ? 'text-rose-300' : log.level === 'WARN' ? 'text-amber-300' : 'text-primary'">{{ log.level }}</span>
              <span class="min-w-0 basis-full whitespace-pre-wrap [overflow-wrap:anywhere]">{{ log.message }}</span>
            </li>
          </ul>
        </div>
      </section>
    </div>

    <section v-if="currentSection === 'sites' && site && preset" class="ops-panel min-w-0" aria-labelledby="nginx-workflow-heading">
      <header class="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5">
        <div>
          <h3 id="nginx-workflow-heading" class="inline-flex items-center gap-2 text-sm font-semibold"><PhFileCode class="size-4 text-primary" aria-hidden="true" />Nginx 配置变更</h3>
          <p class="mt-1 text-xs text-muted-foreground">仅预览预置片段；不读取配置文件，也不执行命令。</p>
        </div>
        <Badge variant="outline" class="rounded-full font-mono text-muted-foreground">{{ site.lastReloadAt ? `已模拟重载 · ${site.lastReloadAt} UTC` : '未重载' }}</Badge>
      </header>
      <div class="grid min-w-0 gap-4 p-4 xl:grid-cols-2">
        <div class="min-w-0">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 class="text-xs font-medium">当前模拟配置</h4>
            <span class="text-subtle font-mono text-xs">server block · 摘录</span>
          </div>
          <pre class="ops-log overflow-x-auto rounded-lg p-3 font-mono text-xs leading-relaxed"><code>{{ `server {\n  server_name ${site.id};\n  location / {\n    proxy_pass http://${site.upstream};\n    ${currentDirective}\n  }\n}` }}</code></pre>
        </div>
        <div class="min-w-0 space-y-3">
          <label for="nginx-preset" class="block text-xs font-medium"><span class="mr-1 font-mono text-primary">01</span> 选择预设并预览差异</label>
          <select id="nginx-preset" class="ops-field w-full" :value="site.presetId" @change="changePreset">
            <option v-for="choice in nginxPresets" :key="choice.id" :value="choice.id">{{ choice.label }}</option>
          </select>
          <div v-if="hasDiff" aria-label="预设配置差异" class="overflow-x-auto rounded-lg border font-mono text-xs">
            <div class="min-w-max bg-rose-500/10 px-3 py-1.5 text-rose-300"><span class="select-none" aria-hidden="true">− </span><span class="sr-only">删除：</span>{{ currentDirective }}</div>
            <div class="min-w-max bg-emerald-500/10 px-3 py-1.5 text-emerald-300"><span class="select-none" aria-hidden="true">+ </span><span class="sr-only">新增：</span>{{ preset.line }}</div>
          </div>
          <p v-else class="rounded-lg border bg-background/60 p-2.5 text-xs text-muted-foreground">选择的预设与当前配置一致，没有可重载的差异。</p>
          <div class="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" class="rounded-md" :disabled="!hasDiff" @click="runCheck"><PhListChecks aria-hidden="true" /> 模拟检查</Button>
            <Button type="button" size="sm" class="rounded-md" :disabled="reloadDisabled" :aria-describedby="blocked ? 'workload-readonly' : 'nginx-check-note'" @click="requestReload"><PhArrowsClockwise aria-hidden="true" /> 确认重载</Button>
          </div>
          <div id="nginx-check-note" class="text-xs" aria-live="polite">
            <p v-if="site.check" class="flex gap-1.5" :class="site.check.ok ? 'text-emerald-300' : 'text-rose-300'">
              <PhCheckCircle v-if="site.check.ok" class="size-4 shrink-0" aria-hidden="true" /><PhWarningCircle v-else class="size-4 shrink-0" aria-hidden="true" />{{ site.check.message }}
            </p>
            <p v-else-if="hasDiff" class="text-muted-foreground">选择预设后，先通过模拟语法检查，再确认重载。</p>
            <p v-if="!nginxActive" class="mt-1 text-amber-300">Nginx 未运行，不能重载。</p>
            <p v-else-if="blocked" class="mt-1 text-muted-foreground">可在本地预览和检查；管理连接不可用，不能重载。</p>
          </div>
        </div>
      </div>
    </section>
  </section>
</template>
