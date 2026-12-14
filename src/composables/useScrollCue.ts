import { onBeforeUnmount, ref, watch, type CSSProperties, type Ref } from 'vue'

export interface ScrollCue {
  overflowing: Ref<boolean>
  canScrollUp: Ref<boolean>
  canScrollDown: Ref<boolean>
  thumbStyle: Ref<CSSProperties>
  update: () => void
}
/**
 * 给隐藏了原生滚动条的容器提供滚动提示；响应式监听 target，解决骨架屏 → 列表切换后漏绑监听器的问题。
 */
export function useScrollCue(target: Readonly<Ref<HTMLElement | null>>): ScrollCue {
  const overflowing = ref(false)
  const canScrollUp = ref(false)
  const canScrollDown = ref(false)
  const thumbStyle = ref<CSSProperties>({ height: '0px', transform: 'translateY(0px)', opacity: '0' })
  let observer: ResizeObserver | null = null
  let observedChild: Element | null = null
  let listening: HTMLElement | null = null
  let scrollFrameId: number | null = null
  let lastThumbHeight = 0
  let lastThumbTop = 0
  let lastThumbOpacity = '0'
  function setThumbStyle(height: number, top: number, opacity: string): void {
    if (height === lastThumbHeight && top === lastThumbTop && opacity === lastThumbOpacity) return
    lastThumbHeight = height
    lastThumbTop = top
    lastThumbOpacity = opacity
    thumbStyle.value = { height: `${height}px`, transform: `translateY(${top}px)`, opacity }
  }
  function cancelScrollFrame(): void {
    if (scrollFrameId !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(scrollFrameId)
    scrollFrameId = null
  }
  // 滚动事件按动画帧节流合并，避免高频滚动重复触发布局读取。
  function handleScroll(): void {
    if (typeof requestAnimationFrame === 'undefined') return void update()
    if (scrollFrameId !== null) return
    scrollFrameId = requestAnimationFrame(() => {
      scrollFrameId = null
      update()
    })
  }
  function update(): void {
    const el = target.value
    if (!el) {
      overflowing.value = false
      canScrollUp.value = false
      canScrollDown.value = false
      return void setThumbStyle(0, 0, '0')
    }
    const { scrollTop, scrollHeight, clientHeight } = el
    const max = scrollHeight - clientHeight
    const hasOverflow = max > 1
    overflowing.value = hasOverflow
    canScrollUp.value = hasOverflow && scrollTop > 1
    canScrollDown.value = hasOverflow && scrollTop < max - 1
    if (!hasOverflow || clientHeight <= 0) return void setThumbStyle(0, 0, '0')
    const height = Math.round(Math.max(24, Math.min(clientHeight, (clientHeight / scrollHeight) * clientHeight)))
    const top = Math.round((scrollTop / max) * (clientHeight - height))
    setThumbStyle(height, top, '1')
  }
  function observeContent(): void {
    const el = target.value
    if (!observer || !el) return
    observer.observe(el)
    const child = el.firstElementChild
    if (child === observedChild) return
    if (observedChild) observer.unobserve(observedChild)
    if (child) observer.observe(child)
    observedChild = child
  }
  function detach(): void {
    cancelScrollFrame()
    listening?.removeEventListener('scroll', handleScroll)
    listening = null
    observer?.disconnect()
    observer = null
    observedChild = null
  }
  function attach(el: HTMLElement | null): void {
    detach()
    if (!el) return void update()
    listening = el
    el.addEventListener('scroll', handleScroll, { passive: true })
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        observeContent()
        update()
      })
      observer.observe(el)
      observeContent()
    }
    update()
  }
  watch(target, attach, { immediate: true, flush: 'post' })
  onBeforeUnmount(detach)
  return { overflowing, canScrollUp, canScrollDown, thumbStyle, update }
}