<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  PhArrowClockwise, PhCheckCircle, PhFingerprint, PhLockKey, PhPlugsConnected,
  PhPlus, PhPulse, PhShieldCheck, PhUsers, PhWarningCircle,
} from '@phosphor-icons/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDemoOperations } from '@/composables/useDemoOperations'
import {
  accessReadOnlyReason, applyAccessChange, findVerifiedReplacement, getAccessSnapshot,
  getKeyPresets, isProtectedKey, rulePresets, sshUsers,
} from '@/mocks/access'
import type { AccessChange } from '@/mocks/access'
import type { Host, Section } from '@/mocks/hosts'

const props = defineProps<{ host: Host; section: Section }>()
const { request } = useDemoOperations()
const snapshot = computed(() => getAccessSnapshot(props.host.id))
const readOnlyReason = computed(() => accessReadOnlyReason(props.host))
const readOnly = computed(() => Boolean(readOnlyReason.value || !snapshot.value))

const ruleChoice = ref(rulePresets[0]?.id ?? '')
const keyPresets = computed(() => getKeyPresets(props.host.id))
const keyChoice = ref(keyPresets.value[0]?.id ?? '')
const selectedRule = computed(() => rulePresets.find((rule) => rule.id === ruleChoice.value))
const selectedKey = computed(() => keyPresets.value.find((key) => key.id === keyChoice.value))
const replacement = computed(() => snapshot.value && findVerifiedReplacement(snapshot.value))

const ruleExists = (id: string) => snapshot.value?.rules.some((rule) => rule.id === id) ?? false
const keyExists = (id: string) => snapshot.value?.keys.some((key) => key.id === id) ?? false

type Snapshot = NonNullable<ReturnType<typeof getAccessSnapshot>>

function requestChange(label: string, target: string, detail: string, change: AccessChange) {
  if (readOnly.value) return
  const hostId = props.host.id
  request({
    hostId, label, target, detail,
    apply: () => {
      if (props.host.id !== hostId) throw new Error('主机已切换，请重新发起模拟操作。')
      return applyAccessChange(props.host, change)
    },
  })
}

function addRule() {
  const rule = selectedRule.value
  if (!rule || ruleExists(rule.id)) return
  requestChange('模拟添加 UFW 规则', `${rule.label} · ${rule.port}/TCP`,
    `将为来源 ${rule.source} 添加一条入站放行样例。此操作只改变策略列表，不修改本机监听或可达性快照。`,
    { type: 'add-rule', id: rule.id })
}

function removeRule(rule: Snapshot['rules'][number]) {
  if (rule.protected) return
  requestChange('模拟移除 UFW 规则', `${rule.label} · ${rule.port}/TCP`,
    `将移除来源 ${rule.source} 的入站放行样例。SSH 管理通道不变。`,
    { type: 'remove-rule', id: rule.id })
}

function repeatProbe() {
  requestChange('重新模拟探测', '预设 TCP 端点', '从固定样例读出结果并更新模拟时间，不发送任何网络请求。', { type: 'probe' })
}

function addKey() {
  const key = selectedKey.value
  if (!key || keyExists(key.id)) return
  requestChange('模拟添加公钥', `${key.user} · ${key.label}`,
    `会添加指纹 ${key.fingerprint}，初始状态为待验证。不上传或保存任何实际密钥。`,
    { type: 'add-key', id: key.id })
}

function verifyKey(key: Snapshot['keys'][number]) {
  if (!key.preset || key.verified) return
  requestChange('模拟验证公钥', `${key.user} · ${key.label}`,
    `用预设成功结果验证指纹 ${key.fingerprint}。不连接服务器，也不要求提供密钥或密码。`,
    { type: 'verify-key', id: key.id })
}

function revokeKey(key: Snapshot['keys'][number]) {
  if (!snapshot.value || isProtectedKey(snapshot.value, key)) return
  requestChange('模拟撤销公钥', `${key.user} · ${key.label}`,
    `将从样例列表移除指纹 ${key.fingerprint}，不会修改真实账户或登录配置。`,
    { type: 'revoke-key', id: key.id })
}

function disablePassword() {
  if (!snapshot.value?.passwordEnabled || !replacement.value) return
  requestChange('模拟关闭密码登录', '此主机的 SSH 登录策略',
    `「${replacement.value.label}」已通过模拟登录验证。关闭后，样例策略仍允许公钥认证。此操作不修改真实主机。`,
    { type: 'disable-password' })
}
</script>

<template>
  <div v-if="section === 'network' || section === 'ssh'" class="min-w-0 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p class="eyebrow font-mono text-xs">{{ section === 'network' ? 'ACCESS / NETWORK' : 'ACCESS / SSH' }}</p>
      <Badge variant="outline" class="rounded-full border-cyan-500/25 bg-cyan-500/8 text-cyan-300">
        <span class="size-1.5 rounded-full bg-current" aria-hidden="true" /> 仅模拟 · 无真实连接
      </Badge>
    </div>

    <div v-if="readOnly" class="flex items-start gap-3 rounded-xl border border-amber-400/20 bg-amber-400/6 p-3 sm:p-4" role="status">
      <PhWarningCircle class="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden="true" />
      <div class="space-y-1">
        <p class="text-sm font-medium text-amber-200">{{ snapshot ? '只读模拟快照' : '访问数据不可用' }}</p>
        <p class="text-sm text-muted-foreground">
          {{ readOnlyReason }}{{ snapshot ? ' 下方为预设数据，不代表主机当前状态。' : ' 此主机暂无模拟访问快照。' }}
        </p>
      </div>
    </div>

    <template v-if="snapshot && section === 'network'">
      <section class="ops-panel overflow-hidden" aria-labelledby="access-listeners-title">
        <header class="flex flex-wrap items-start gap-3 border-b p-4 sm:px-5">
          <span class="ops-icon">
            <PhPlugsConnected class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <h3 id="access-listeners-title" class="text-sm font-semibold text-card-foreground">本机监听</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">进程绑定的本地地址与端口。正在监听不等于外部可达。</p>
          </div>
          <Badge variant="secondary" class="rounded-full font-mono">{{ snapshot.listeners.length }} TCP</Badge>
        </header>
        <div class="overflow-x-auto">
          <table class="ops-table w-full min-w-[27rem]" aria-labelledby="access-listeners-title">
            <thead><tr><th scope="col">本地监听地址</th><th scope="col">协议</th><th scope="col">进程</th><th scope="col">绑定范围</th></tr></thead>
            <tbody>
              <tr v-for="listener in snapshot.listeners" :key="listener.port">
                <td class="whitespace-nowrap font-mono text-cyan-200">{{ listener.address }}:{{ listener.port }}</td>
                <td class="font-mono text-muted-foreground">TCP</td>
                <td class="font-mono">{{ listener.process }}</td>
                <td class="whitespace-nowrap text-muted-foreground">{{ listener.bind }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="ops-panel overflow-hidden" aria-labelledby="access-ufw-title">
        <header class="flex flex-wrap items-start gap-3 border-b p-4 sm:px-5">
          <span class="ops-icon">
            <PhShieldCheck class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <h3 id="access-ufw-title" class="text-sm font-semibold text-card-foreground">防火墙 · UFW</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">默认拒绝入站、允许出站。以下列出入站放行例外，不用于判断外部是否可达。</p>
          </div>
          <Badge variant="outline" class="rounded-full border-emerald-400/20 bg-emerald-400/8 text-emerald-300">模拟启用</Badge>
        </header>
        <div class="overflow-x-auto">
          <table class="ops-table w-full min-w-[32rem]" aria-labelledby="access-ufw-title">
            <thead><tr><th scope="col">规则</th><th scope="col">端口 / 协议</th><th scope="col">允许来源</th><th scope="col" class="text-right">操作</th></tr></thead>
            <tbody>
              <tr v-for="rule in snapshot.rules" :key="rule.id">
                <td class="whitespace-nowrap font-medium">{{ rule.label }}</td>
                <td class="whitespace-nowrap font-mono text-cyan-200">{{ rule.port }}/TCP</td>
                <td class="whitespace-nowrap font-mono text-muted-foreground">{{ rule.source }}</td>
                <td class="text-right">
                  <Badge v-if="rule.protected" variant="outline" class="rounded-full border-cyan-500/25 bg-cyan-500/8 text-cyan-300" title="不可移除 SSH 管理规则">
                    <PhLockKey aria-hidden="true" /> 受保护
                  </Badge>
                  <Button v-else type="button" variant="ghost" size="sm" class="rounded-lg text-muted-foreground" :disabled="readOnly"
                    :aria-label="`模拟移除 ${rule.label} 规则`" @click="removeRule(rule)">移除</Button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <form class="grid items-end gap-3 border-t bg-muted/15 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5" @submit.prevent="addRule">
          <label class="grid min-w-0 gap-1.5 text-xs font-medium">
            预设规则
            <select v-model="ruleChoice" class="ops-field w-full min-w-0" :disabled="readOnly">
              <option v-for="rule in rulePresets" :key="rule.id" :value="rule.id">
                {{ rule.label }} · {{ rule.port }}/TCP{{ ruleExists(rule.id) ? '（已添加）' : '' }}
              </option>
            </select>
          </label>
          <Button type="submit" class="h-9 justify-self-start rounded-lg" :disabled="readOnly || !selectedRule || ruleExists(selectedRule.id)">
            <PhPlus aria-hidden="true" /> 添加样例规则
          </Button>
          <p v-if="selectedRule" class="text-xs text-muted-foreground sm:col-span-2">放行来源 <span class="font-mono">{{ selectedRule.source }}</span> · 仅修改模拟 UFW 规则。</p>
        </form>
      </section>

      <section class="ops-panel overflow-hidden" aria-labelledby="access-probes-title">
        <header class="flex flex-wrap items-start gap-3 border-b p-4 sm:px-5">
          <span class="ops-icon">
            <PhPulse class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <h3 id="access-probes-title" class="text-sm font-semibold text-card-foreground">可达性探测</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">预设观察点的 TCP 握手结果，与本机监听、UFW 规则分开展示。</p>
          </div>
          <Button type="button" variant="outline" size="sm" class="rounded-lg" :disabled="readOnly" @click="repeatProbe">
            <PhArrowClockwise aria-hidden="true" /> 重新模拟探测
          </Button>
        </header>
        <div class="overflow-x-auto">
          <table class="ops-table w-full min-w-[27rem]" aria-labelledby="access-probes-title">
            <thead><tr><th scope="col">目标端点</th><th scope="col">观察点</th><th scope="col">模拟结果</th></tr></thead>
            <tbody>
              <tr v-for="probe in snapshot.probes" :key="probe.id">
                <td class="font-mono text-cyan-200">{{ probe.endpoint }}</td>
                <td class="whitespace-nowrap text-muted-foreground">{{ probe.vantage }}</td>
                <td>
                  <Badge variant="outline" class="rounded-full" :class="probe.reachable ? 'border-emerald-400/20 bg-emerald-400/8 text-emerald-300' : 'border-amber-400/20 bg-amber-400/8 text-amber-300'">
                    <span class="size-1.5 rounded-full bg-current" aria-hidden="true" /> {{ probe.reachable ? '可达' : '超时' }}
                  </Badge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
          {{ snapshot.probedAt ? `最近一次模拟探测 ${snapshot.probedAt} UTC` : `预设快照 ${host.observedAt} UTC` }} · 结果固定，不发送网络请求。
        </p>
      </section>
    </template>

    <template v-else-if="snapshot && section === 'ssh'">
      <section class="ops-panel overflow-hidden" aria-labelledby="access-auth-title">
        <header class="flex flex-wrap items-start gap-3 border-b p-4 sm:px-5">
          <span class="ops-icon">
            <PhShieldCheck class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <h3 id="access-auth-title" class="text-sm font-semibold text-card-foreground">SSH 登录策略</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">下方是主机的模拟认证配置，不代表管理连接状态。</p>
          </div>
          <Badge variant="outline" class="rounded-full border-emerald-400/20 bg-emerald-400/8 text-emerald-300">公钥认证启用</Badge>
        </header>
        <div class="flex flex-wrap items-start justify-between gap-3 p-4 sm:px-5">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-sm font-medium">密码登录</p>
              <Badge variant="outline" class="rounded-full" :class="snapshot.passwordEnabled ? 'border-amber-400/20 bg-amber-400/8 text-amber-300' : 'border-emerald-400/20 bg-emerald-400/8 text-emerald-300'">
                {{ snapshot.passwordEnabled ? '已启用' : '已关闭' }}
              </Badge>
            </div>
            <p v-if="!snapshot.passwordEnabled" class="mt-2 text-xs leading-relaxed text-muted-foreground">当前模拟策略仅允许公钥认证。</p>
            <p v-else-if="replacement" id="access-password-help" class="mt-2 inline-flex items-center gap-1.5 text-xs leading-relaxed text-emerald-300">
              <PhCheckCircle class="size-3.5 shrink-0" aria-hidden="true" /> 「{{ replacement.label }}」已通过模拟验证，可以关闭密码登录。
            </p>
            <p v-else id="access-password-help" class="mt-2 text-xs leading-relaxed text-muted-foreground">关闭前，请添加「运维轮换样例」，再对该公钥执行模拟验证。</p>
          </div>
          <Button v-if="snapshot.passwordEnabled" type="button" variant="outline" class="rounded-lg" :disabled="readOnly || !replacement"
            aria-describedby="access-password-help" @click="disablePassword">
            <PhLockKey aria-hidden="true" /> 模拟关闭密码登录
          </Button>
        </div>
      </section>

      <section class="ops-panel overflow-hidden" aria-labelledby="access-users-title">
        <header class="flex items-start gap-3 border-b p-4 sm:px-5">
          <span class="ops-icon">
            <PhUsers class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h3 id="access-users-title" class="text-sm font-semibold text-card-foreground">预设登录用户</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">公钥按用户授权；部署用户不替代运维管理入口。</p>
          </div>
        </header>
        <dl class="grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div v-for="user in sshUsers" :key="user.name" class="px-4 py-3 sm:px-5">
            <dt class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-sm font-medium text-cyan-200">{{ user.name }}</span>
              <Badge variant="secondary" class="rounded-full">{{ user.role }}</Badge>
            </dt>
            <dd class="mt-1 text-xs text-muted-foreground">{{ user.use }}</dd>
          </div>
        </dl>
      </section>

      <section class="ops-panel overflow-hidden" aria-labelledby="access-keys-title">
        <header class="flex flex-wrap items-start gap-3 border-b p-4 sm:px-5">
          <span class="ops-icon">
            <PhFingerprint class="size-4" aria-hidden="true" />
          </span>
          <div class="min-w-0 flex-1">
            <h3 id="access-keys-title" class="text-sm font-semibold text-card-foreground">已授权公钥</h3>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">只显示虚构指纹。最后一把已验证的管理公钥不可撤销。</p>
          </div>
          <Badge variant="secondary" class="rounded-full font-mono">{{ snapshot.keys.length }} 把</Badge>
        </header>
        <div class="overflow-x-auto">
          <table class="ops-table w-full min-w-[34rem]" aria-labelledby="access-keys-title">
            <thead><tr><th scope="col">名称 / 模拟指纹</th><th scope="col">用户</th><th scope="col">模拟验证状态</th><th scope="col" class="text-right">操作</th></tr></thead>
            <tbody>
              <tr v-for="key in snapshot.keys" :key="key.id">
                <td>
                  <p class="font-medium">{{ key.label }}</p>
                  <p class="mt-0.5 font-mono text-xs break-all text-cyan-200">{{ key.fingerprint }}</p>
                </td>
                <td class="font-mono text-muted-foreground">{{ key.user }}</td>
                <td>
                  <Badge variant="outline" class="rounded-full" :class="key.verified ? 'border-emerald-400/20 bg-emerald-400/8 text-emerald-300' : 'border-amber-400/20 bg-amber-400/8 text-amber-300'">
                    {{ key.verified ? '已验证' : '待验证' }}
                  </Badge>
                </td>
                <td class="text-right">
                  <div class="flex flex-wrap items-center justify-end gap-1">
                    <Badge v-if="isProtectedKey(snapshot, key)" variant="outline" class="rounded-full border-cyan-500/25 bg-cyan-500/8 text-cyan-300" title="唯一已验证的管理公钥">
                      <PhLockKey aria-hidden="true" /> 受保护
                    </Badge>
                    <template v-else>
                      <Button v-if="!key.verified" type="button" variant="outline" size="sm" class="rounded-lg" :disabled="readOnly"
                        :aria-label="`模拟验证 ${key.label}`" @click="verifyKey(key)">模拟验证</Button>
                      <Button type="button" variant="ghost" size="sm" class="rounded-lg text-muted-foreground" :disabled="readOnly"
                        :aria-label="`模拟撤销 ${key.label}`" @click="revokeKey(key)">撤销</Button>
                    </template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <form class="grid items-end gap-3 border-t bg-muted/15 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5" @submit.prevent="addKey">
          <label class="grid min-w-0 gap-1.5 text-xs font-medium">
            预设公钥
            <select v-model="keyChoice" class="ops-field w-full min-w-0" :disabled="readOnly">
              <option v-for="key in keyPresets" :key="key.id" :value="key.id">
                {{ key.user }} · {{ key.label }}{{ keyExists(key.id) ? '（已添加）' : '' }}
              </option>
            </select>
          </label>
          <Button type="submit" class="h-9 justify-self-start rounded-lg" :disabled="readOnly || !selectedKey || keyExists(selectedKey.id)">
            <PhPlus aria-hidden="true" /> 添加样例公钥
          </Button>
          <p class="text-xs text-muted-foreground sm:col-span-2">新增公钥初始为待验证。仅可选预设样例，不接受真实密钥或密码。</p>
        </form>
      </section>
    </template>
  </div>
</template>
