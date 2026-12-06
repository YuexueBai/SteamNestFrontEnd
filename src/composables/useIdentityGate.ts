import { inject, provide, type InjectionKey } from 'vue'

import type { SteamAccount } from '@/types/steam'

export interface PromptBindOptions {
  context?: 'account' | 'checkout'
}

/** 支付/赠送类动作统一使用的身份守卫。 */
export interface IdentityGate {
  /** 已绑定直接返回账号；未绑定时打开遮罩；登录或绑定取消返回 null。 */
  promptBind(options?: PromptBindOptions): Promise<SteamAccount | null>
  /** 打开登录遮罩；登录成功返回 true，取消返回 false。 */
  openLogin(): Promise<boolean>
  /** 401 后清会话、关闭弹层并重新打开登录。 */
  handleUnauthorized(): void
}

export const identityGateKey: InjectionKey<IdentityGate> = Symbol('sn-identity-gate')

/** 由 AppShell 在 setup 中调用一次。 */
export function provideIdentityGate(gate: IdentityGate): void {
  provide(identityGateKey, gate)
}

const fallbackGate: IdentityGate = {
  promptBind: () => Promise.resolve(null),
  openLogin: () => Promise.resolve(false),
  handleUnauthorized: () => {},
}

/**
 * 支付与绑定守卫接入约定（荣誉 / 游戏工作台共用）：
 *   const account = await gate.promptBind({ context: 'checkout' })
 *   if (!account) return // 保留当前页面与已填内容
 * 不要在页面挂载、登录成功或路由进入时自动调用 promptBind。
 */
export function useIdentityGate(): IdentityGate {
  return inject(identityGateKey, fallbackGate)
}
