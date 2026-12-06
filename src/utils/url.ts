/** 外链协议白名单：仅允许 http / https，阻止 javascript: 等伪协议。 */
export function safeExternalUrl(raw: string | null | undefined): string {
  const value = raw?.trim()
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString()
    return ''
  } catch {
    return ''
  }
}

/** 图片地址白名单：仅接受 http(s)，http 自动升级为 https，伪协议与空值返回空串。 */
export function safeImageUrl(raw: string | null | undefined): string {
  const value = raw?.trim()
  if (!value) return ''
  try {
    const url = new URL(value)
    if (url.protocol === 'http:') {
      url.protocol = 'https:'
      return url.toString()
    }
    if (url.protocol === 'https:') return url.toString()
    return ''
  } catch {
    return ''
  }
}
