import { computed, getCurrentScope, onScopeDispose, ref, type Ref } from 'vue'

import { ApiError } from '@/api/http'

export type ResourceStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface AsyncResourceOptions<T> {
  initialValue: T
  fetcher: (signal: AbortSignal) => Promise<T>
  fallbackError?: string
  onUnauthorized?: () => void
  onError?: (error: unknown) => void
}

export interface AsyncResource<T> {
  data: Ref<T>
  status: Ref<ResourceStatus>
  loading: Ref<boolean>
  loaded: Ref<boolean>
  error: Ref<string>
  load: (options?: { force?: boolean; silent?: boolean }) => Promise<T | null>
  setData: (value: T) => void
  reset: () => void
}

function cloneInitial<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value)
    } catch {
      // 回落到浅拷贝，兼容非结构化可克隆对象。
    }
  }
  if (Array.isArray(value)) return [...value] as unknown as T
  return { ...(value as Record<string, unknown>) } as T
}

/**
 * 声明式异步资源原语：
 * 统一托管并发请求合并（in-flight dedupe）、世代号防竞态、AbortController 取消与组件卸载保护。
 */
export function useAsyncResource<T>(options: AsyncResourceOptions<T>): AsyncResource<T> {
  const data = ref(cloneInitial(options.initialValue)) as Ref<T>
  const status = ref<ResourceStatus>('idle')
  const loaded = ref(false)
  const error = ref('')
  const loading = computed(() => status.value === 'loading')

  let disposed = false
  let generation = 0
  let inflight: Promise<T | null> | null = null
  let controller: AbortController | null = null

  function abortInflight(): void {
    controller?.abort()
    controller = null
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      disposed = true
      generation += 1
      abortInflight()
    })
  }

  function setData(value: T): void {
    data.value = value
    loaded.value = true
    status.value = 'ready'
    error.value = ''
  }

  function reset(): void {
    generation += 1
    abortInflight()
    inflight = null
    data.value = cloneInitial(options.initialValue)
    status.value = 'idle'
    loaded.value = false
    error.value = ''
  }

  function load(params: { force?: boolean; silent?: boolean } = {}): Promise<T | null> {
    const force = params.force ?? false
    const silent = params.silent ?? false

    if (inflight && !force) return inflight

    if (force) abortInflight()
    const myGen = ++generation
    const nextController = new AbortController()
    controller = nextController

    if (!silent) {
      status.value = 'loading'
      error.value = ''
    }

    const task = (async (): Promise<T | null> => {
      try {
        const result = await options.fetcher(nextController.signal)
        if (disposed || myGen !== generation) return null
        data.value = result
        loaded.value = true
        status.value = 'ready'
        error.value = ''
        return result
      } catch (caught) {
        if (disposed || myGen !== generation) return null
        if (caught instanceof DOMException && caught.name === 'AbortError') return null
        if (caught instanceof ApiError && caught.status === 401) {
          reset()
          options.onUnauthorized?.()
          return null
        }
        options.onError?.(caught)
        if (!silent) {
          error.value =
            caught instanceof ApiError
              ? caught.message
              : options.fallbackError ?? '请求失败，请稍后重试。'
          status.value = 'error'
        }
        return null
      }
    })()

    inflight = task
    void task.finally(() => {
      if (inflight === task) inflight = null
      if (controller === nextController) controller = null
    })
    return task
  }

  return { data, status, loading, loaded, error, load, setData, reset }
}
