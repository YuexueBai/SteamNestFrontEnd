import { inject, provide, type InjectionKey } from 'vue'

import type { SteamAccount } from '@/types/steam'

export interface PromptBindOptions {
  context?: 'account' | 'checkout'
}
/** 支付/赠送类动作统一使用的身份守卫。 */
export interface IdentityGate {
  promptBind(options?: PromptBindOptions): Promise<SteamAccount | null>
  openLogin(): Promise<boolean>
  handleUnauthorized(): void
}
export const identityGateKey: InjectionKey<IdentityGate> = Symbol('sn-identity-gate')
export function provideIdentityGate(gate: IdentityGate): void {
  provide(identityGateKey, gate)
}
const fallbackGate: IdentityGate = {
  promptBind: () => Promise.resolve(null),
  openLogin: () => Promise.resolve(false),
  handleUnauthorized: () => {},
}
/**
 * 支付与绑定守卫接入约定（荣誉 / 游戏工作台共用）；不要在挂载、登录成功或路由进入时自动调用 promptBind。
 */
export function useIdentityGate(): IdentityGate {
  return inject(identityGateKey, fallbackGate)
}