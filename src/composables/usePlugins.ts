import { ref } from 'vue'
import type { Section } from '@/mocks/hosts'

interface BuiltinPlugin {
  id: string
  name: string
  description: string
  scope: string
  placements: string[]
  sections?: Section[]
  routes?: string[]
}

export const plugins: BuiltinPlugin[] = [
  { id: 'docker', name: 'Docker', description: '查看容器清单、退出原因和日志，模拟重启指定容器。', scope: '工作负载', placements: ['主机卡片摘要', '单机容器页'], sections: ['docker'] },
  { id: 'monitoring', name: '资源监控', description: '展示 CPU、内存、网络采样、磁盘与历史趋势。主机身份和心跳始终可见。', scope: '监控', placements: ['主机卡片读数', '资源趋势', '磁盘详情'], sections: ['disks'] },
  { id: 'systemd', name: '系统服务', description: '查询 systemd 单元与日志，预览服务启停。', scope: '工作负载', placements: ['单机系统服务页'], sections: ['services'] },
  { id: 'network', name: '网络与端口', description: '区分本机监听、UFW 策略与探测，演示规则变更。', scope: '网络', placements: ['单机网络与端口页'], sections: ['network'] },
  { id: 'websites', name: '网站与 Nginx', description: '跟踪站点响应和代理上游，检查并模拟重载配置。', scope: '站点', placements: ['单机站点页', '站点告警'], sections: ['sites'] },
  { id: 'domains', name: '域名资产', description: '检查 DNS 观测、证书及注册域到期信息。', scope: '站点', placements: ['域名资产菜单', '域名告警'], routes: ['domain-list', 'domain-detail'] },
  { id: 'ssh-keys', name: 'SSH 与公钥', description: '查看预置指纹与登录策略。关闭此页不改变现有 SSH 连接或密钥。', scope: '访问', placements: ['单机 SSH 与公钥页'], sections: ['ssh'] },
  { id: 'chat', name: '运维聊天', description: '按页面上下文打开模拟会话；停用不删除聊天历史。', scope: '助手', placements: ['快捷聊天', '会话历史'] },
]

const key = 'nexus:disabled-plugins:v1'
const disabled = ref<string[]>([])
export const pluginStorageWarning = ref('')
function restore(raw: string | null) {
  const value: unknown = raw === null ? [] : JSON.parse(raw)
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) throw new Error('Invalid preference')
  disabled.value = plugins.filter((p) => value.includes(p.id)).map((p) => p.id)
}
try { restore(localStorage.getItem(key)) } catch { pluginStorageWarning.value = '无法读取插件偏好，当前使用默认设置。' }
function onStorage(event: StorageEvent) {
  if (event.key !== key && event.key !== null) return
  try { restore(event.newValue); pluginStorageWarning.value = '' } catch { pluginStorageWarning.value = '无法同步插件偏好，已保留当前设置。' }
}
window.addEventListener('storage', onStorage)
import.meta.hot?.dispose(() => window.removeEventListener('storage', onStorage))

export function isEnabled(id: string) { return plugins.some((p) => p.id === id) && !disabled.value.includes(id) }
export function setEnabled(id: string, on: boolean) {
  if (!plugins.some((p) => p.id === id) || on === isEnabled(id)) return
  disabled.value = on ? disabled.value.filter((item) => item !== id) : [...disabled.value, id]
  try { localStorage.setItem(key, JSON.stringify(disabled.value)); pluginStorageWarning.value = '' }
  catch { pluginStorageWarning.value = '无法保存到浏览器，本次开关只对当前页面有效。' }
}
export function pluginFor(section?: Section, route?: string) {
  return plugins.find((p) => (section && p.sections?.includes(section)) || (route && p.routes?.includes(route)))
}
export function sectionEnabled(section: Section) {
  const plugin = pluginFor(section)
  return !plugin || isEnabled(plugin.id)
}
