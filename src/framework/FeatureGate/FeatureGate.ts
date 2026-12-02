import { computed, onMounted } from 'vue'

import { useFeaturesStore, type FeatureKey } from '@/stores/features'

export interface FeatureGateProps {
  feature: FeatureKey
  title?: string
  disabledText?: string
}

/**
 * 统一功能开关守卫逻辑：
 * 自动处理开关读取中、未开放与读取失败重试，避免业务页面重复判断。
 */
export function useFeatureGateLogic(props: Readonly<FeatureGateProps>) {
  const featuresStore = useFeaturesStore()

  onMounted(() => {
    if (featuresStore.status === 'idle') {
      void featuresStore.load()
    }
  })

  const isCheckingFeature = computed(
    () => featuresStore.status === 'idle' || featuresStore.status === 'loading',
  )
  const hasLoadError = computed(() => featuresStore.status === 'error')
  const isFeatureEnabled = computed(
    () => featuresStore.status === 'ready' && featuresStore.enabled(props.feature),
  )
  const loadErrorMessage = computed(
    () => featuresStore.error || '读取功能开关失败，请稍后重试。',
  )

  function retryFeatureCheck(): void {
    void featuresStore.load(true)
  }

  return {
    isCheckingFeature,
    hasLoadError,
    isFeatureEnabled,
    loadErrorMessage,
    retryFeatureCheck,
  }
}
