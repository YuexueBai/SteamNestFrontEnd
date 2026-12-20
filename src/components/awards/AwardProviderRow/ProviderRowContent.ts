import type { AwardProviderView, ProviderDotState, ProviderReason } from '@/types/awards'
import type { GiftEligibilityReason, GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'
import { AWARD_PROVIDER_REASON_LABELS, formatCents, formatPoints, providerHardBlocked } from '@/utils/awards'
import { formatShortDateTime } from '@/utils/datetime'
import { steamId64ToFriendCode } from '@/utils/steam'

export type FriendRequestBlockReason = 'ignored' | 'blocked'
export type ProviderFriendActionKind = 'add' | 'sending' | 'sent' | 'days' | 'copy-code'
export type ProviderFriendActionTone = 'ok' | 'warn' | 'muted'
export interface ProviderFriendAction {
  kind: ProviderFriendActionKind
  label: string
  tone?: ProviderFriendActionTone
  tooltip?: string
  busy: boolean
  disabled: boolean
}
export interface ProviderMetricContent {
  readonly showCoin: boolean
  readonly text: string
  /** 用于 tooltip / aria-label 的口语化摘要。 */
  readonly summary: string
  /** 附在摘要后的补充说明，如已占用点数或已预扣金额。 */
  readonly reservedNote: string
}
const BLOCKED_POINTS_REASONS = new Set<ProviderReason>(['target_is_provider', 'cookie_expired', 'points_unavailable'])
const DOT_ANNOUNCEMENTS: Record<string, Record<string, string>> = {
  awards: {
    pending: '正在读取可赠送状态',
    available: '该账号有可赠送的荣誉',
    unavailable: '该账号暂无可赠送的荣誉',
    all_ordered: '该账号已为当前目标下单全部奖励',
  },
  games: {
    pending: '正在读取赠送资格',
    available: '该账号可赠送游戏',
    unavailable: '该账号暂不可赠送游戏',
  },
}
const DOT_SHORT_LABELS: Record<string, string> = {
  pending: '读取中',
  available: '可赠送',
  unavailable: '暂无可赠送',
  all_ordered: '已全部下单',
}

/** 社区荣誉场景的点数状态；是否显示点数图标与口语化文案都在此决定。 */
export class PointsContent implements ProviderMetricContent {
  readonly showCoin: boolean
  readonly text: string
  readonly summary: string
  readonly reservedNote: string
  constructor(provider: AwardProviderView) {
    let showCoin = false
    let text: string
    if (provider.points === null || provider.available_points === null) {
      text = AWARD_PROVIDER_REASON_LABELS[provider.reason] || '点数不可用'
    } else if (BLOCKED_POINTS_REASONS.has(provider.reason)) {
      text = AWARD_PROVIDER_REASON_LABELS[provider.reason] || provider.reason
    } else if (provider.reason === 'all_ordered') {
      text = AWARD_PROVIDER_REASON_LABELS.all_ordered
    } else {
      const amountText = formatPoints(provider.available_points)
      showCoin = true
      text = provider.reason === 'insufficient_points' ? `${amountText} · 点数不足` : amountText
    }
    this.showCoin = showCoin
    this.text = text
    this.summary = showCoin ? `可用点数 ${text}` : text
    this.reservedNote =
      provider.personalized && provider.reserved_points !== null && provider.reserved_points > 0 && !providerHardBlocked(provider)
        ? `（已占用 ${formatPoints(provider.reserved_points)} 点）`
        : ''
  }
}

export interface BalanceContentInput {
  provider?: Pick<GiftProvider, 'reason' | 'balance_status' | 'balance_formatted' | 'available_formatted' | 'reserved_cents' | 'balance_currency'> | null
  /** 服务账号列表尚未返回时的读取态。 */
  loading?: boolean
}
/** 游戏赠送场景的余额状态；只展示后端提供格式化结果，不在前端做余额算术。 */
export class BalanceContent implements ProviderMetricContent {
  readonly showCoin = false
  readonly text: string
  readonly summary: string
  readonly reservedNote: string
  constructor(input: BalanceContentInput) {
    const provider = input.provider ?? null
    const balance = provider?.available_formatted ?? provider?.balance_formatted
    let text: string
    if (provider) {
      if (provider.balance_status === 'ready' && balance) text = `可用余额 ${balance}`
      else if (provider.reason === 'unavailable') text = '可用余额 不可用'
      else text = '可用余额 —'
    } else {
      text = input.loading ? '可用余额 读取中…' : '可用余额 —'
    }
    this.text = text
    this.summary = text
    this.reservedNote =
      provider?.reserved_cents && provider.reserved_cents > 0
        ? `（已预扣 ${formatCents(provider.reserved_cents, provider.balance_currency ?? 'CNY')}）`
        : ''
  }
}

const FRIEND_STATUS_LABELS: Record<GiftEligibilityReason, (provider: GiftProvider) => string> = {
  eligible: (provider) => (provider.friendship_days !== null ? `好友 ${provider.friendship_days} 天 · 可赠送` : '可赠送'),
  check_disabled: (provider) => (provider.eligible ? '已关闭好友时长检查 · 可赠送' : '已关闭好友时长检查'),
  not_friend: () => '尚未添加你为好友',
  friendship_too_recent: (provider) => `好友 ${provider.friendship_days ?? 0} 天 · 需满 ${provider.required_friend_days} 天`,
  friend_since_unknown: (provider) => (provider.eligible ? '好友时长未知 · 可赠送' : '好友时长未知'),
  target_is_provider: () => '收礼账号与服务账号相同',
  unchecked: () => '正在核验好友状态',
  unavailable: () => '暂时不可用',
}
function friendStatusLabel(provider: GiftProvider): string {
  const labeler = FRIEND_STATUS_LABELS[provider.reason] as ((item: GiftProvider) => string) | undefined
  return labeler ? labeler(provider) : '好友状态未知'
}
function makeAction(
  kind: ProviderFriendActionKind,
  label: string,
  tone: ProviderFriendActionTone,
  tooltip: string,
): ProviderFriendAction {
  const pending = kind === 'sending'
  return { kind, label, tone, tooltip, busy: pending, disabled: pending }
}
export interface FriendshipContentInput {
  steamId: string
  displayName: string
  provider: GiftProvider | null
  /** 已登录绑定且资格上下文就绪时才允许产出可操作按钮。 */
  actionEnabled: boolean
  /** 已登录且已绑定 Steam。 */
  authenticated: boolean
  /** 已通过会话校验。 */
  signedIn: boolean
  sessionValidating: boolean
  providersError: boolean
  friendRequest?: ServiceFriendRequest | null
  sending?: boolean
  blockedReason?: FriendRequestBlockReason | null
  copied?: boolean
  nowMs?: number
}
/** 把 GiftEligibilityReason 与好友申请状态投影为好友文案、操作与可访问摘要；unchecked / unavailable 始终 fail-closed。 */
export class FriendshipContent {
  readonly statusText: string
  readonly action: ProviderFriendAction | null
  readonly ariaSummary: string
  constructor(input: FriendshipContentInput) {
    const provider = input.provider
    if (!input.authenticated) {
      if (provider?.reason === 'unchecked') {
        this.statusText = input.sessionValidating
          ? '正在读取…'
          : input.signedIn
            ? '绑定 Steam 后查看好友状态'
            : '登录后查看好友状态'
      } else {
        this.statusText = provider ? friendStatusLabel(provider) : ''
      }
    } else if (!input.actionEnabled || !provider || provider.reason === 'unchecked') {
      this.statusText = input.providersError ? '读取好友状态失败' : '正在读取好友状态…'
    } else {
      this.statusText = friendStatusLabel(provider)
    }
    this.action = input.actionEnabled && input.authenticated && provider ? this.buildAction(input, provider) : null
    this.ariaSummary = this.action?.label ?? ''
  }
  private buildAction(input: FriendshipContentInput, provider: GiftProvider): ProviderFriendAction | null {
    switch (provider.reason) {
      case 'eligible': {
        if (provider.friendship_days !== null) {
          const days = provider.friendship_days
          const required = provider.required_friend_days
          return makeAction(
            'days',
            `好友 ${days} 天`,
            'ok',
            required > 0 ? `已成为好友 ${days} 天（已满 ${required} 天，可赠送）` : `已成为好友 ${days} 天`,
          )
        }
        return makeAction('days', '已是好友', 'ok', '已是好友，满足赠送条件')
      }
      case 'check_disabled':
        return makeAction('days', '已是好友', 'ok', '已是好友，已关闭好友时长检查')
      case 'friendship_too_recent': {
        const days = provider.friendship_days
        const required = provider.required_friend_days
        if (days !== null) {
          return required > 0
            ? makeAction('days', `好友 ${days}/${required} 天`, 'warn', `已成为好友 ${days} 天，需满 ${required} 天才可赠送`)
            : makeAction('days', `好友 ${days} 天`, 'warn', `已成为好友 ${days} 天`)
        }
        return makeAction('days', '时长不足', 'warn', '好友时长不足，暂时无法赠送')
      }
      case 'friend_since_unknown':
        return makeAction(
          'days',
          '时长未知',
          provider.eligible ? 'ok' : 'warn',
          '已是好友，暂无法确认成为好友时间',
        )
      case 'not_friend': {
        const request = input.friendRequest ?? null
        const now = input.nowMs ?? Date.now()
        const isPending =
          request?.status === 'pending' &&
          request.service_steam_id === input.steamId &&
          (!request.expires_at || Date.parse(request.expires_at) > now)
        if (input.sending) return makeAction('sending', '发送中…', 'muted', '正在发送好友申请…')
        if (isPending) {
          const expiresText = formatShortDateTime(request?.expires_at)
          return makeAction(
            'sent',
            '已发送',
            'muted',
            expiresText ? `好友申请已发送，请在 Steam 中通过（${expiresText} 前有效）` : '好友申请已发送，请在 Steam 中通过',
          )
        }
        if (input.blockedReason) {
          const friendCode = steamId64ToFriendCode(input.steamId)
          const codeHint = friendCode ? `好友代码 ${friendCode}` : '好友代码'
          return makeAction(
            'copy-code',
            input.copied ? '已复制' : input.blockedReason === 'ignored' ? '手动添加' : '已被屏蔽',
            input.copied ? 'ok' : 'warn',
            input.blockedReason === 'ignored'
              ? `你曾在 Steam 忽略过「${input.displayName}」的好友邀请，点击复制${codeHint}并在 Steam 客户端手动添加`
              : `与「${input.displayName}」存在屏蔽关系，点击复制${codeHint}并在 Steam 客户端搜索解除屏蔽`,
          )
        }
        return makeAction('add', '添加好友', 'muted', `由「${input.displayName}」向你发送 Steam 好友申请`)
      }
      case 'target_is_provider':
        return makeAction('days', '不可自赠', 'warn', '收礼账号不能同时作为服务账号')
      case 'unchecked':
      case 'unavailable':
        return null
      default: {
        const exhaustive: never = provider.reason
        void exhaustive
        return null
      }
    }
  }
  get label(): string { return this.action?.label ?? '' }
  get tone(): ProviderFriendActionTone | undefined { return this.action?.tone }
  get kind(): ProviderFriendActionKind | null { return this.action?.kind ?? null }
  get busy(): boolean { return this.action?.busy ?? false }
  get disabled(): boolean { return this.action?.disabled ?? false }
  get actionTooltip(): string { return this.action?.tooltip ?? '' }
}
export interface ProviderRowContentInput {
  displayName: string
  metric: PointsContent | BalanceContent
  friendship?: FriendshipContent | null
  dotState?: ProviderDotState
  disabled?: boolean
  announcementKind?: 'awards' | 'games'
  errorText?: string | null
}
/** 服务账号行的唯一展示事实源：聚合点数 / 余额、好友操作、圆点与最终 tooltip / aria。 */
export class ProviderRowContent {
  readonly displayName: string
  readonly metric: PointsContent | BalanceContent
  readonly friendship: FriendshipContent | null
  readonly dotState: ProviderDotState
  readonly disabled: boolean
  readonly announcementKind: 'awards' | 'games'
  readonly errorText: string
  constructor(input: ProviderRowContentInput) {
    this.displayName = input.displayName
    this.metric = input.metric
    this.friendship = input.friendship ?? null
    this.dotState = input.dotState ?? 'unknown'
    this.disabled = input.disabled ?? false
    this.announcementKind = input.announcementKind ?? 'awards'
    this.errorText = input.errorText ?? ''
  }
  static forAwards(provider: AwardProviderView, dotState: ProviderDotState, displayName: string): ProviderRowContent {
    return new ProviderRowContent({
      displayName,
      metric: new PointsContent(provider),
      dotState,
      disabled: providerHardBlocked(provider),
      announcementKind: 'awards',
    })
  }
  get showCoin(): boolean { return this.metric.showCoin }
  get metricText(): string { return this.metric.text }
  get dotShortLabel(): string { return DOT_SHORT_LABELS[this.dotState] ?? '' }
  get dotAnnouncement(): string { return DOT_ANNOUNCEMENTS[this.announcementKind]?.[this.dotState] ?? '' }
  get friendAction(): ProviderFriendAction | null { return this.friendship?.action ?? null }
  get tooltip(): string {
    const base = `${this.displayName}：${this.metric.summary}${this.metric.reservedNote}`
    const status = this.friendship?.statusText ?? ''
    const withStatus = status ? `${base} · ${status}` : base
    // 荣誉行没有好友状态字段，沿用圆点短标签补充 tooltip；游戏行已由好友状态表达。
    const withDot =
      this.announcementKind === 'awards' && this.dotShortLabel ? `${withStatus}（${this.dotShortLabel}）` : withStatus
    return this.errorText ? `${withDot}（${this.errorText}）` : withDot
  }
  get ariaLabel(): string {
    const base = `${this.displayName}，${this.metric.summary}`
    const friendSummary = this.friendship?.ariaSummary
    const withFriend = friendSummary ? `${base}，${friendSummary}` : base
    return this.dotAnnouncement ? `${withFriend}，${this.dotAnnouncement}` : withFriend
  }
}
