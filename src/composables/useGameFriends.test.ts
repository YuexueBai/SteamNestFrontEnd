import { afterEach, describe, expect, it, vi } from 'vitest'

import * as steamApi from '@/api/steam'
import { useGameFriends, type UseGameFriendsOptions } from '@/composables/useGameFriends'
import type { GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'

const BOUND_ID = '76561198000000002'
const providerOf = (steamId: string, overrides: Partial<GiftProvider> = {}): GiftProvider => ({
  steam_id: steamId, nickname: steamId, avatar_url: null, eligible: false, reason: 'not_friend',
  friendship_days: null, required_friend_days: 0, error: null, ...overrides,
})
const requestRowOf = (serviceId: string, overrides: Partial<ServiceFriendRequest> = {}): ServiceFriendRequest => ({
  target_steam_id: BOUND_ID, service_steam_id: serviceId, status: 'pending', attempts: 1,
  error: null, created_at: '', updated_at: '', expires_at: null, resolved_at: null, ...overrides,
})
function makeFriends(overrides: Partial<UseGameFriendsOptions> = {}) {
  const providers = new Map<string, GiftProvider>()
  const options: UseGameFriendsOptions = {
    accessToken: () => 'tok',
    isActive: () => true,
    isAuthenticated: () => true,
    isSteamBound: () => true,
    boundSteamId: () => BOUND_ID,
    providerMap: () => providers,
    selectedProviderId: () => null,
    showNotice: vi.fn(),
    onUnauthorized: vi.fn(),
    refreshProvider: vi.fn(async () => {}),
    loadEligibility: vi.fn(async () => {}),
    ...overrides,
  }
  return { friends: useGameFriends(options), providers, options }
}

describe('useGameFriends actionFor projection', () => {
  afterEach(() => vi.restoreAllMocks())

  it('对 8 种 GiftEligibilityReason 穷尽投影且未核验/不可用 fail-closed', () => {
    const { friends } = makeFriends()
    const item = { steam_id: 'S1', nickname: 'Svc1' }
    const actionOf = (reason: GiftProvider['reason'], overrides: Partial<GiftProvider> = {}) =>
      friends.actionFor(item, providerOf('S1', { reason, ...overrides }))

    expect(actionOf('eligible', { eligible: true, friendship_days: 12, required_friend_days: 5 })?.label).toBe('好友 12 天')
    expect(actionOf('eligible', { eligible: true, friendship_days: 12 })?.tone).toBe('ok')
    expect(actionOf('eligible', { eligible: true, friendship_days: null })?.label).toBe('已是好友')
    expect(actionOf('check_disabled', { eligible: true, friendship_days: null })?.label).toBe('已是好友')
    expect(actionOf('check_disabled', { friendship_days: 3 })?.label).toBe('已是好友')
    expect(actionOf('friendship_too_recent', { friendship_days: 2, required_friend_days: 5 })?.label).toBe('好友 2/5 天')
    expect(actionOf('friendship_too_recent', { friendship_days: 2, required_friend_days: 0 })?.label).toBe('好友 2 天')
    expect(actionOf('friendship_too_recent', { friendship_days: null, required_friend_days: 5 })).toMatchObject({
      label: '时长不足', tone: 'warn',
    })
    expect(actionOf('friend_since_unknown', { eligible: true })?.label).toBe('时长未知')
    expect(actionOf('friend_since_unknown', { eligible: false })?.tone).toBe('warn')
    expect(actionOf('not_friend', { eligible: false })).toMatchObject({ kind: 'add', label: '添加好友' })
    expect(actionOf('target_is_provider', { eligible: false })).toMatchObject({ label: '不可自赠', tone: 'warn' })
    expect(actionOf('unchecked', { eligible: false })).toBeNull()
    expect(actionOf('unavailable', { eligible: false })).toBeNull()
  })

  it('同步 providers 中的好友请求时保留当前绑定账号的多服务账号记录', () => {
    const { friends } = makeFriends()
    friends.syncRequestsFromProviders([
      providerOf('S1', { friend_request: requestRowOf('S1') }),
      providerOf('S2', { friend_request: requestRowOf('S2') }),
      providerOf('S3', { friend_request: requestRowOf('S3', { target_steam_id: '76561198000000003' }) }),
      providerOf('S4', { friend_request: null }),
    ])
    expect(Object.keys(friends.friendRequestsByService.value).sort()).toEqual(['S1', 'S2'])
    expect(friends.actionFor({ steam_id: 'S1', nickname: 'S1' }, providerOf('S1'))?.label).toBe('已发送')
    expect(friends.actionFor({ steam_id: 'S2', nickname: 'S2' }, providerOf('S2'))?.label).toBe('已发送')
    expect(friends.actionFor({ steam_id: 'S3', nickname: 'S3' }, providerOf('S3'))?.label).toBe('添加好友')
  })

  it('多服务账号依次加好友各自保留已发送状态不互相覆盖', async () => {
    const { friends } = makeFriends()
    const spy = vi.spyOn(steamApi, 'requestServiceAccountFriend').mockImplementation(async (_token, steamId) =>
      requestRowOf(steamId ?? ''),
    )
    await friends.handleAdd('S1')
    await friends.handleAdd('S2')
    expect(spy).toHaveBeenNthCalledWith(1, 'tok', 'S1')
    expect(spy).toHaveBeenNthCalledWith(2, 'tok', 'S2')
    expect(Object.keys(friends.friendRequestsByService.value).sort()).toEqual(['S1', 'S2'])
    expect(friends.actionFor({ steam_id: 'S1', nickname: 'S1' }, providerOf('S1'))?.label).toBe('已发送')
    expect(friends.actionFor({ steam_id: 'S2', nickname: 'S2' }, providerOf('S2'))?.label).toBe('已发送')
  })
})
