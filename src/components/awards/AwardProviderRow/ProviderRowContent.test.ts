import { describe, expect, it } from 'vitest'

import type { AwardProviderView, ProviderReason } from '@/types/awards'
import type { GiftEligibilityReason, GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'

import {
  BalanceContent,
  FriendshipContent,
  PointsContent,
  ProviderRowContent,
  type FriendshipContentInput,
} from './ProviderRowContent'

const awardProvider = (overrides: Partial<AwardProviderView> = {}): AwardProviderView => ({
  steam_id: '76561198000000001', nickname: '服务账号', avatar_url: null,
  points: 5000, available_points: 5000, selectable: true, reason: 'ok', reserved_points: 0,
  personalized: true, ordered_reactionids: null, giftable_reactionids: null, gifted_reactionids: null,
  ...overrides,
})
const giftProvider = (overrides: Partial<GiftProvider> = {}): GiftProvider => ({
  steam_id: '76561198000000002', nickname: '服务账号', avatar_url: null,
  eligible: false, reason: 'not_friend', friendship_days: null, required_friend_days: 0, error: null,
  ...overrides,
})
const friendshipInput = (overrides: Partial<FriendshipContentInput> = {}): FriendshipContentInput => ({
  steamId: '76561198000000002', displayName: '服务账号二号', provider: giftProvider(),
  actionEnabled: true, authenticated: true, signedIn: true, sessionValidating: false, providersError: false,
  ...overrides,
})
const friendRequest = (overrides: Partial<ServiceFriendRequest> = {}): ServiceFriendRequest => ({
  target_steam_id: '76561198000000099', service_steam_id: '76561198000000002', status: 'pending',
  attempts: 1, error: null, created_at: '', updated_at: '', expires_at: null, resolved_at: null,
  ...overrides,
})

describe('PointsContent', () => {
  it('shows available points, reserved points, and non-coin status reasons', () => {
    const available = new PointsContent(awardProvider({ available_points: 12345, reserved_points: 1200 }))
    expect(available).toMatchObject({
      showCoin: true, text: '12,345', summary: '可用点数 12,345', reservedNote: '（已占用 1,200 点）',
    })

    const cases: Array<[ProviderReason, string, boolean]> = [
      ['insufficient_points', '1,000 · 点数不足', true],
      ['all_ordered', '已全部下单', false],
      ['cookie_expired', '服务账号 Cookie 已失效', false],
      ['points_unavailable', '无法读取服务账号点数', false],
      ['target_is_provider', '收礼账号不能作为服务账号', false],
    ]
    for (const [reason, text, showCoin] of cases) {
      expect(new PointsContent(awardProvider({ reason, available_points: 1000 }))).toMatchObject({ text, showCoin })
    }
  })

  it('falls back to reason text and suppresses reserved points for non-personalized or hard-blocked accounts', () => {
    expect(new PointsContent(awardProvider({ points: null, available_points: null, reason: 'points_unavailable' })).text)
      .toBe('无法读取服务账号点数')
    expect(new PointsContent(awardProvider({
      points: null, available_points: null, reason: 'unknown' as ProviderReason,
    })).text).toBe('点数不可用')
    expect(new PointsContent(awardProvider({ personalized: false, reserved_points: 300 })).reservedNote).toBe('')
    expect(new PointsContent(awardProvider({ reason: 'cookie_expired', reserved_points: 300 })).reservedNote).toBe('')
    expect(new PointsContent(awardProvider({ reason: 'all_ordered', reserved_points: 300 })).reservedNote)
      .toBe('（已占用 300 点）')
  })
})

describe('BalanceContent', () => {
  it('prefers available balance, uses backend formatting, and never performs frontend arithmetic', () => {
    expect(new BalanceContent({
      provider: giftProvider({ balance_status: 'ready', available_formatted: '¥120.00', balance_formatted: '¥100.00' }),
    })).toMatchObject({ showCoin: false, text: '可用余额 ¥120.00', summary: '可用余额 ¥120.00' })
    expect(new BalanceContent({
      provider: giftProvider({ balance_status: 'ready', balance_formatted: '¥80.00' }),
    }).text).toBe('可用余额 ¥80.00')
  })

  it('uses fixed placeholders for loading, unavailable, empty, and reserved currency states', () => {
    expect(new BalanceContent({ provider: null, loading: true }).text).toBe('可用余额 读取中…')
    expect(new BalanceContent({ provider: null }).text).toBe('可用余额 —')
    expect(new BalanceContent({ provider: giftProvider({ reason: 'unavailable' }) }).text).toBe('可用余额 不可用')
    expect(new BalanceContent({ provider: giftProvider({ balance_status: 'unknown' }) }).text).toBe('可用余额 —')
    expect(new BalanceContent({ provider: giftProvider({ reserved_cents: 250, balance_currency: 'CNY' }) }).reservedNote)
      .toBe('（已预扣 ¥2.50）')
    expect(new BalanceContent({ provider: giftProvider({ reserved_cents: 125, balance_currency: 'USD' }) }).reservedNote)
      .toBe('（已预扣 $1.25）')
    expect(new BalanceContent({ provider: giftProvider({ reserved_cents: 0 }) }).reservedNote).toBe('')
  })
})

describe('FriendshipContent', () => {
  it('projects all eight eligibility reasons into labels, tones, tooltips, and aria summaries', () => {
    const cases: Array<{
      reason: GiftEligibilityReason
      provider: Partial<GiftProvider>
      status: string
      label: string
      tone: 'ok' | 'warn' | 'muted'
    }> = [
      { reason: 'eligible', provider: { eligible: true, friendship_days: 12, required_friend_days: 5 }, status: '好友 12 天 · 可赠送', label: '好友 12 天', tone: 'ok' },
      { reason: 'eligible', provider: { eligible: true, friendship_days: null }, status: '可赠送', label: '已是好友', tone: 'ok' },
      { reason: 'check_disabled', provider: { eligible: true }, status: '已关闭好友时长检查 · 可赠送', label: '已是好友', tone: 'ok' },
      { reason: 'not_friend', provider: {}, status: '尚未添加你为好友', label: '添加好友', tone: 'muted' },
      { reason: 'friendship_too_recent', provider: { friendship_days: 2, required_friend_days: 5 }, status: '好友 2 天 · 需满 5 天', label: '好友 2/5 天', tone: 'warn' },
      { reason: 'friendship_too_recent', provider: { friendship_days: null, required_friend_days: 5 }, status: '好友 0 天 · 需满 5 天', label: '时长不足', tone: 'warn' },
      { reason: 'friend_since_unknown', provider: { eligible: true }, status: '好友时长未知 · 可赠送', label: '时长未知', tone: 'ok' },
      { reason: 'target_is_provider', provider: {}, status: '收礼账号与服务账号相同', label: '不可自赠', tone: 'warn' },
    ]
    for (const item of cases) {
      const content = new FriendshipContent(friendshipInput({
        provider: giftProvider({ reason: item.reason, ...item.provider }),
      }))
      expect(content.statusText).toBe(item.status)
      expect(content.action).toMatchObject({ label: item.label, tone: item.tone })
      expect(content.ariaSummary).toBe(item.label)
    }
  })

  it('fails closed for unchecked and unavailable providers', () => {
    const unchecked = new FriendshipContent(friendshipInput({ provider: giftProvider({ reason: 'unchecked' }) }))
    expect(unchecked).toMatchObject({ action: null, ariaSummary: '', statusText: '正在读取好友状态…' })
    const unavailable = new FriendshipContent(friendshipInput({ provider: giftProvider({ reason: 'unavailable' }) }))
    expect(unavailable).toMatchObject({ action: null, label: '', kind: null, statusText: '暂时不可用' })
  })

  it('switches not-friend actions across sending, pending, expired, ignored, and copied states', () => {
    const pending = new FriendshipContent(friendshipInput({
      friendRequest: friendRequest({ expires_at: '2099-01-01T00:00:00.000Z' }),
      nowMs: Date.parse('2026-01-01T00:00:00.000Z'),
    }))
    expect(pending.action).toMatchObject({ kind: 'sent', label: '已发送', tone: 'muted' })
    expect(pending.actionTooltip).toContain('前有效）')

    expect(new FriendshipContent(friendshipInput({ sending: true })).action)
      .toMatchObject({ kind: 'sending', label: '发送中…', busy: true, disabled: true })
    expect(new FriendshipContent(friendshipInput({
      friendRequest: friendRequest({ expires_at: '2020-01-01T00:00:00.000Z' }),
      nowMs: Date.parse('2026-01-01T00:00:00.000Z'),
    })).action).toMatchObject({ kind: 'add', label: '添加好友' })
    expect(new FriendshipContent(friendshipInput({
      steamId: '76561198000000000', blockedReason: 'ignored', displayName: '被忽略的服务账号',
    }))).toMatchObject({
      action: { kind: 'copy-code', label: '手动添加', tone: 'warn' },
      actionTooltip: '你曾在 Steam 忽略过「被忽略的服务账号」的好友邀请，点击复制好友代码 39734272并在 Steam 客户端手动添加',
    })
    expect(new FriendshipContent(friendshipInput({
      steamId: '76561198000000000', blockedReason: 'blocked', copied: true,
    })).action).toMatchObject({ kind: 'copy-code', label: '已复制', tone: 'ok' })
  })

  it('explains anonymous, unvalidated, unbound, loading, and failed contexts without fake friendship', () => {
    const base = { provider: giftProvider({ reason: 'unchecked' as const }), authenticated: false, signedIn: false }
    expect(new FriendshipContent(friendshipInput({ ...base, sessionValidating: true })).statusText).toBe('正在读取…')
    expect(new FriendshipContent(friendshipInput({ ...base, signedIn: true })).statusText).toBe('绑定 Steam 后查看好友状态')
    expect(new FriendshipContent(friendshipInput(base)).statusText).toBe('登录后查看好友状态')
    expect(new FriendshipContent(friendshipInput({
      ...base, provider: giftProvider({ reason: 'not_friend' }), sessionValidating: false,
    }))).toMatchObject({ statusText: '尚未添加你为好友', action: null })
    expect(new FriendshipContent(friendshipInput({ provider: null, authenticated: true, actionEnabled: false })).statusText)
      .toBe('正在读取好友状态…')
    expect(new FriendshipContent(friendshipInput({
      provider: null, authenticated: true, actionEnabled: false, providersError: true,
    })).statusText).toBe('读取好友状态失败')
  })
})

describe('ProviderRowContent', () => {
  it('combines award points, dot labels, tooltip, disabled state, and aria text', () => {
    const provider = awardProvider({
      nickname: '一个特别长的社区服务账号名称', available_points: 12345, reserved_points: 1200,
    })
    const available = ProviderRowContent.forAwards(provider, 'available', provider.nickname ?? provider.steam_id)
    expect(available).toMatchObject({
      showCoin: true,
      metricText: '12,345',
      disabled: false,
      friendAction: null,
      tooltip: '一个特别长的社区服务账号名称：可用点数 12,345（已占用 1,200 点）（可赠送）',
      ariaLabel: '一个特别长的社区服务账号名称，可用点数 12,345，该账号有可赠送的荣誉',
      dotAnnouncement: '该账号有可赠送的荣誉',
      dotShortLabel: '可赠送',
    })

    const cases = [
      ['pending', awardProvider(), '服务账号：可用点数 5,000（读取中）', '正在读取可赠送状态', false],
      ['unavailable', awardProvider({ reason: 'cookie_expired' }), '服务账号：服务账号 Cookie 已失效（暂无可赠送）', '该账号暂无可赠送的荣誉', true],
      ['all_ordered', awardProvider({ reason: 'all_ordered' }), '服务账号：已全部下单（已全部下单）', '该账号已为当前目标下单全部奖励', false],
      ['unknown', awardProvider(), '服务账号：可用点数 5,000', '', false],
    ] as const
    for (const [dotState, item, tooltip, dotAnnouncement, disabled] of cases) {
      const content = ProviderRowContent.forAwards(item, dotState, '服务账号')
      expect(content.tooltip).toBe(tooltip)
      expect(content.dotAnnouncement).toBe(dotAnnouncement)
      expect(content.disabled).toBe(disabled)
    }
  })

  it('combines game balance, reserved funds, friendship action, errors, and aria text', () => {
    const metric = new BalanceContent({
      provider: giftProvider({ balance_status: 'ready', available_formatted: '¥66.00', reserved_cents: 200 }),
    })
    const friendship = new FriendshipContent(friendshipInput({ displayName: '服务账号二号' }))
    const content = new ProviderRowContent({
      displayName: '服务账号二号',
      metric,
      friendship,
      dotState: 'available',
      announcementKind: 'games',
      errorText: '余额同步异常',
    })
    expect(content).toMatchObject({
      showCoin: false,
      metricText: '可用余额 ¥66.00',
      tooltip: '服务账号二号：可用余额 ¥66.00（已预扣 ¥2.00） · 尚未添加你为好友（余额同步异常）',
      ariaLabel: '服务账号二号，可用余额 ¥66.00，添加好友，该账号可赠送游戏',
    })

    const loading = new ProviderRowContent({
      displayName: '服务账号',
      metric: new BalanceContent({ provider: null, loading: true }),
      dotState: 'pending',
      disabled: true,
      announcementKind: 'games',
    })
    expect(loading).toMatchObject({
      tooltip: '服务账号：可用余额 读取中…',
      ariaLabel: '服务账号，可用余额 读取中…，正在读取赠送资格',
      friendAction: null,
      disabled: true,
    })
  })
})
