/**
 * 后端结构化错误码与历史落库错误文案的唯一中文映射表。
 *
 * 优先级：
 * 1. `AppError(code, params)` 结构化错误码（单一事实来源，含动态参数格式化）
 * 2. 422 表单校验字段文案
 * 3. 历史落库订单错误字符串（供 `backendMessage` 翻译 order.error / item.error）
 */

export const NETWORK_MESSAGE = '无法连接到服务器，请确认后端服务已启动。'

/** 结构化 AppError.code → 中文文案。 */
const CODE_MESSAGES: Record<string, string> = {
  // 认证与注册
  auth_invalid_credentials: '用户名或密码错误。',
  auth_token_invalid: '登录状态已失效，请重新登录。',
  auth_rate_limited: '登录尝试过于频繁，请稍后再试。',
  username_already_exists: '用户名已存在，请更换一个。',
  email_already_registered: '该邮箱已注册，请更换其他邮箱。',
  invalid_email: '请输入有效的邮箱地址。',
  email_verification_required: '请填写邮箱并输入验证码后再注册。',
  email_code_invalid_or_expired: '验证码无效或已过期，请重新获取。',
  email_code_invalid: '验证码不正确，请检查后重试。',
  email_code_too_many_attempts: '验证码输错次数过多，已失效，请重新获取。',
  email_code_rate_limited: '获取验证码过于频繁，请稍后再试。',
  mail_not_configured: '服务器未配置邮件发送服务，请联系管理员。',
  mail_daily_quota_exceeded: '今日邮件发送额度已用完，请明天再试。',
  mail_send_failed: '验证邮件发送失败，请检查邮箱地址或稍后重试。',

  // Steam 绑定与好友
  steam_account_already_bound: '当前账号已绑定 Steam，如需更换请先解绑。',
  steam_id_bound_elsewhere: '该 Steam 账号已被其他账号绑定。',
  steam_binding_conflict: 'Steam 绑定状态已变化，请刷新后重试。',
  binding_changed: '绑定的 Steam 账号已变更，无法继续处理该订单。',
  steam_profile_not_found: '未找到对应的 Steam 账号，请检查 SteamID64。',
  steam_api_not_configured: '服务端暂未配置 Steam 验证接口，暂时无法绑定。',
  steam_api_rejected: 'Steam 验证接口异常，请稍后再试。',
  steam_verify_timeout: '校验 Steam 账号超时，请稍后重试。',
  steam_verify_failed: '暂时无法校验该 Steam 账号，请稍后重试。',
  steam_not_bound: '请先绑定 Steam 账号。',
  invalid_steam_id: 'SteamID64 格式不正确，请检查输入。',
  invalid_recipient: '收礼 Steam 账号信息无效，请检查绑定状态。',
  friend_list_private: '无法获取 Steam 好友列表：请检查 API Key，并将个人资料与好友列表设为公开。',
  friend_list_unavailable: '暂时无法读取 Steam 好友列表，请稍后重试。',
  friend_list_parse_suspicious: 'Steam 好友列表暂时不可用，请稍后重试。',
  friend_request_rate_limited: '好友请求过于频繁，请稍后再试。',
  friend_list_full: '服务账号好友位已满，暂时无法添加。',
  target_friend_list_full: '你的 Steam 好友列表已满，暂时无法添加。',
  friend_blocked: '服务账号与你的 Steam 账号之间存在屏蔽关系，请解除屏蔽或切换其他服务账号。',
  friend_ignored: '你的 Steam 账号已忽略该服务账号的好友邀请，请在 Steam 客户端手动添加或切换服务账号。',
  service_account_limited: '当前服务账号为受限 Steam 账号，无法主动发送好友请求，请切换其他服务账号。',
  already_friends: '该账号已经是服务账号好友。',
  no_pending_friend_request: '没有待处理的好友请求。',
  service_not_friend: '服务账号尚未添加当前 Steam 账号为好友，请先通过好友请求建立好友关系。',
  not_friends: '服务账号尚未添加当前 Steam 账号为好友，请先通过好友请求建立好友关系。',
  friendship_too_recent: '服务账号与当前账号成为好友时长不足，暂时无法下单赠送。',
  friend_since_unknown: '无法确认服务账号与当前 Steam 账号成为好友的时间，暂时无法赠送。',
  gift_ineligible: '当前暂不满足赠送条件，请检查好友状态后重试。',
  target_is_provider: '收礼账号不能同时作为服务账号，请选择其它服务账号。',

  // 服务账号、社区荣誉与游戏商店
  service_account_disabled: '所选服务账号暂未启用，请重新选择。',
  provider_not_enabled: '所选服务账号暂未启用，请重新选择。',
  award_providers_not_configured: '服务器未配置服务账号，暂时无法使用该服务。',
  award_catalog_unavailable: '暂时无法读取社区荣誉目录，请稍后重试。',
  profile_not_found: '未找到该 Steam 资料，请检查绑定账号是否正确。',
  profile_private: '收礼的 Steam 资料必须设为公开，且社区资料可见性为公开。',
  no_awards_remaining: '当前 Steam 账号已获得全部可赠送的社区奖励。',
  no_awards_selected: '请至少选择一个社区奖励。',
  award_unavailable: '部分所选社区奖励已不可赠送，请重新查询后再下单。',
  unfinished_order: '已有未完成的社区奖励订单，请先完成、取消或等待超时。',
  insufficient_points: '所选服务账号的可用 Steam 点数不足。',
  points_unavailable: '暂时无法读取服务账号的 Steam 点数，请稍后重试。',
  cookie_expired: '服务账号 Cookie 已失效，请更新服务器配置。',
  missing_sessionid: '服务账号会话缺少 sessionid，请更新服务器配置。',
  token_unavailable: 'Steam 点数商店暂时不可用，请稍后重试。',
  service_session_missing: '服务器未配置服务账号的 Steam 商店会话。',
  service_session_mismatch: '服务账号商店会话归属不匹配，请检查配置。',
  service_session_invalid: '服务账号 Steam 商店会话已失效，请更新配置。',
  invalid_store_input: '无法识别该 Steam 商店链接，请粘贴 /app/、/sub/ 或 /bundle/ 页面链接。',
  invalid_app_id: '无效的游戏 AppID。',
  app_unavailable: '暂时无法读取该游戏的商店信息，请稍后重试。',
  package_unavailable: '暂时无法读取该套餐的商店信息，请稍后重试。',
  bundle_unavailable: '暂时无法读取该捆绑包的商店信息，请稍后重试。',
  not_a_game: '该 Steam 链接对应的内容不支持作为游戏赠送。',
  not_purchasable: '该商品当前不可购买。',
  unsupported_currency: '当前仅支持人民币（CNY）计价商品。',
  insufficient_balance: '所选服务账号的 Steam 钱包余额不足，请切换服务账号或稍后再试。',
  balance_unavailable: '暂时无法读取服务账号的 Steam 钱包余额，请稍后重试。',
  wallet_balance_unavailable: '暂时无法读取服务账号的 Steam 钱包余额，请稍后重试。',
  balance_currency_mismatch: '服务账号钱包币种与游戏价格币种不一致，暂时无法下单。',
  too_many_pending_orders: '您当前待审批订单已达上限，请等待管理员审批或取消旧订单后再下单。',
  quote_expired: '报价已过期，请重新核算价格后再下单。',
  quote_mismatch: '报价信息与当前所选商品不一致，请重新试算价格。',
  recipient_already_owns: '收礼账号已拥有该内容（或已拥有整套捆绑包中的部分项目），无法重复赠送。',
  game_already_ordered: '该游戏已有待审批、发货中或已赠送的订单，不可重复下单。',
  award_already_ordered: '所选社区荣誉中已有正在处理或已下单的项目，同一账号不可重复下单。',
  missing_base_game: '收礼账号尚未拥有该 DLC 所需的主游戏本体，无法赠送。',
  not_giftable: 'Steam 商店限制该项暂不支持作为礼物赠送。',
  steam_purchase_rate_limited:
    '当前 Steam 服务账号近期购买尝试过多，触发了 Steam 官方临时冷却限流，请稍后再试或切换其他服务账号。',
  purchase_in_progress: '该订单正在向 Steam 采购并赠送中，请勿重复操作。',
  purchase_rate_limited: '服务账号采购过于频繁，请稍后重试。',
  purchase_attempt_limit: '该订单自动购买次数已用尽，请联系管理员核对后处理。',
  purchase_price_changed: 'Steam 价格已变化，自动购买已中止，订单已保留。',
  purchase_currency_changed: 'Steam 结算币种已变化，自动购买已中止，订单已保留。',
  purchase_daily_limit: '服务账号今日自动购买额度已用完，订单已保留。',
  purchase_limit_exceeded: '订单金额超过自动购买单笔上限，已暂停扣款。',
  purchase_disabled: '服务器未开启自动购买，订单已支付并保留，请等待人工采购。',
  purchase_required: '服务账号尚未购买该游戏，订单已保留，采购完成后可重试赠送。',
  purchase_dry_run: '自动购买演练完成，未实际扣款。',
  purchase_timeout: '向 Steam 提交采购超时，系统将自动核对账单，请勿重复下单。',
  purchase_unconfirmed: '自动购买结果未确认，系统正在核对 Steam 账单，请勿重复下单。',
  purchase_not_charged: '已核对 Steam 账单确认本次未发生扣款，购买未成交，请稍后排查后再试。',
  purchase_state_changed: '订单采购状态已变化，请刷新查看最新结果。',
  purchase_pending_gift: '已有待处理的礼物记录，请稍候刷新查看状态。',
  purchase_payment_verification_required: 'Steam 要求进一步支付验证，请联系管理员处理。',
  purchase_external_payment_required: '服务账号钱包余额不足以全额支付，请补充余额后重试。',
  purchase_minimum_payment_required: '该商品未达到 Steam 最低支付门槛，暂不可自动购买。',
  purchase_cart_unavailable: '暂时无法访问 Steam 购物车，请稍后重试。',
  purchase_add_failed: '加入 Steam 购物车失败，请稍后重试。',
  purchase_init_failed: '初始化 Steam 结账失败，请稍后重试。',
  purchase_quote_failed: '核对 Steam 最终结账价格失败，请稍后重试。',
  purchase_package_unavailable: 'Steam 商店中暂不可购买该子包。',
  purchase_recipient_mismatch: '收礼账号校验不一致，自动购买已中止。',
  purchase_failed: 'Steam 自动购买失败，请稍后重试或联系管理员。',
  game_delivery_disabled: '当前已关闭游戏最终交货开关，付款已确认，未执行 Steam 扣款与发礼物。',
  award_delivery_disabled: '当前已关闭社区荣誉最终交货开关，付款已确认，未执行 Steam 荣誉发放。',
  delivery_in_progress: '订单正在后台交付中，请稍候自动刷新。',

  // 订单与退款
  order_not_found: '订单不存在。',
  order_not_awaiting_payment: '当前订单不处于待审批状态。',
  order_not_deliverable: '订单当前状态不可重试交付。',
  order_cancelled: '订单已取消。',
  order_refunded: '该订单已退款。',
  order_not_paid: '当前订单尚未审批付款，无需退款。',
  order_already_delivered: '订单已完成交付，无法退款。',
  order_delivering: '订单正在交付中，请稍候核对后再操作。',
  refund_conflict: '订单退款状态已变化，请刷新查看最新结果。',
  refund_delivery_conflict: '订单正在交付或退款中，请稍后刷新查看状态。',
  refund_in_progress: '订单正在处理退款，请稍后刷新查看结果。',
  purchase_not_refundable: '订单采购状态尚不可直接退款，请先核对 Steam 钱包扣款记录。',
  offline_refund_missing_payment_proof: '线下退款需要有效的收款审批记录，未审批订单不可登记退款。',
  partial_delivery_refund_exceeds_undelivered: '部分交付订单默认仅可退未送达部分金额，超额需强制退款并说明原因。',
  refund_reason_required: '强制退款必须填写明确的退款原因。',
  invalid_refund_amount: '退款金额无效，请检查后重试。',
  payload_too_large: '请求内容过大，请精简后重试。',
  rate_limited: '操作过于频繁，请稍后再试。',
}

/** 422 detail[].loc → 中文文案。 */
export const FIELD_MESSAGES: Record<string, string> = {
  username: '用户名需为 3-32 位字母、数字、下划线、点或短横线。',
  password: '密码长度需为 8-128 位。',
  email: '请输入有效的邮箱地址。',
  verification_code: '请输入 6 位数字验证码。',
}

/** 格式化后端 `AppError(code, params)` 为面向用户的中文文案。 */
export function formatStructuredError(
  code: string | null,
  params: Record<string, unknown> | null,
): string | null {
  if (!code) return null

  if (code === 'feature_disabled') {
    const feature = String(params?.feature ?? '')
    if (feature === 'game_shop') return '游戏出售服务暂未开放。'
    if (feature === 'community_rewards') return '社区荣誉服务暂未开放。'
    return '该服务暂未开放。'
  }

  if (code === 'friendship_too_recent') {
    const requiredDays = Number(params?.required_days)
    if (Number.isFinite(requiredDays) && requiredDays > 0) {
      return `服务账号与当前账号成为好友未满 ${Math.floor(requiredDays)} 天，暂时无法下单赠送。`
    }
    return CODE_MESSAGES.friendship_too_recent
  }

  if (code === 'too_many_pending_orders') {
    const limit = Number(params?.limit ?? params?.max_pending)
    if (Number.isFinite(limit) && limit > 0) {
      const orderType = params?.order_type
      const scope =
        orderType === 'game' ? '游戏' : orderType === 'award' ? '社区荣誉' : '当前类型'
      return `${scope}待审批订单已达上限（最多 ${Math.floor(limit)} 笔），请等待管理员审批或取消旧订单后再下单。`
    }
    return CODE_MESSAGES.too_many_pending_orders
  }

  if (code === 'email_code_cooldown') {
    const retryAfter = Number(params?.retry_after_seconds)
    if (Number.isFinite(retryAfter) && retryAfter > 0) {
      return `发送过于频繁，请 ${Math.ceil(retryAfter)} 秒后重试。`
    }
    return '发送过于频繁，请稍后重试。'
  }

  if (code === 'email_code_invalid') {
    const remaining = Number(params?.remaining_attempts)
    if (Number.isFinite(remaining) && remaining > 0) {
      return `验证码不正确，还可尝试 ${Math.floor(remaining)} 次。`
    }
    return '验证码不正确，请检查后重试。'
  }

  if (code === 'game_already_ordered') {
    const orderStatus = String(params?.order_status ?? '')
    if (orderStatus === 'pending_payment') {
      return '该游戏已有待审批订单，请等待管理员审批或取消后再下单。'
    }
    if (orderStatus === 'paid') {
      return '该游戏已有订单正在审批发货中，请勿重复下单。'
    }
    if (orderStatus === 'gifted') {
      return '该游戏已赠送至当前绑定的 Steam 账号，不可重复下单。'
    }
    if (orderStatus === 'refunding') {
      return '该游戏已有订单正在退款处理中，请稍后再试。'
    }
    return CODE_MESSAGES.game_already_ordered
  }

  return CODE_MESSAGES[code] ?? null
}

/** 落库历史订单/条目英文错误文案（order.error / item.error / purchase_error）兼容翻译。 */
const PERSISTED_ERROR_MESSAGES: Record<string, string> = {
  'Order has expired': '订单已超时，请重新下单。',
  'Steam account was unbound': 'Steam 账号已解绑，未支付订单已自动取消。',
  'Steam account unbound': 'Steam 账号已解绑，未支付订单已自动取消。',
  'The service account does not have enough Steam points': '所选服务账号的可用 Steam 点数不足。',
  'Community award is already owned by recipient': '收礼账号已拥有该枚社区荣誉，未扣服务账号点数，可申请退款。',
  'Steam did not confirm the community award was delivered': 'Steam 尚未确认该项荣誉送达，可稍后重试。',
  'The service account has not purchased this game yet; the order stays paid until a gift copy is available':
    '服务账号尚未购买该游戏，订单已支付并保留；采购完成后可重试赠送。',
  'Automatic purchase is disabled for this deployment':
    '服务器未开启自动购买，订单已支付并保留，请等待人工采购后重试赠送。',
  'Automatic purchase dry run completed; no wallet charge was made': '自动购买演练完成，未实际扣款。',
  'Game delivery is disabled by configuration; payment confirmed without sending the Steam gift':
    '当前已关闭游戏最终交货开关，付款已确认，未执行 Steam 扣款与发礼物。',
  'Community award delivery is disabled by configuration; payment confirmed without sending Steam awards':
    '当前已关闭社区荣誉最终交货开关，付款已确认，未执行 Steam 荣誉发放。',
  'The automatic purchase result is unconfirmed; check the Steam account before retrying':
    '自动购买结果未确认，系统正在核对 Steam 账单，请勿重复操作。',
  'The Steam wallet balance is not enough to complete the purchase':
    '服务账号 Steam 钱包余额不足，无法完成扣款。',
  'Steam temporarily rate-limited this service account due to too many recent purchase attempts; try again later or switch service accounts':
    '当前 Steam 服务账号近期购买尝试过多，触发了 Steam 官方临时冷却限流，请稍后再试或切换其他服务账号。',
  'Steam does not allow this game to be purchased as a gift': 'Steam 商店限制该项暂不支持作为礼物赠送。',
  'Recipient does not own the required base game for this DLC':
    '收礼账号尚未拥有该 DLC 所需的主游戏本体，无法赠送。',
  'Recipient already owns this item or part of this bundle':
    '收礼账号已拥有该内容（或已拥有整套捆绑包中的部分项目），无法重复赠送。',
  'The Steam store session has expired; update the service account cookies':
    '服务账号的 Steam 商店会话已失效，请联系管理员更新配置。',
  'The service account cookie is invalid or expired':
    '服务账号 Cookie 已失效，请联系管理员更新配置。',
  'Steam service cookie is invalid or expired; update the award account config':
    '服务账号 Cookie 已失效，请联系管理员更新配置。',
  'Steam service cookie is invalid or expired; update STEAM_AWARD_ACCOUNT_CONFIG':
    '服务账号 Cookie 已失效，请联系管理员更新配置。',
  'The bound Steam account changed; the gift cannot be delivered':
    '绑定账号已变更，无法继续赠送该订单，请联系管理员处理。',
  'Automatic purchase attempts are exhausted for this order; verify Steam before resetting':
    '该订单自动购买次数已用尽，请联系管理员核对后处理。',
  'The Steam price changed after the order was created; automatic purchase aborted':
    'Steam 价格已变化，自动购买已中止，订单保留。',
  'The Steam checkout total is higher than the order price; automatic purchase aborted':
    'Steam 结账总额高于订单金额，自动购买已中止，订单保留。',
  'Steam wallet country mismatch; the gift cannot be purchased in this region':
    'Steam 钱包地区与礼物地区不一致，无法自动购买。',
  'The Steam wallet currency does not match the game price':
    'Steam 钱包币种与游戏价格不一致，无法自动购买。',
  'The order price exceeds the automatic purchase limit': '订单金额超过自动购买单笔上限，已暂停扣款。',
  'The service account reached its daily automatic purchase limit': '服务账号今日自动购买额度已用完，订单已保留。',
  'The service account is already processing an automatic purchase; try again later':
    '服务账号正在处理另一笔自动购买，请稍后重试。',
  'Automatic purchases are too frequent for this service account; try again later':
    '自动购买过于频繁，请稍后重试。',
}

const PARTIAL_DELIVERY_RE = /^(\d+)\s+of\s+(\d+)\s+community awards could not be delivered/i
const ALL_FAILED_DELIVERY_RE = /^All\s+(\d+)\s+community awards failed/i
const ATTEMPTS_SUFFIX_RE = /^(.*?)\s*\(failed after (\d+) attempts\)$/i

/** 翻译已落库的订单/条目错误文案；未收录英文返回 null 交由调用方兜底。 */
export function translatePersistedError(detail: string): string | null {
  const exact = PERSISTED_ERROR_MESSAGES[detail]
  if (exact) return exact

  const partial = PARTIAL_DELIVERY_RE.exec(detail)
  if (partial) {
    return `有 ${partial[1]} / ${partial[2]} 项社区奖励暂未送达，可点击重试交付。`
  }
  const allFailed = ALL_FAILED_DELIVERY_RE.exec(detail)
  if (allFailed) {
    return `全部 ${allFailed[1]} 项社区奖励均未送达，请检查服务账号或点击重试交付。`
  }
  const withAttempts = ATTEMPTS_SUFFIX_RE.exec(detail)
  if (withAttempts) {
    const base = withAttempts[1]?.trim() ?? ''
    const mappedBase = PERSISTED_ERROR_MESSAGES[base]
    return mappedBase
      ? `${mappedBase}（已尝试 ${withAttempts[2]} 次）`
      : `该项交付失败（已尝试 ${withAttempts[2]} 次），可重试。`
  }
  return null
}
