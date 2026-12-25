import { createRouter, createWebHistory } from 'vue-router'

const AwardsRoute = () => import('@/components/awards/AwardsRoute/AwardsRoute.vue')

/**
 * HTML5 History 路由（无 `#`）：生产由 Nginx `try_files $uri $uri/ /index.html` 回落，
 * 开发由 Vite SPA fallback 处理，刷新任意子路由都不会 404。
 * 首页 `/` 默认重定向至 `/games`（兼容历史 `/?tab=rewards` 书签跳转至 `/rewards`）；
 * 工作台与账号中心均按路由动态分包加载，游戏工作台面板在组件内按需异步加载。
 */
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: (to) => (to.query.tab === 'rewards' ? '/rewards' : '/games'),
    },
    { path: '/rewards', name: 'rewards', component: AwardsRoute },
    { path: '/games', name: 'games', component: AwardsRoute },
    {
      path: '/account',
      name: 'account',
      component: () => import('@/components/account/AccountCenterPage/AccountCenterPage.vue'),
    },
    { path: '/:pathMatch(.*)*', redirect: '/games' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
// 兼容历史 /#/... 书签或旧标签页，统一替换为无 # 的 History 路径。
router.beforeEach((to) => {
  if (to.hash.startsWith('#/')) {
    const resolved = router.resolve(to.hash.slice(1))
    const query = Object.keys(resolved.query).length > 0 ? resolved.query : to.query
    return {
      path: resolved.path,
      query,
      hash: '',
      replace: true,
    }
  }
})
export default router