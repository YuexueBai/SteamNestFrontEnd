<script setup lang="ts">
import { useOrderItemShellViewLogic, type OrderItemShellProps } from './OrderItemShell'

const props = defineProps<OrderItemShellProps>()
const emit = defineEmits<{ toggle: [] }>()
const { rootClass } = useOrderItemShellViewLogic(props)
</script>

<template>
  <li :class="rootClass">
    <button :class="`${props.baseClass}__summary`" type="button" :aria-expanded="props.expanded" :aria-controls="props.detailId" @click="emit('toggle')">
      <slot name="summary" />
      <span :class="`${props.baseClass}__chevron`" aria-hidden="true">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M2.75 4.5 6 7.75 9.25 4.5" />
        </svg>
      </span>
    </button>
    <div v-if="props.expanded" :id="props.detailId" :class="`${props.baseClass}__details`">
      <dl v-if="props.rows && props.rows.length > 0" :class="`${props.baseClass}__detail-grid`">
        <div v-for="row in props.rows" :key="row.label" :class="`${props.baseClass}__detail-row`">
          <dt>{{ row.label }}</dt>
          <dd :class="{ [`${props.baseClass}__mono`]: row.mono }">
            <template v-if="row.timeText"><time :datetime="row.timeIso || undefined">{{ row.timeText }}</time></template>
            <template v-if="row.timeText && row.extra"> · </template>
            <template v-if="row.extra">{{ row.extra }}</template>
            <span v-if="row.text">{{ row.text }}</span>
            <span v-if="row.sub" :class="`${props.baseClass}__sub-mono`">{{ row.sub }}</span>
          </dd>
        </div>
      </dl>
      <slot />
    </div>
  </li>
</template>
