import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { useSteamBindingStore } from '@/stores/steamBinding'
import type { AwardTarget } from '@/types/awards'

import { useBoundSteamProfile } from './useBoundSteamProfile'

describe('useBoundSteamProfile', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('优先使用 offer.target，其次绑定账号字段，最后回退头像清单', () => {
    const binding = useSteamBindingStore()
    const assets = useAwardAssetsStore()
    binding.setBound({
      steam_id: '76561198000000001', bound_at: '2026-01-01T00:00:00Z',
      personaname: '绑定昵称', avatar_url: 'https://avatars.example/bound.png',
    })
    assets.users = { '76561198000000001': { name: '清单昵称', path: 'users/76561198000000001-local.png' } }
    const offerTarget = ref<AwardTarget | null>(null)
    const profile = useBoundSteamProfile(offerTarget)

    expect(profile.value).toEqual({
      steam_id: '76561198000000001', personaname: '绑定昵称',
      avatar_url: 'https://avatars.example/bound.png', profile_public: true,
    })

    offerTarget.value = {
      steam_id: '76561198000000001', personaname: null, avatar_url: null, profile_public: false,
    }
    expect(profile.value).toEqual({
      steam_id: '76561198000000001', personaname: '绑定昵称',
      avatar_url: 'https://avatars.example/bound.png', profile_public: false,
    })

    offerTarget.value = {
      steam_id: '76561198000000001', personaname: 'Offer 昵称',
      avatar_url: 'https://avatars.example/offer.png', profile_public: true,
    }
    expect(profile.value).toEqual({
      steam_id: '76561198000000001', personaname: 'Offer 昵称',
      avatar_url: 'https://avatars.example/offer.png', profile_public: true,
    })
  })

  it('绑定账号缺少昵称或头像时回退清单，昵称最后回退 SteamID', () => {
    const binding = useSteamBindingStore()
    const assets = useAwardAssetsStore()
    binding.setBound({
      steam_id: '76561198000000002', bound_at: '2026-01-01T00:00:00Z',
      personaname: null, avatar_url: null,
    })
    assets.users = { '76561198000000002': { name: '清单昵称', path: 'users/76561198000000002-local.png' } }
    const profile = useBoundSteamProfile()

    expect(profile.value).toEqual({
      steam_id: '76561198000000002', personaname: '清单昵称',
      avatar_url: '/avatars/users/76561198000000002-local.png', profile_public: true,
    })

    assets.users = {}
    expect(profile.value).toEqual({
      steam_id: '76561198000000002', personaname: '76561198000000002', avatar_url: null, profile_public: true,
    })
  })

  it('未绑定且没有 offer.target 时返回 null', () => {
    expect(useBoundSteamProfile().value).toBeNull()
  })
})
