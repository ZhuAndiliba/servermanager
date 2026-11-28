import type { Host } from './hosts'

export type WindowHours = 1 | 6 | 24
export type Point = { time: string; value: number | null }

const profiles = {
  cpu: [-12, -14, -6, -9, 2, -3, 5, 21, 15, 6, 11, 8, 13, 5, 9, 1, 4, 0],
  memory: [-14, -12, -13, -10, -10, -2, 3, 1, 7, 9, 7, 4, 1, 2, 0, -3, -1, 0],
  ingress: [-8, -9, -6, 0, 17, 21, 5, -3, -9, 2, 4, 1, 16, 8, 2, 6, 7, 0],
  egress: [1, 5, 13, 2, 6, 2, -4, -3, 7, 10, 6, 12, 5, 8, 21, 9, 12, 0],
  disk: [12, 8, 5, 1, -3, -5, -10, -9, -6, -7, -4, -3, -5, 0, 4, 5, 8, 0],
}

export function trend(host: Host, current: number, hours: WindowHours, scale = 1, ceiling?: number, metric: keyof typeof profiles = 'cpu'): Point[] {
  if (!host.metrics) return []
  const hour = 60 * 60 * 1000
  const end = Date.parse(`2026-11-28T${host.observedAt}Z`)
  const samples = hours === 1 ? 18 : hours === 6 ? 21 : 24
  const profile = profiles[metric]
  const seed = host.id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return Array.from({ length: samples }, (_, index) => {
    const isLast = index === samples - 1
    const offset = profile[(seed + index + hours) % profile.length] ?? 0
    const value = isLast ? current : Math.min(ceiling ?? Infinity, Math.max(0, current + offset * scale))
    const time = new Date(end - (1 - index / (samples - 1)) * hours * hour).toISOString()
    return { time, value: index === 6 && hours !== 1 ? null : Math.round(value * 10) / 10 }
  })
}

export function getVolumes(host: Host) {
  if (!host.metrics) return []
  const { disk, diskUsage } = host.metrics
  const mainCapacity = disk === '/var' ? 100 : disk === '/data' ? 500 : 80
  const primary = { path: disk, device: '/dev/vda1', fs: 'ext4', capacity: mainCapacity, used: Math.round(mainCapacity * diskUsage / 100 * 10) / 10, usage: diskUsage, inode: disk === '/var' ? 38 : 21 }
  return disk === '/' ? [primary] : [primary, { path: '/', device: '/dev/vdb1', fs: 'ext4', capacity: 64, used: 17.9, usage: 28, inode: 14 }]
}
