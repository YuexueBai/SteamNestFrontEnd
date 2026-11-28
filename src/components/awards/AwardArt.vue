<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'

import { useAwardAssetsStore } from '@/stores/awardAssets'
import { awardImageUrl } from '@/utils/awards'

const props = withDefaults(
  defineProps<{
    reactionid: string
    label: string
    /** 悬停时切换动态图标；已获得的奖励传 false */
    animated?: boolean
    muted?: boolean
    size?: number
  }>(),
  {
    animated: true,
    muted: false,
    size: 52,
  },
)

const assets = useAwardAssetsStore()
const stage = ref<'still' | 'animated' | 'fallback'>('still')
const useVersion = ref(true)

onMounted(() => {
  void assets.ensureLoaded()
})

const url = computed(() =>
  awardImageUrl(
    props.reactionid,
    stage.value === 'animated',
    useVersion.value ? assets.iconVersion : '',
  ),
)

const fallbackChar = computed(() => {
  const label = props.label.trim()
  return label ? label.slice(0, 1) : '·'
})

watch(
  () => props.reactionid,
  () => {
    stage.value = 'still'
    useVersion.value = true
  },
)

function onEnter(): void {
  if (!props.animated || stage.value === 'fallback') return
  stage.value = 'animated'
}

function onLeave(): void {
  if (!props.animated || stage.value === 'fallback') return
  stage.value = 'still'
}

/** 动画图失败 → 静态图 → 去版本号重试 → 首字母占位。 */
function onError(): void {
  if (stage.value === 'animated') {
    stage.value = 'still'
    return
  }
  if (useVersion.value && assets.iconVersion) {
    useVersion.value = false
    return
  }
  stage.value = 'fallback'
}
</script>

<template>
  <span
    class="sn-award-art"
    :class="{ 'is-muted': props.muted }"
    :style="{ '--sn-art-box': `${props.size}px` }"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
  >
    <img
      v-if="assets.loaded && stage !== 'fallback' && props.reactionid"
      :src="url"
      alt=""
      loading="lazy"
      decoding="async"
      @error="onError"
    />
    <span v-else-if="assets.loaded" class="sn-award-art-fallback" aria-hidden="true">{{ fallbackChar }}</span>
  </span>
</template>

<style scoped>
.sn-award-art {
  display: grid;
  flex: none;
  place-items: center;
  width: var(--sn-art-box, 52px);
  height: var(--sn-art-box, 52px);
  border-radius: 10px;
  background: linear-gradient(135deg, var(--sn-step-3, #2a2a2d), #232326);
  overflow: hidden;
}

.sn-award-art.is-muted {
  background: #141416;
}

.sn-award-art img {
  display: block;
  width: calc(var(--sn-art-box, 52px) - 8px);
  height: calc(var(--sn-art-box, 52px) - 8px);
  object-fit: contain;
}

.sn-award-art-fallback {
  color: var(--sn-text-3, #85858b);
  font-size: 14px;
  font-weight: var(--sn-w-medium, 460);
  line-height: 1;
}
</style>
