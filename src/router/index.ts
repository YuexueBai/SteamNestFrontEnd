import { createRouter, createWebHashHistory } from 'vue-router'

import AwardsRoute from '@/components/awards/AwardsRoute/AwardsRoute.vue'

/**
 * hash 路由：静态托管刷新任意子路由都不会 404。
 * 游戏页与账号中心按路由动态分包加载，避免非游戏首屏打包游戏模块。
 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'awards', component: AwardsRoute },
    {
      path: '/games',
      name: 'games',
      redirect: { path: '/', query: { tab: 'games' } },
    },
    {
      path: '/account',
      name: 'account',
      component: () => import('@/components/account/AccountCenterPage/AccountCenterPage.vue'),
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

export default router
