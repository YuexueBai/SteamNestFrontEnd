import { describe, expect, it } from 'vitest'

import type { AwardProviderView, ProviderReason } from '@/types/awards'
import type { GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'

import {
  BalanceContent,
  FriendshipContent,
  PointsContent,
  ProviderRowContent,
  type FriendshipContentInput,
} from './ProviderRowContent'

const awardProvider = (overrides: Partial<AwardProviderView> = {}): AwardProviderView => ({
  steam_id: '76561198000000001',
  nickname: '服务账号',
  avatar_url: null,
  points: 5000,
  available_points: 5000,
  selectable: true,
  reason: 'ok',
  reserved_points: 0,
  personalized: true,
  ordered_reactionids: null,
  giftable_reactionids: null,
  gifted_reactionids: null,
  ...overrides,
})
const giftProvider = (overrides: Partial<GiftProvider> = {}): GiftProvider => ({
  steam_id: '76561198000000001',
  nickname: '服务账号',
  avatar_url: null,
  eligible: false,
  reason: 'not_friend',
  friendship_days: null,
  required_friend_days: 0,
  error: null,
  ...overrides,
})
const friendshipInput = (overrides: Partial<FriendshipContentInput> = {}): FriendshipContentInput => ({
  steamId: '76561198000000002',
  displayName: '服务账号二号',
  provider: giftProvider({ steam_id: '76561198000000002' }),
  actionEnabled: true,
  authenticated: true,
  signedIn: true,
  sessionValidating: false,
  providersError: false,
  ...overrides,
})
const friendRequest = (overrides: Partial<ServiceFriendRequest> = {}): ServiceFriendRequest => ({
  target_steam_id: '76561198000000099',
  service_steam_id: '76561198000000002',
  status: 'pending',
  attempts: 1,
  error: null,
  created_at: '',
  updated_at: '',
  expires_at: null,
  resolved_at: null,
  ...overrides,
})

describe('PointsContent', () => {
  it('可用点数显示图标并附口语化摘要，已占用点数按条件展示', () => {
    const content = new PointsContent(awardProvider({ available_points: 12345, reserved_points: 1200 }))
    expect(content.showCoin).toBe(true)
    expect(content.text).toBe('12,345')
    expect(content.summary).toBe('可用点数 12,345')
    expect(content.reservedNote).toBe('（已占用 1,200 点）')
  })

  it('点数不足、全部已下单与阻断原因保留既有文案', () => {
    const insufficient = new PointsContent(awardProvider({ available_points: 1000, reason: 'insufficient_points' }))
    expect(insufficient.showCoin).toBe(true)
    expect(insufficient.text).toBe('1,000 · 点数不足')
    expect(insufficient.summary).toBe('可用点数 1,000 · 点数不足')

    const allOrdered = new PointsContent(awardProvider({ reason: 'all_ordered', reserved_points: 300 }))
    expect(allOrdered.showCoin).toBe(false)
    expect(allOrdered.text).toBe('已全部下单')
    expect(allOrdered.summary).toBe('已全部下单')
    expect(allOrdered.reservedNote).toBe('（已占用 300 点）')

    expect(new PointsContent(awardProvider({ reason: 'cookie_expired' }))).toMatchObject({
      showCoin: false,
      text: '服务账号 Cookie 已失效',
      reservedNote: '',
    })
    expect(new PointsContent(awardProvider({ reason: 'points_unavailable' }))).toMatchObject({
      showCoin: false,
      text: '无法读取服务账号点数',
    })
    expect(new PointsContent(awardProvider({ reason: 'target_is_provider' }))).toMatchObject({
      showCoin: false,
      text: '收礼账号不能作为服务账号',
    })
  })

  it('点数为空时回退到原因文案，未知原因回退点数不可用', () => {
    expect(new PointsContent(awardProvider({ points: null, available_points: null, reason: 'points_unavailable' }))).toMatchObject({
      showCoin: false,
      text: '无法读取服务账号点数',
    })
    const unknownReason = new PointsContent(
      awardProvider({ points: null, available_points: null, reason: 'unknown' as ProviderReason }),
    )
    expect(unknownReason.showCoin).toBe(false)
    expect(unknownReason.text).toBe('点数不可用')
  })

  it('非个人化或硬阻断账号不展示已占用点数', () => {
    expect(new PointsContent(awardProvider({ personalized: false, reserved_points: 300 })).reservedNote).toBe('')
    expect(new PointsContent(awardProvider({ reason: 'target_is_provider', reserved_points: 300 })).reservedNote).toBe('')
    expect(new PointsContent(awardProvider({ reserved_points: 0 })).reservedNote).toBe('')
  })
})

describe('BalanceContent', () => {
  it('余额就绪优先展示可用余额，缺失时回退余额字段', () => {
    const available = new BalanceContent({
      provider: giftProvider({ balance_status: 'ready', available_formatted: '¥120.00', balance_formatted: '¥100.00' }),
    })
    expect(available.showCoin).toBe(false)
    expect(available.text).toBe('可用余额 ¥120.00')
    expect(available.summary).toBe('可用余额 ¥120.00')

    const fallback = new BalanceContent({
      provider: giftProvider({ balance_status: 'ready', balance_formatted: '¥80.00' }),
    })
    expect(fallback.text).toBe('可用余额 ¥80.00')
  })

  it('读取中、不可用与空余额使用固定占位文案', () => {
    expect(new BalanceContent({ provider: null, loading: true }).text).toBe('可用余额 读取中…')
    expect(new BalanceContent({ provider: null, loading: false }).text).toBe('可用余额 —')
    expect(new BalanceContent({ provider: giftProvider({ reason: 'unavailable' }) }).text).toBe('可用余额 不可用')
    expect(new BalanceContent({ provider: giftProvider({ balance_status: 'unknown' }) }).text).toBe('可用余额 —')
  })

  it('预扣金额按币种格式化', () => {
    expect(
      new BalanceContent({
        provider: giftProvider({ reserved_cents: 250, balance_currency: 'CNY' }),
      }).reservedNote,
    ).toBe('（已预扣 ¥2.50）')
    expect(
      new BalanceContent({
        provider: giftProvider({ reserved_cents: 125, balance_currency: 'USD' }),
      }).reservedNote,
    ).toBe('（已预扣 $1.25）')
    expect(new BalanceContent({ provider: giftProvider({ reserved_cents: 0 }) }).reservedNote).toBe('')
  })
})

describe('FriendshipContent', () => {
  it('把好友资格原因转换为标签、语气、tooltip 与可访问摘要', () => {
    const eligible = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'eligible', eligible: true, friendship_days: 12, required_friend_days: 5 }),
      }),
    )
    expect(eligible.statusText).toBe('好友 12 天 · 可赠送')
    expect(eligible.action).toMatchObject({
      kind: 'days',
      label: '好友 12 天',
      tone: 'ok',
      tooltip: '已成为好友 12 天（已满 5 天，可赠送）',
      busy: false,
      disabled: false,
    })
    expect(eligible.ariaSummary).toBe('好友 12 天')
    expect(eligible.kind).toBe('days')
    expect(eligible.tone).toBe('ok')
    expect(eligible.busy).toBe(false)
    expect(eligible.disabled).toBe(false)
    expect(eligible.actionTooltip).toBe('已成为好友 12 天（已满 5 天，可赠送）')

    const noDays = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'eligible', eligible: true, friendship_days: null }) }),
    )
    expect(noDays.action).toMatchObject({ label: '已是好友', tone: 'ok', tooltip: '已是好友，满足赠送条件' })
    expect(noDays.statusText).toBe('可赠送')

    const checkDisabled = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'check_disabled', eligible: true }) }),
    )
    expect(checkDisabled.action).toMatchObject({
      label: '已是好友',
      tone: 'ok',
      tooltip: '已是好友，已关闭好友时长检查',
    })
    expect(checkDisabled.statusText).toBe('已关闭好友时长检查 · 可赠送')

    const tooRecent = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'friendship_too_recent', friendship_days: 2, required_friend_days: 5 }),
      }),
    )
    expect(tooRecent.action).toMatchObject({
      label: '好友 2/5 天',
      tone: 'warn',
      tooltip: '已成为好友 2 天，需满 5 天才可赠送',
    })
    expect(tooRecent.statusText).toBe('好友 2 天 · 需满 5 天')

    const tooRecentNoRequired = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'friendship_too_recent', friendship_days: 2, required_friend_days: 0 }),
      }),
    )
    expect(tooRecentNoRequired.action).toMatchObject({ label: '好友 2 天', tone: 'warn' })

    const tooRecentUnknownDays = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'friendship_too_recent', friendship_days: null, required_friend_days: 5 }),
      }),
    )
    expect(tooRecentUnknownDays.action).toMatchObject({ label: '时长不足', tone: 'warn' })

    const unknownSince = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'friend_since_unknown', eligible: false }) }),
    )
    expect(unknownSince.action).toMatchObject({ label: '时长未知', tone: 'warn' })
    const unknownSinceEligible = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'friend_since_unknown', eligible: true }) }),
    )
    expect(unknownSinceEligible.action).toMatchObject({ label: '时长未知', tone: 'ok' })

    const selfGift = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'target_is_provider' }) }),
    )
    expect(selfGift.action).toMatchObject({
      label: '不可自赠',
      tone: 'warn',
      tooltip: '收礼账号不能同时作为服务账号',
    })
  })

  it('未核验与不可用 fail-closed，绝不伪装成已是好友', () => {
    const unchecked = new FriendshipContent(friendshipInput({ provider: giftProvider({ reason: 'unchecked' }) }))
    expect(unchecked.action).toBeNull()
    expect(unchecked.ariaSummary).toBe('')
    expect(unchecked.statusText).toBe('正在读取好友状态…')
    expect(unchecked.statusText).not.toContain('已是好友')

    const unavailable = new FriendshipContent(friendshipInput({ provider: giftProvider({ reason: 'unavailable' }) }))
    expect(unavailable.action).toBeNull()
    expect(unavailable.statusText).toBe('暂时不可用')
    expect(unavailable.label).toBe('')
    expect(unavailable.kind).toBeNull()
  })

  it('尚未添加好友时按申请状态切换发送中、已发送、复制好友代码与添加好友', () => {
    const add = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'not_friend' }), displayName: '很长的服务账号名称用于验证提示' }),
    )
    expect(add.action).toMatchObject({
      kind: 'add',
      label: '添加好友',
      tone: 'muted',
      tooltip: '由「很长的服务账号名称用于验证提示」向你发送 Steam 好友申请',
    })

    const sending = new FriendshipContent(
      friendshipInput({ provider: giftProvider({ reason: 'not_friend' }), sending: true }),
    )
    expect(sending.action).toMatchObject({ kind: 'sending', label: '发送中…', tone: 'muted', busy: true, disabled: true })

    const pending = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'not_friend' }),
        friendRequest: friendRequest({ expires_at: '2099-01-01T00:00:00.000Z' }),
        nowMs: Date.parse('2026-01-01T00:00:00.000Z'),
      }),
    )
    expect(pending.action).toMatchObject({ kind: 'sent', label: '已发送', tone: 'muted', busy: false, disabled: false })
    expect(pending.actionTooltip).toContain('好友申请已发送，请在 Steam 中通过（')
    expect(pending.actionTooltip).toContain('前有效）')

    const expired = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'not_friend' }),
        friendRequest: friendRequest({ expires_at: '2020-01-01T00:00:00.000Z' }),
        nowMs: Date.parse('2026-01-01T00:00:00.000Z'),
      }),
    )
    expect(expired.action).toMatchObject({ kind: 'add', label: '添加好友' })

    const ignored = new FriendshipContent(
      friendshipInput({
        steamId: '76561198000000000',
        provider: giftProvider({ reason: 'not_friend' }),
        blockedReason: 'ignored',
        displayName: '被忽略的服务账号',
      }),
    )
    expect(ignored.action).toMatchObject({
      kind: 'copy-code',
      label: '手动添加',
      tone: 'warn',
      tooltip: '你曾在 Steam 忽略过「被忽略的服务账号」的好友邀请，点击复制好友代码 39734272并在 Steam 客户端手动添加',
    })

    const blocked = new FriendshipContent(
      friendshipInput({
        steamId: '76561198000000000',
        provider: giftProvider({ reason: 'not_friend' }),
        blockedReason: 'blocked',
        copied: true,
      }),
    )
    expect(blocked.action).toMatchObject({ kind: 'copy-code', label: '已复制', tone: 'ok' })
    expect(blocked.actionTooltip).toContain('存在屏蔽关系')
    expect(blocked.actionTooltip).toContain('好友代码 39734272')
  })

  it('未登录、未绑定、校验中与读取失败给出对应状态摘要', () => {
    const validating = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'unchecked' }),
        authenticated: false,
        signedIn: false,
        sessionValidating: true,
      }),
    )
    expect(validating.statusText).toBe('正在读取…')
    expect(validating.action).toBeNull()

    const unbound = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'unchecked' }),
        authenticated: false,
        signedIn: true,
      }),
    )
    expect(unbound.statusText).toBe('绑定 Steam 后查看好友状态')
    expect(unbound.action).toBeNull()

    const anonymous = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'unchecked' }),
        authenticated: false,
        signedIn: false,
        sessionValidating: false,
      }),
    )
    expect(anonymous.statusText).toBe('登录后查看好友状态')

    const anonymousKnownReason = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'not_friend' }),
        authenticated: false,
        signedIn: false,
      }),
    )
    expect(anonymousKnownReason.statusText).toBe('尚未添加你为好友')
    expect(anonymousKnownReason.action).toBeNull()

    const missingProvider = new FriendshipContent(
      friendshipInput({ provider: null, authenticated: false, signedIn: false }),
    )
    expect(missingProvider.statusText).toBe('')

    const loading = new FriendshipContent(
      friendshipInput({ provider: null, authenticated: true, actionEnabled: false }),
    )
    expect(loading.statusText).toBe('正在读取好友状态…')
    expect(loading.action).toBeNull()

    const failed = new FriendshipContent(
      friendshipInput({ provider: null, authenticated: true, actionEnabled: false, providersError: true }),
    )
    expect(failed.statusText).toBe('读取好友状态失败')
  })
})

describe('ProviderRowContent', () => {
  it('荣誉场景组合点数、圆点短标签、tooltip 与 aria 摘要', () => {
    const provider = awardProvider({
      nickname: '一个特别长的社区服务账号名称',
      available_points: 12345,
      reserved_points: 1200,
    })
    const content = ProviderRowContent.forAwards(provider, 'available', provider.nickname ?? provider.steam_id)
    expect(content.showCoin).toBe(true)
    expect(content.metricText).toBe('12,345')
    expect(content.disabled).toBe(false)
    expect(content.friendAction).toBeNull()
    expect(content.tooltip).toBe('一个特别长的社区服务账号名称：可用点数 12,345（已占用 1,200 点）（可赠送）')
    expect(content.ariaLabel).toBe('一个特别长的社区服务账号名称，可用点数 12,345，该账号有可赠送的荣誉')
    expect(content.dotAnnouncement).toBe('该账号有可赠送的荣誉')
    expect(content.dotShortLabel).toBe('可赠送')
  })

  it('荣誉场景覆盖全部圆点状态与不可用禁用态', () => {
    const pending = ProviderRowContent.forAwards(awardProvider(), 'pending', '服务账号')
    expect(pending.tooltip).toBe('服务账号：可用点数 5,000（读取中）')
    expect(pending.ariaLabel).toBe('服务账号，可用点数 5,000，正在读取可赠送状态')

    const unavailable = ProviderRowContent.forAwards(awardProvider({ reason: 'cookie_expired' }), 'unavailable', '服务账号')
    expect(unavailable.disabled).toBe(true)
    expect(unavailable.showCoin).toBe(false)
    expect(unavailable.tooltip).toBe('服务账号：服务账号 Cookie 已失效（暂无可赠送）')
    expect(unavailable.ariaLabel).toBe('服务账号，服务账号 Cookie 已失效，该账号暂无可赠送的荣誉')

    const allOrdered = ProviderRowContent.forAwards(awardProvider({ reason: 'all_ordered' }), 'all_ordered', '服务账号')
    expect(allOrdered.tooltip).toBe('服务账号：已全部下单（已全部下单）')
    expect(allOrdered.ariaLabel).toBe('服务账号，已全部下单，该账号已为当前目标下单全部奖励')

    const unknown = ProviderRowContent.forAwards(awardProvider(), 'unknown', '服务账号')
    expect(unknown.tooltip).toBe('服务账号：可用点数 5,000')
    expect(unknown.ariaLabel).toBe('服务账号，可用点数 5,000')
  })

  it('游戏场景组合余额、预扣、好友操作、错误与 aria 摘要', () => {
    const metric = new BalanceContent({
      provider: giftProvider({ balance_status: 'ready', available_formatted: '¥66.00', reserved_cents: 200 }),
    })
    const friendship = new FriendshipContent(
      friendshipInput({
        provider: giftProvider({ reason: 'not_friend' }),
        displayName: '服务账号二号',
      }),
    )
    const content = new ProviderRowContent({
      displayName: '服务账号二号',
      metric,
      friendship,
      dotState: 'available',
      disabled: false,
      announcementKind: 'games',
      errorText: '余额同步异常',
    })
    expect(content.showCoin).toBe(false)
    expect(content.metricText).toBe('可用余额 ¥66.00')
    expect(content.friendAction?.label).toBe('添加好友')
    expect(content.tooltip).toBe('服务账号二号：可用余额 ¥66.00（已预扣 ¥2.00） · 尚未添加你为好友（余额同步异常）')
    expect(content.ariaLabel).toBe('服务账号二号，可用余额 ¥66.00，添加好友，该账号可赠送游戏')
  })

  it('游戏场景读取态与无好友操作时仍生成稳定 aria 摘要', () => {
    const content = new ProviderRowContent({
      displayName: '服务账号',
      metric: new BalanceContent({ provider: null, loading: true }),
      friendship: null,
      dotState: 'pending',
      disabled: true,
      announcementKind: 'games',
    })
    expect(content.tooltip).toBe('服务账号：可用余额 读取中…')
    expect(content.ariaLabel).toBe('服务账号，可用余额 读取中…，正在读取赠送资格')
    expect(content.friendAction).toBeNull()
    expect(content.disabled).toBe(true)
  })
})
