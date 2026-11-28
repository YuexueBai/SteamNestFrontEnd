import { createRouter, createWebHashHistory } from 'vue-router'

import AccountCenterPage from '@/components/account/AccountCenterPage.vue'
import AwardsRoute from '@/components/awards/AwardsRoute.vue'
import GameGiftingPage from '@/components/games/GameGiftingPage.vue'

/** hash 路由：静态托管刷新任意子路由都不会 404。 */
const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'awards', component: AwardsRoute },
    { path: '/games', name: 'games', component: GameGiftingPage },
    { path: '/account', name: 'account', component: AccountCenterPage },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

export default router
