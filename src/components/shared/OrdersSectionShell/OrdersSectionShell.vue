<script setup lang="ts">
import { useOrdersSectionShellLogic, type OrdersSectionShellProps } from './OrdersSectionShell'

const props = withDefaults(defineProps<OrdersSectionShellProps>(), {
  titleId: undefined, ariaLabel: undefined, statusText: undefined, statusSuffix: 'status',
  loading: false, showRefresh: true, locked: false, lockedText: '', columns: () => [],
})
const emit = defineEmits<{ refresh: []; unlock: [] }>()
const { isScrollOverflowing, canScrollUp, canScrollDown, scrollThumbStyle } = useOrdersSectionShellLogic()
</script>

<template>
  <section :class="props.baseClass" :aria-labelledby="props.titleId || undefined" :aria-label="props.ariaLabel || undefined">
    <header :class="`${props.baseClass}__header`">
      <h2 :id="props.titleId || undefined" :class="`${props.baseClass}__title`">{{ props.title }}</h2>
      <span v-if="!props.locked && props.statusText !== undefined" :class="`${props.baseClass}__${props.statusSuffix}`">{{ props.statusText }}</span>
      <button v-if="props.showRefresh && !props.locked" :class="`${props.baseClass}__refresh`" type="button" :disabled="props.loading" :aria-busy="props.loading" @click="emit('refresh')">{{ props.loading ? '刷新中…' : '刷新'
        }}</button>
    </header>
    <button v-if="props.locked" :class="`${props.baseClass}__unlock`" type="button" @click="emit('unlock')">{{ props.lockedText }}</button>
    <template v-else>
      <slot name="alert" />
      <template v-if="props.hasItems">
        <div v-if="props.columns.length > 0" :class="`${props.baseClass}__columns`" aria-hidden="true">
          <span v-for="(column, index) in props.columns" :key="index" :class="{ [`${props.baseClass}__col-right`]: index >= 2 && index < props.columns.length - 1 }">{{ column }}</span>
        </div>
        <div :class="[`sn-scroll-frame ${props.baseClass}__scroll-frame`, { 'can-up': canScrollUp, 'can-down': canScrollDown }]">
          <div ref="scrollBody" :class="`sn-scroll-body ${props.baseClass}__scroll-body`">
            <ul :class="`${props.baseClass}__list`"><slot /></ul>
          </div>
          <span class="sn-scroll-fade sn-scroll-fade--top" aria-hidden="true" />
          <span class="sn-scroll-fade sn-scroll-fade--bottom" aria-hidden="true" />
          <span v-if="isScrollOverflowing" class="sn-scroll-rail" aria-hidden="true"><span class="sn-scroll-thumb" :style="scrollThumbStyle" /></span>
        </div>
</template>
      <slot v-else name="empty" />
    </template>
  </section>
</template>
