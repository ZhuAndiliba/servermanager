import { createRouter, createWebHashHistory } from 'vue-router'
import ServerDetail from '@/views/ServerDetail.vue'
import ServerList from '@/views/ServerList.vue'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'servers', component: ServerList },
    { path: '/plugins', name: 'plugins', component: () => import('@/views/PluginCenter.vue') },
    { path: '/alerts', name: 'alerts', component: ServerList },
    { path: '/services', name: 'service-list', component: () => import('@/views/ServiceInventory.vue') },
    { path: '/services/:serviceId', name: 'service-detail', component: () => import('@/views/ServiceInventory.vue') },
    { path: '/domains', name: 'domain-list', component: () => import('@/views/DomainInventory.vue') },
    { path: '/domains/:domainId', name: 'domain-detail', component: () => import('@/views/DomainInventory.vue') },
    { path: '/servers/:hostId/:section?', name: 'host', component: ServerDetail },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
