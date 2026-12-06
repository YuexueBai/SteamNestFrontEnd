function padTwo(value: number): string {
  return String(value).padStart(2, '0')
}

/** 界面统一用 `MM-DD HH:mm` 本地时间；无效值返回空串。 */
export function formatShortDateTime(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())} ${padTwo(
    date.getHours(),
  )}:${padTwo(date.getMinutes())}`
}
