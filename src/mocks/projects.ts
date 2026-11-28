import { computed } from 'vue'
import { getServiceInventory } from './serviceCatalog'

// 项目归属是登记关系，不按进程名称、镜像或主机分组推断。
const projects = [
  { id: 'platform', name: '业务平台', services: ['production-api', 'console-web', 'primary-db'] },
  { id: 'automation', name: '任务中心', services: ['job-scheduler', 'report-worker', 'test-worker'] },
  { id: 'edge', name: '边缘服务', services: ['edge-status'] },
  { id: 'backup', name: '数据备份', services: ['snapshot-backup'] },
]

const inventory = computed(getServiceInventory)

export function projectsOnHost(hostId: string) {
  return projects.flatMap((project) => {
    const services = inventory.value.flatMap((service) => {
      if (!project.services.includes(service.id)) return []
      const instances = service.instances.filter((instance) => instance.hostId === hostId)
      return instances.length ? [{ id: service.id, name: service.name, instances }] : []
    })
    return services.length ? [{ id: project.id, name: project.name, services }] : []
  })
}
