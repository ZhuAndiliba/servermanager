<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { PhArrowRight, PhBroadcast, PhCheckCircle, PhClock, PhCube, PhHardDrive, PhWarningCircle, PhWifiX } from '@phosphor-icons/vue'
import HostServices from '@/components/HostServices.vue'
import ChatLaunch from '@/components/ChatLaunch.vue'
import ResourceMeter from '@/components/ResourceMeter.vue'
import { dockerSummary } from '@/components/ServerSummaryCard.vue'
import { isEnabled, sectionEnabled } from '@/composables/usePlugins'
import TrendChart from '@/components/TrendChart.vue'
import { Button } from '@/components/ui/button'
import { useDemoOperations } from '@/composables/useDemoOperations'
import AccessPages from '@/features/AccessPages.vue'
import WorkloadPages from '@/features/WorkloadPages.vue'
import { incidentsFor } from '@/mocks/fleet'
import { heartbeatLabels, sections, sshLabels, webIncident } from '@/mocks/hosts'
import type { Host, Section } from '@/mocks/hosts'
import { getVolumes, trend } from '@/mocks/telemetry'
import type { WindowHours } from '@/mocks/telemetry'
import { siteHealthy } from '@/mocks/workloads'

const props = defineProps<{ host: Host; section: Section }>()
const emit = defineEmits<{ navigate: [section: Section] }>()
const { records } = useDemoOperations()
const monitoring = computed(() => isEnabled('monitoring'))
const summary = computed(() => dockerSummary(props.host))
const incident = computed(() => incidentsFor(props.host).find((item) => sectionEnabled(item.section)))
const currentTitle = computed(() => sections.flatMap((group) => group.items).find((item) => item.id === props.section)?.label)
const workloadPage = computed(() => ['services', 'docker', 'sites'].includes(props.section))
const hostRecords = computed(() => records.value.filter((record) => record.hostId === props.host.id))
const showRecovered = computed(() => sectionEnabled('sites') && props.host.id === webIncident.hostId && siteHealthy(props.host.id))
const hours = ref<WindowHours>(1)
const timeWindows: WindowHours[] = [1, 6, 24]
const volumes = computed(() => getVolumes(props.host))
const path = ref(props.host.metrics?.disk)
const volume = computed(() => volumes.value.find((item) => item.path === path.value) ?? volumes.value[0])
const filterRecord = ref('all')
watch(() => props.host.id, () => { hours.value = 1; path.value = props.host.metrics?.disk; filterRecord.value = 'all' })

const metricTrends = computed(() => {
  const host = props.host
  const metrics = host.metrics
  if (!metrics) return []
  return [
    { label: 'CPU 使用率', unit: '%', points: trend(host, metrics.cpu, hours.value, 1.3, 100), max: 100 },
    { label: '内存使用率', unit: '%', points: trend(host, metrics.memoryUsage, hours.value, .35, 100, 'memory'), max: 100 },
    { label: '网络下行', unit: 'Mbps', points: trend(host, Number(metrics.down), hours.value, .2, undefined, 'ingress'), max: Math.max(4, Math.ceil((Number(metrics.down) + 4.2) / 4) * 4) },
    { label: '网络上行', unit: 'Mbps', points: trend(host, Number(metrics.up), hours.value, .08, undefined, 'egress'), max: Math.max(4, Math.ceil((Number(metrics.up) + 1.7) / 4) * 4) },
  ]
})

const descriptions: Record<Section, string> = {
  overview: '查看这台主机的部署项目与当前状态。',
  events: '查看主机心跳与最近事件。',
  disks: '按挂载点查看容量、inode 和使用趋势。',
  services: '查看 systemd 单元的运行状态、开机启用和日志。',
  docker: '查看容器状态、端口映射和退出日志。',
  network: '分别查看本机监听、防火墙策略与探测结果。',
  sites: '从域名追踪到 Nginx、上游容器和最近请求。',
  ssh: '检查管理连接、授权公钥和登录策略。',
  activity: '复查这台机器上的模拟变更与执行结果。',
}
</script>

<template>
  <main class="ops-page" aria-labelledby="host-title">
    <header class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b pb-2.5">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 id="host-title" class="text-lg font-semibold break-words">{{ host.name }}</h1>
        <span class="text-subtle text-xs">{{ host.id }} · {{ host.os }} · {{ host.group }}<span v-if="host.uptime"> · 已运行 {{ host.uptime }}</span></span>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="ops-chip" :data-tone="host.heartbeat === 'fresh' ? 'good' : 'fault'"><PhBroadcast v-if="host.heartbeat === 'fresh'" aria-hidden="true" /><PhWifiX v-else aria-hidden="true" /> {{ heartbeatLabels[host.heartbeat] }}</span>
        <span class="ops-chip" :data-tone="host.ssh === 'failed' ? 'warning' : undefined">{{ sshLabels[host.ssh] }}</span>
        <span class="text-subtle inline-flex items-center gap-1 font-mono"><PhClock aria-hidden="true" /> {{ host.observedAt }} UTC</span>
        <ChatLaunch v-if="isEnabled('chat')" label="询问此主机" />
      </div>
    </header>

    <section v-if="sectionEnabled(section)" class="mt-3 min-w-0 space-y-3" aria-labelledby="section-title">
      <div v-if="!workloadPage" class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="section-title" class="text-xl font-semibold tracking-tight sm:text-2xl">{{ currentTitle }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{{ descriptions[section] }}</p>
        </div>
        <div v-if="monitoring && host.metrics && (section === 'overview' || section === 'disks')" class="flex gap-0.5 rounded-lg border bg-card p-0.5" aria-label="采样时间范围">
          <Button v-for="item in timeWindows" :key="item" :variant="hours === item ? 'secondary' : 'ghost'" size="sm" :aria-pressed="hours === item" @click="hours = item">{{ item }} 小时</Button>
        </div>
      </div>

      <template v-if="section === 'overview'">
        <button v-if="incident" type="button" class="ops-panel flex w-full min-w-0 items-center gap-3 p-3.5 text-left hover:bg-accent" @click="emit('navigate', incident.section)">
          <span class="ops-chip shrink-0" :data-tone="incident.tone"><PhWarningCircle aria-hidden="true" /> {{ incident.label }}</span>
          <span class="text-sm text-muted-foreground">{{ incident.detail }}</span><PhArrowRight class="ml-auto shrink-0 text-primary" aria-hidden="true" />
        </button>
        <RouterLink v-if="isEnabled('docker')" class="ops-panel flex flex-wrap items-center gap-2 px-3.5 py-3 text-sm hover:bg-accent focus-visible:bg-accent" :to="{ name: 'host', params: { hostId: host.id, section: 'docker' } }">
          <PhCube class="shrink-0" :size="18" aria-hidden="true" /><span class="font-medium">Docker</span>
          <span class="text-muted-foreground tabular-nums">{{ summary }}</span><PhArrowRight class="ml-auto shrink-0 text-primary" aria-hidden="true" />
        </RouterLink>
        <HostServices :host="host" />
        <div v-if="monitoring && metricTrends.length" class="grid gap-3 xl:grid-cols-2">
          <TrendChart v-for="item in metricTrends" :key="item.label" v-bind="item" />
        </div>
        <div v-else-if="monitoring" class="ops-panel p-5 text-sm text-muted-foreground">没有新的资源采样，最后上报为 {{ host.observedAt }} UTC。未将缺失采样计作零。</div>
      </template>

      <template v-else-if="section === 'disks'">
        <div v-if="volume" class="grid items-start gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div class="ops-panel overflow-hidden">
            <div class="flex items-center gap-3 border-b p-4"><span class="ops-icon"><PhHardDrive :size="20" aria-hidden="true" /></span><div><h3 class="font-semibold">挂载点</h3><p class="text-subtle mt-0.5 text-xs">{{ volumes.length }} 个持久文件系统</p></div></div>
            <div class="overflow-x-auto">
              <table class="ops-table min-w-[28rem]">
                <thead><tr><th scope="col">挂载点</th><th scope="col">设备 / 类型</th><th scope="col">已用 / 总容量</th><th scope="col">inode</th></tr></thead>
                <tbody>
                  <tr v-for="item in volumes" :key="item.path" :class="volume.path === item.path ? 'bg-primary/8' : ''">
                    <td><button type="button" class="ops-link font-mono font-medium" :aria-pressed="volume.path === item.path" @click="path = item.path">{{ item.path }}</button></td>
                    <td class="whitespace-nowrap font-mono text-xs text-muted-foreground">{{ item.device }} · {{ item.fs }}</td>
                    <td class="whitespace-nowrap font-mono text-xs">{{ item.used }} / {{ item.capacity }} GB</td><td class="font-mono text-xs">{{ item.inode }}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="space-y-3 border-t p-4">
              <p class="text-subtle font-mono text-xs">{{ volume.path }} · 可用 {{ (volume.capacity - volume.used).toFixed(1) }} GB</p>
              <ResourceMeter label="容量使用率" :value="volume.usage" :warning="volume.usage >= 90" />
              <ResourceMeter label="inode 使用率" :value="volume.inode" :warning="volume.inode >= 90" />
              <p v-if="volume.usage >= 90" class="ops-chip" data-tone="warning"><PhWarningCircle aria-hidden="true" /> 容量偏高，inode 未到阈值</p>
            </div>
          </div>
          <TrendChart :label="`${volume.path} 容量使用率`" unit="%" :max="100" :points="trend(host, volume.usage, hours, .33, 100, 'disk')" />
        </div>
        <div v-else class="ops-panel p-5 text-sm text-muted-foreground">当前没有可用的挂载点采样。最后上报 {{ host.observedAt }} UTC。</div>
      </template>

      <template v-else-if="section === 'events'">
        <ol class="ops-panel divide-y" aria-label="主机事件">
          <li v-if="incident" class="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
            <div><p class="ops-chip" :data-tone="incident.tone"><PhWarningCircle aria-hidden="true" /> {{ incident.label }}</p><p class="mt-2 text-sm text-muted-foreground">{{ incident.detail }}</p></div>
            <div class="flex flex-wrap items-center gap-3"><span class="text-subtle font-mono text-xs">{{ incident.time }} UTC</span><Button v-if="incident.section !== 'events'" variant="outline" size="sm" @click="emit('navigate', incident.section)">打开对象 <PhArrowRight aria-hidden="true" /></Button></div>
          </li>
          <li v-if="showRecovered" class="p-4 sm:p-5"><p class="ops-chip" data-tone="good"><PhCheckCircle aria-hidden="true" /> 站点复检通过</p><p class="mt-2 text-sm text-muted-foreground">{{ webIncident.domain }} 当前样例返回 HTTP 200。</p></li>
          <li class="p-4 text-sm sm:p-5"><p class="font-medium">最近一次探针心跳</p><p class="text-subtle mt-1 font-mono text-xs">{{ host.observedAt }} UTC</p></li>
        </ol>
      </template>

      <template v-else-if="section === 'activity'">
        <div class="ops-panel overflow-hidden">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b p-4"><h3 class="font-medium">本次会话 · {{ hostRecords.length }} 条</h3><select v-model="filterRecord" aria-label="按结果筛选" class="ops-field"><option value="all">全部结果</option><option value="ok">成功</option><option value="failed">失败</option></select></div>
          <div v-if="hostRecords.length" class="overflow-x-auto">
            <table class="ops-table min-w-[35rem]">
              <thead><tr><th scope="col">编号 / UTC</th><th scope="col">操作与对象</th><th scope="col">结果</th></tr></thead>
              <tbody><tr v-for="record in hostRecords.filter((item) => filterRecord === 'all' || item.ok === (filterRecord === 'ok'))" :key="record.id"><td class="whitespace-nowrap font-mono text-xs">{{ record.id }} · {{ record.time }}</td><td>{{ record.label }}<span class="mt-1 block text-xs text-muted-foreground">{{ record.target }}</span></td><td><span class="ops-chip" :data-tone="record.ok ? 'good' : 'fault'">{{ record.ok ? '成功' : '失败' }}</span><p class="mt-1 text-xs text-muted-foreground">{{ record.result }}</p></td></tr></tbody>
            </table>
          </div>
          <div v-else class="p-8 text-center text-sm text-muted-foreground"><p>该节点尚无模拟操作记录。确认的变更会出现在这里。</p><Button v-if="sectionEnabled('services')" class="mt-3" variant="outline" @click="emit('navigate', 'services')">查看系统服务</Button></div>
          <p v-if="hostRecords.length && filterRecord !== 'all' && !hostRecords.some((item) => item.ok === (filterRecord === 'ok'))" class="p-4 text-sm text-muted-foreground">没有匹配的记录。</p>
        </div>
      </template>

      <AccessPages v-else-if="section === 'network' || section === 'ssh'" :key="`${host.id}:${section}`" :host="host" :section="section" />
      <WorkloadPages v-else :key="`${host.id}:${section}`" :host="host" :section="section" @navigate="emit('navigate', $event)" />
    </section>
  </main>
</template>

