import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { configureHttp } from './api/http'
import App from './App.vue'
import { setupMotionBudget } from './framework/motionBudget'
import router from './router'
import { useAuthStore } from './stores/auth'

import './styles/graphite.css'
import './styles/index.css'
import './styles/shared.css'
import './styles/orders.css'

const pinia = createPinia()
const authStore = useAuthStore(pinia)
// 挂载全局失焦定格与 30 FPS 动效治理。
setupMotionBudget()
// 在挂载任何组件与发起首个请求之前完成全局鉴权与 401 钩子装配。
configureHttp({
  getToken: () => authStore.validatedSession?.accessToken ?? null,
  onUnauthorized: (token) => authStore.handleUnauthorizedSession(token),
})
authStore.setupCrossTabSync()
createApp(App).use(pinia).use(router).mount('#app')