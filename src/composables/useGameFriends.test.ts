import { afterEach, describe, expect, it, vi } from 'vitest'

import * as steamApi from '@/api/steam'
import { useGameFriends, type UseGameFriendsOptions } from '@/composables/useGameFriends'
import type { GiftEligibilityReason, GiftProvider } from '@/types/gifts'
import type { ServiceFriendRequest } from '@/types/steam'

const BOUND_ID = '76561198000000002'
const providerOf = (steamId: string, overrides: Partial<GiftProvider> = {}): GiftProvider => ({
  steam_id: steamId, nickname: steamId, avatar_url: null, eligible: false, reason: 'not_friend',
  friendship_days: null, required_friend_days: 0, error: null, ...overrides,
})
const requestOf = (serviceId: string, overrides: Partial<ServiceFriendRequest> = {}): ServiceFriendRequest => ({
  target_steam_id: BOUND_ID, service_steam_id: serviceId, status: 'pending', attempts: 1,
  error: null, created_at: '', updated_at: '', expires_at: null, resolved_at: null, ...overrides,
})
function makeFriends(overrides: Partial<UseGameFriendsOptions> = {}) {
  const providers = new Map<string, GiftProvider>()
  const options: UseGameFriendsOptions = {
    accessToken: () => 'tok', isActive: () => true, isAuthenticated: () => true, isSteamBound: () => true,
    boundSteamId: () => BOUND_ID, providerMap: () => providers, selectedProviderId: () => null,
    showNotice: vi.fn(), onUnauthorized: vi.fn(), refreshProvider: vi.fn(async () => {}),
    loadEligibility: vi.fn(async () => {}), ...overrides,
  }
  return { friends: useGameFriends(options), options }
}

describe('useGameFriends', () => {
  afterEach(() => vi.restoreAllMocks())

  it('projects every eligibility reason and fails closed for unchecked or unavailable', () => {
    const { friends } = makeFriends()
    const item = { steam_id: 'S1', nickname: 'Svc1' }
    const action = (reason: GiftEligibilityReason, overrides: Partial<GiftProvider> = {}) =>
      friends.actionFor(item, providerOf('S1', { reason, ...overrides }))

    expect(action('eligible', { eligible: true, friendship_days: 12, required_friend_days: 5 }))
      .toMatchObject({ label: '好友 12 天', tone: 'ok' })
    expect(action('check_disabled', { eligible: true })?.label).toBe('已是好友')
    expect(action('friendship_too_recent', { friendship_days: 2, required_friend_days: 5 })).toMatchObject({
      label: '好友 2/5 天', tone: 'warn',
    })
    expect(action('friendship_too_recent', { friendship_days: null, required_friend_days: 5 })).toMatchObject({
      label: '时长不足', tone: 'warn',
    })
    expect(action('friend_since_unknown', { eligible: true })?.label).toBe('时长未知')
    expect(action('not_friend')).toMatchObject({ kind: 'add', label: '添加好友' })
    expect(action('target_is_provider')).toMatchObject({ label: '不可自赠', tone: 'warn' })
    expect(action('unchecked')).toBeNull()
    expect(action('unavailable')).toBeNull()
  })

  it('keeps pending requests only for the currently bound account and each service id', () => {
    const { friends } = makeFriends()
    friends.syncRequestsFromProviders([
      providerOf('S1', { friend_request: requestOf('S1') }),
      providerOf('S2', { friend_request: requestOf('S2') }),
      providerOf('S3', { friend_request: requestOf('S3', { target_steam_id: '76561198000000003' }) }),
      providerOf('S4', { friend_request: null }),
    ])
    expect(Object.keys(friends.friendRequestsByService.value).sort()).toEqual(['S1', 'S2'])
    expect(friends.actionFor({ steam_id: 'S1', nickname: 'S1' }, providerOf('S1'))?.label).toBe('已发送')
    expect(friends.actionFor({ steam_id: 'S2', nickname: 'S2' }, providerOf('S2'))?.label).toBe('已发送')
    expect(friends.actionFor({ steam_id: 'S3', nickname: 'S3' }, providerOf('S3'))?.label).toBe('添加好友')
  })

  it('tracks friend requests independently for several service accounts', async () => {
    const { friends } = makeFriends()
    const spy = vi.spyOn(steamApi, 'requestServiceAccountFriend')
      .mockImplementation(async (_token, steamId) => requestOf(steamId ?? ''))
    await friends.handleAdd('S1')
    await friends.handleAdd('S2')

    expect(spy).toHaveBeenNthCalledWith(1, 'tok', 'S1')
    expect(spy).toHaveBeenNthCalledWith(2, 'tok', 'S2')
    expect(Object.keys(friends.friendRequestsByService.value).sort()).toEqual(['S1', 'S2'])
    expect(friends.actionFor({ steam_id: 'S1', nickname: 'S1' }, providerOf('S1'))?.label).toBe('已发送')
    expect(friends.actionFor({ steam_id: 'S2', nickname: 'S2' }, providerOf('S2'))?.label).toBe('已发送')
  })
})
