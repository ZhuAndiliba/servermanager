import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { activeAlerts } from './alerts'
import { getDomainInventory } from './domains'
import { fleet, incidentsFor } from './fleet'
import { sections, sshLabels } from './hosts'
import { getServiceInventory } from './serviceCatalog'

export interface ChatContext {
  key: string
  label: string
  summary: string
}

export function contextForPage(route: RouteLocationNormalizedLoaded): ChatContext {
  const page = String(route.name ?? 'servers')
  if (page === 'host') {
    const host = fleet.value.find((item) => item.id === route.params.hostId)
    if (!host) return { key: 'missing-host', label: '未找到的主机', summary: '当前主机不在演示清单中，没有可用采样。' }
    const section = sections.flatMap((group) => group.items).find((item) => item.id === route.params.section)
    const object = typeof route.query.object === 'string' ? route.query.object.slice(0, 160) : ''
    const metrics = host.metrics
    const issues = incidentsFor(host).map((issue) => issue.label)
    return {
      key: JSON.stringify([page, host.id, section?.id ?? 'overview', object]),
      label: [host.name, section?.label ?? '概览', object].filter(Boolean).join(' / '),
      summary: `${host.name}：${host.heartbeat === 'fresh' ? '探针在线' : '探针心跳中断'}，${sshLabels[host.ssh]}。${metrics ? `最新样例：CPU ${metrics.cpu}%，内存 ${metrics.memory}，${metrics.disk} 使用率 ${metrics.diskUsage}%。` : '暂无新的资源数据。'}${issues.length ? `当前需关注：${issues.join('、')}。` : '没有登记的主机告警。'}`,
    }
  }
  if (page.startsWith('domain-')) {
    const domains = getDomainInventory()
    const item = domains.find((domain) => domain.id === route.params.domainId)
    if (page === 'domain-detail' && !item) return { key: 'missing-domain', label: '未找到的域名', summary: '当前域名不在资产清单中。' }
    return item ? { key: `domain:${item.id}`, label: `域名 / ${item.id}`, summary: `预期解析 ${item.expected ?? '未知'}，主服务器上次观测为 ${item.observed ?? '未知'}。站点快照：${item.http ?? '未观测'}。证书到期日：${item.tlsExpiry ?? '未知'}；注册域到期日：${item.registrationExpiry ?? '未知'}。` }
      : { key: page, label: '域名资产', summary: `登记了 ${domains.length} 个主机名入口，其中 ${domains.filter((row) => row.issues.length).length} 个有待关注事项。DNS、站点 HTTP 和证书是独立观测。` }
  }
  if (page.startsWith('service-')) {
    const services = getServiceInventory()
    const item = services.find((service) => service.id === route.params.serviceId)
    if (page === 'service-detail' && !item) return { key: 'missing-service', label: '未找到的服务', summary: '当前服务不在目录中。' }
    return item ? { key: `service:${item.id}`, label: `服务 / ${item.name}`, summary: `${item.total} 个登记实例，${item.running} 个已确认运行、${item.stopped} 个停止、${item.unknown} 个未知。入口检查：${item.entry.label}。` }
      : { key: page, label: '服务总览', summary: `目录里有 ${services.length} 项服务。实例是否运行与业务入口能否响应是两个不同的指标。` }
  }
  if (page === 'alerts') return { key: page, label: '告警中心', summary: `共 ${activeAlerts.value.length} 条活动告警。${activeAlerts.value.slice(0, 3).map((alert) => `${alert.resource}：${alert.label}`).join('；')}。` }
  return { key: 'servers', label: '服务器总览', summary: `共有 ${fleet.value.length} 台登记服务器，${fleet.value.filter((host) => host.heartbeat === 'fresh').length} 台探针在线。${fleet.value.filter((host) => incidentsFor(host).length).length} 台存在资源、服务或连接异常。` }
}

export function demoAnswer(scope: ChatContext, question: string, previousUserText?: string) {
  if (/下一步|怎么查|排查/.test(question)) {
    const next = scope.key.startsWith('domain') ? '先比较预期和观测解析值，再区分证书到期与注册域到期。最后到关联站点查看 HTTP 快照。'
      : scope.key.startsWith('service') ? '分别核对入口检查和每个实例的状态，再打开异常实例所在主机的日志。'
      : '先区分探针失联、SSH 失败和业务故障。选择对应告警，核对最后采样时间，再查看关联服务或容器的日志。'
    return `${scope.summary}\n\n建议：${next}`
  }
  if (previousUserText && /上次|上一[条个句]|刚才|之前问/.test(question)) return `你在这个会话里上一条消息是：“${previousUserText}”。会话范围仍为「${scope.label}」。`
  if (/状态|概括|总结|告警|磁盘|证书|实例|DNS/i.test(question)) return scope.summary
  return `已记录你的问题。这是固定场景的原型回复，不是主服务器 Claude 的实际回答。\n\n当前会话的上下文快照：${scope.summary}`
}
