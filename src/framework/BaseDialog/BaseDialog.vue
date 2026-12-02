<script setup lang="ts">
import { type BaseDialogProps, useBaseDialogLogic } from './BaseDialog'

const props = withDefaults(defineProps<BaseDialogProps>(), {
  busy: false,
  ariaLabel: undefined,
  ariaLabelledby: undefined,
  dialogClass: '',
})

const emit = defineEmits<{
  close: []
  opened: []
}>()

const { handleDismissRequest } = useBaseDialogLogic(props, {
  onClose: () => emit('close'),
  onOpened: () => emit('opened'),
})
</script>

<template>
  <dialog
    ref="dialogElementRef"
    class="modal-dialog"
    :class="props.dialogClass"
    aria-modal="true"
    :aria-label="props.ariaLabel"
    :aria-labelledby="props.ariaLabelledby"
    :aria-busy="props.busy || undefined"
    @cancel.prevent="handleDismissRequest"
    @click.self="handleDismissRequest"
  >
    <slot v-if="props.open" />
  </dialog>
</template>

<style scoped src="./BaseDialog.css"></style>
