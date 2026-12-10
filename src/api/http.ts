/**
 * 统一的 fetch 封装：API base、认证头、错误归一化。
 *
 * 开发环境由 Vite 的 server.proxy 把 /auth 代理到 127.0.0.1:8000，
 * 因此默认 API_BASE 为空，与生产同源部署保持一致。
 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly payload: unknown

  constructor(message: string, status: number, payload: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

/** 后端 detail 字符串 → 中文文案；未收录的英文 detail 不直接展示。 */
const BACKEND_MESSAGES: Record<string, string> = {
  'Username already exists': '用户名已存在，请更换一个。',
  'Incorrect username or password': '用户名或密码错误。',
  'Invalid or expired authentication token': '登录状态已失效，请重新登录。',

  // 注册邮箱验证
  'Invalid email address': '请输入有效的邮箱地址。',
  'Email is already registered': '该邮箱已注册，请更换其他邮箱。',
  'Email and verification code are required to register': '请填写邮箱并输入验证码后再注册。',
  'Email and verification code must be provided together': '邮箱与验证码需同时填写。',
  'Verification code is invalid or has expired': '验证码无效或已过期，请重新获取。',
  'Invalid verification code': '验证码不正确，请检查后重试。',
  'Too many invalid verification attempts; please request a new code':
    '验证码输错次数过多，已失效，请重新获取。',
  'Too many verification emails requested for this email address today':
    '该邮箱今日获取验证码次数已达上限，请明天再试。',
  'Too many verification code requests from this IP; try again later':
    '当前网络请求验证码过于频繁，请稍后再试。',
  'Email delivery is not configured': '服务器未配置邮件发送服务，请联系管理员。',
  'Daily email sending limit has been reached; try again later':
    '今日邮件发送额度已用完，请稍后再试。',
  'Failed to authenticate with the email server': '邮件服务器认证失败，请联系管理员。',
  'Failed to connect to the email server; try again later': '无法连接邮件服务器，请稍后重试。',

  // 社区荣誉
  'Bind a Steam account first': '请先绑定 Steam 账号。',
  'Steam profile must be public to receive community awards':
    '收礼的 Steam 资料必须设为公开，且 Steam 社区资料可见性为公开。',
  'Steam profile was not found': '未找到该 Steam 资料，请检查绑定账号是否正确。',
  'This Steam profile has already received all available community awards':
    '当前 Steam 账号已获得全部可赠送的社区奖励。',
  'Some selected community awards are no longer available':
    '部分所选社区奖励已不可赠送，请重新查询后再下单。',
  'You already have an unfinished community award order':
    '已有未完成的社区奖励订单，请先完成、取消或等待超时。',
  'Select at least one community award': '请至少选择一个社区奖励。',
  'Steam points are unavailable for all service accounts':
    '暂时无法读取任何服务账号的 Steam 点数，请检查 Cookie 或稍后重试。',
  'Steam points are unavailable for the selected service account':
    '暂时无法读取该服务账号的 Steam 点数。',
  'The selected service account does not have enough Steam points':
    '所选服务账号的可用 Steam 点数不足。',
  'The selected service account is not enabled': '所选服务账号不在启用列表中。',
  'The service account used by this order is no longer enabled':
    '该订单使用的服务账号已不在启用列表中，无法继续交付。',
  'The target Steam account cannot be its own service account':
    '收礼账号不能同时作为服务账号，请选择其它服务账号。',
  'Steam award provider accounts are not configured':
    '服务器未配置服务账号（社区奖励与赠送共用同一份 ServiceAccount.json）。',
  'Unable to read community awards from the service accounts':
    '暂时无法从服务账号读取社区奖励配置，请稍后重试。',
  'The service account cookie is invalid or expired':
    '服务账号 Cookie 已失效，请更新服务器上的奖励账号配置。',
  'Steam service cookie is invalid or expired; update the award account config':
    '服务账号 Cookie 已失效，请更新服务器上的奖励账号配置。',
  'Steam loyalty store is unavailable; try again later':
    'Steam 点数商店暂时不可用，请稍后重试。',
  'Unable to obtain the Steam loyalty token for the service account':
    '无法获取服务账号的 Steam Loyalty token，请检查 Cookie 是否有效。',
  'Payment must be confirmed by the payment provider':
    '当前为外部支付模式，请通过支付系统完成付款确认。',
  'Payment callback is not configured': '服务器未配置支付回调。',
  'Invalid payment callback secret': '支付回调密钥无效。',
  'Order not found': '订单不存在。',
  'Order is not awaiting payment': '订单当前状态不可支付或取消。',
  'Order has expired': '订单已超时，请重新下单。',
  'Order is not in a deliverable state': '订单当前状态不可重试交付。',
  'Order is not ready for community award delivery': '订单当前状态不可交付社区奖励。',
  'Order delivery is already in progress': '订单正在后台交付中，请稍候自动刷新。',

  // Steam 绑定（404 的 'Steam profile was not found' 仍沿用上面的荣誉页译文；
  // 绑定场景在 api/steam.ts 内按需重映射，不覆盖全局 key）
  'Invalid SteamID64': 'SteamID64 格式不正确，请检查输入。',
  'This account already has a bound Steam account':
    '当前账号已绑定 Steam，请先在账号中心解绑。',
  'This Steam account is already bound to another account':
    '该 Steam 账号已绑定到其他站点账号。',
  'Steam account binding conflict': '绑定冲突，请刷新绑定状态后重试。',
  'Steam Web API is not configured; cannot verify the Steam account':
    '服务器未配置 Steam Web API，暂时无法校验账号。',
  'Steam Web API rejected the account lookup; check STEAM_API_KEY':
    'Steam Web API 拒绝了查询，请联系管理员检查 API Key。',
  'Unable to verify the Steam account with Steam right now; try again later':
    '暂时无法向 Steam 校验账号，请稍后重试。',

  // 游戏赠送：功能开关、资格与下单
  'Feature is disabled: game_shop': '游戏出售服务暂未开放。',
  'Feature is disabled: community_rewards': '社区荣誉服务暂未开放。',
  'Steam account was unbound': 'Steam 账号已解绑，未支付订单已自动取消。',
  'The service account does not have enough Steam points': '所选服务账号的可用 Steam 点数不足。',
  'Steam did not confirm the community award was delivered': 'Steam 尚未确认该项荣誉送达，可稍后重试。',
  'The service account has not added this Steam account as a friend':
    '服务账号尚未添加当前 Steam 账号为好友，请先通过好友请求建立好友关系。',
  'The service account friendship is too recent to send gifts (requires N days)':
    '服务账号与当前账号成为好友未满 N 天，暂时无法下单赠送。',
  'Unable to confirm when the service account became friends with this Steam account':
    '无法确认服务账号与当前 Steam 账号成为好友的时间，暂时无法赠送。',
  'Gift eligibility check failed': '赠送资格检查失败，请稍后重试。',
  'The service account wallet balance is unavailable; try again later':
    '暂时无法读取服务账号的 Steam 钱包余额，请稍后重试。',
  'The service account wallet balance is not enough for this order':
    '所选服务账号的 Steam 钱包余额不足，请切换服务账号或稍后再试。',
  'The service account wallet currency does not match the game price':
    '服务账号钱包币种与游戏价格币种不一致，暂时无法下单。',
  'The service account has not purchased this game yet; the order stays paid until a gift copy is available':
    '服务账号尚未购买该游戏，订单已支付并保留；采购完成后可重试赠送。',

  // 游戏自动购买（服务账号 Steam 钱包）
  'Automatic purchase is disabled for this deployment':
    '服务器未开启自动购买，订单已支付并保留，请等待人工采购后重试赠送。',
  'The order price exceeds the automatic purchase limit':
    '订单金额超过自动购买单笔上限，已暂停扣款。',
  'The service account reached its daily automatic purchase limit':
    '服务账号今日自动购买额度已用完，订单已保留。',
  'The service account is already processing an automatic purchase; try again later':
    '服务账号正在处理另一笔自动购买，请稍后重试。',
  'Automatic purchases are too frequent for this service account; try again later':
    '自动购买过于频繁，请稍后重试。',
  'Automatic purchase dry run completed; no wallet charge was made':
    '自动购买演练完成，未实际扣款。',
  'Game delivery is disabled by configuration; payment confirmed without sending the Steam gift':
    '当前已关闭游戏最终交货（STEAM_GAME_DELIVERY_ENABLED=false），付款已确认，未执行 Steam 扣款与发礼物。',
  'Community award delivery is disabled by configuration; payment confirmed without sending Steam awards':
    '当前已关闭社区荣誉最终交货（STEAM_AWARD_DELIVERY_ENABLED=false），付款已确认，未执行 Steam 荣誉发放。',
  'The game was purchased; waiting for the gift copy to appear in the account inventory':
    '游戏已扣款购买，正在等待礼物副本进入库存，请稍后重试赠送。',
  'The automatic purchase result is unconfirmed; check the Steam account before retrying':
    '自动购买结果未确认，请先到 Steam 账号核对扣款与库存，再决定是否重试。',
  'The Steam price changed after the order was created; automatic purchase aborted':
    'Steam 价格已变化，自动购买已中止，订单保留。',
  'The Steam checkout total is higher than the order price; automatic purchase aborted':
    'Steam 结账总额高于订单金额，自动购买已中止，订单保留。',
  'Automatic purchase attempts are exhausted for this order; verify Steam before resetting':
    '该订单自动购买次数已用尽，请先到 Steam 核对后再重置。',
  'No matching Steam package was found for this game; automatic purchase aborted':
    '未找到与订单价格匹配的 Steam 套餐，自动购买已中止。',
  'The Steam wallet balance is not enough to complete the purchase':
    '服务账号 Steam 钱包余额不足，无法完成扣款。',
  'Steam temporarily rate-limited this service account due to too many recent purchase attempts; try again later or switch service accounts':
    '当前 Steam 服务账号近期购买尝试过多，触发了 Steam 官方临时冷却限流，请稍后再试或切换其他服务账号。',
  'Steam wallet country mismatch; the gift cannot be purchased in this region':
    'Steam 钱包地区与礼物地区不一致，无法自动购买。',
  'The Steam wallet currency does not match the game price':
    'Steam 钱包币种与游戏价格不一致，无法自动购买。',
  'Steam requires card verification; automatic wallet purchase is unavailable':
    'Steam 要求进行支付验证，无法自动用钱包扣款。',
  'Steam requires an external payment provider; automatic wallet purchase is unavailable':
    'Steam 要求使用外部支付方式，无法自动用钱包扣款。',
  'Steam requires another payment method to reach the minimum amount':
    'Steam 要求补充其它支付方式才能达到最低支付金额。',
  'Steam checkout timed out before payment; the pending transaction will be aborted on retry':
    'Steam 结账超时，尚未确认扣款；重试时会先撤销挂起的交易。',
  'Steam checkout did not confirm the final transaction':
    'Steam 未确认最终扣款结果，请先核对账号后再重试。',
  'Steam did not expose the game in the account cart':
    'Steam 购物车中没有出现所选游戏，自动购买已中止。',
  'The service account shopping cart is not empty; automatic purchase aborted':
    '服务账号购物车不为空，已中止自动购买。',
  'Steam could not add the game to the cart': 'Steam 未能把游戏加入购物车。',
  'Steam checkout could not be initialized': 'Steam 结账初始化失败。',
  'Steam checkout could not quote the final price': 'Steam 未能返回最终价格。',
  'Steam rejected the wallet transaction': 'Steam 拒绝了钱包扣款。',
  'The Steam store session has expired; update the service account cookies':
    '服务账号的 Steam 商店会话已失效，请更新服务器上的 Cookie。',
  'A gift copy for this game already exists for the recipient':
    '该收礼人已存在这款游戏的礼物副本，已中止重复购买。',
  'Steam does not allow this game to be purchased as a gift':
    'Steam 商店限制该项暂不支持作为礼物赠送。',
  'Recipient does not own the required base game for this DLC':
    '收礼账号尚未拥有该 DLC 所需的主游戏本体，无法赠送。',
  'Recipient already owns this item or part of this bundle':
    '收礼账号已拥有该内容（或已拥有整套捆绑包中的部分项目），无法重复赠送。',
  'The quote has expired; please refresh the price and try again':
    '报价已过期，请重新核算价格后再下单。',
  'Invalid Steam store link or item identifier':
    '无法识别该 Steam 商店链接，请粘贴 /app/、/sub/ 或 /bundle/ 页面链接。',
  'Steam package details are not available':
    '未获取到该 Steam 子包信息，可能已下架或当前地区不可用。',
  'Steam bundle details are not available':
    '未获取到该 Steam 捆绑包信息，可能已下架或当前地区不可用。',
  'Steam did not return a valid quoted price': 'Steam 未返回有效报价，请稍后重试。',
  'Quote requires a valid bundle_id': '缺少有效的捆绑包编号，无法试算价格。',
  'Quote requires a valid package_id': '缺少有效的购买项编号，无法试算价格。',
  'Bundle order requires a valid bundle_id': '缺少有效的捆绑包编号，无法创建订单。',
  'Automatic purchase requires exactly one of package_id or bundle_id':
    '缺少有效的购买标的，无法执行自动购买。',
  'Steam could not initialize the wallet transaction': 'Steam 结账初始化失败，请稍后重试。',
  'Steam could not quote the final price': 'Steam 未能返回最终结账报价，请稍后重试。',
  'Steam checkout recipient did not match the order':
    'Steam 结账收礼人与订单不一致，已中止操作。',
  'The Steam cart price changed; automatic purchase aborted':
    'Steam 购物车价格已变化，自动购买已中止。',
  'The Steam cart currency does not match the order':
    'Steam 购物车币种与订单不一致，自动购买已中止。',
  'The Steam checkout currency does not match the order':
    'Steam 结账币种与订单不一致，自动购买已中止。',
  'The Steam checkout price changed; automatic purchase aborted':
    'Steam 结账价格已变化，自动购买已中止。',
  'The Steam wallet country does not support this purchase':
    'Steam 钱包地区不支持该购买。',
  'Steam rejected the checkout because the account data is incomplete':
    'Steam 因账号资料不完整拒绝了结账。',
  'Steam checkout returned a non-JSON response': 'Steam 结账返回了无法解析的响应。',
  'Steam checkout returned an unexpected response': 'Steam 结账返回了异常响应。',
  'The game is free or has no purchasable price in the configured store region':
    '该游戏免费或当前商店地区不可购买，无法下单。',
  'Only Steam games can be purchased with this flow': '该条目不是可购买的游戏，无法下单。',
  'Steam game details are not available for this app':
    '未获取到该游戏的信息，可能已下架或当前地区不可用。',
  'Steam service store session is not configured; update STEAM_AWARD_ACCOUNT_CONFIG':
    '服务器未配置服务账号的 Steam 商店会话，无法赠送游戏。',
  'Steam store session is invalid or expired; update the configured service account cookies':
    '服务账号的 Steam 商店会话已失效，请更新服务器上的 ServiceAccount.json。',
  'Steam service store session does not belong to the service account':
    '服务器上的 Steam 商店会话不属于服务账号。',
  'Order is not ready for gifting': '订单尚未支付，无法赠送。',
  'The bound Steam account changed; the gift cannot be delivered':
    '绑定账号已变更，无法继续赠送该订单，请联系管理员处理。',
  'Steam requires a longer friendship before this gift can be sent':
    'Steam 判定好友时长不足，暂时无法赠送；已支付订单会保留，可等待条件满足后重试或退款。',
  'Steam rejected the gift request': 'Steam 拒绝了本次赠送请求，请检查好友关系或稍后重试。',
  'Steam did not confirm the gift was sent': 'Steam 未确认赠送成功，请稍后核对订单与账号状态。',
  'STEAM_API_KEY is not configured': '服务器未配置 Steam Web API Key，暂时无法获取好友列表。',
  'Steam friend list is not accessible; check STEAM_API_KEY or make the profile and friend list public':
    '无法获取 Steam 好友列表：请检查 API Key，并将个人资料与好友列表设为公开。',

  // 服务账号好友请求
  'Steam service account is not configured; configure STEAM_AWARD_ACCOUNT_CONFIG':
    '服务器未配置服务账号，无法发送好友请求。',
  'Steam service cookie is missing sessionid; cannot send friend requests':
    '服务账号 Cookie 缺少 sessionid，无法发送好友请求。',
  'Steam service cookie is invalid or expired; update STEAM_AWARD_ACCOUNT_CONFIG':
    '服务账号 Cookie 已失效，请更新服务器上的 ServiceAccount.json。',
  'Steam rate limited the friend request; try again later':
    '好友请求过于频繁，请稍后重试。',
  'Steam service account friend list is full': '服务账号好友位已满，暂时无法添加。',
  'Target Steam account friend list is full': '你的 Steam 好友列表已满，暂时无法添加。',
  'Communication between the service account and this Steam account is blocked':
    '服务账号与你的 Steam 账号之间存在屏蔽关系，请在 Steam 客户端搜索好友代码解除屏蔽，或切换其他服务账号。',
  'Target Steam account is ignoring this service account':
    '你的 Steam 账号已忽略该服务账号的好友邀请，请在 Steam 客户端输入好友代码手动添加，或切换其他服务账号。',
  'Steam service account is blocking communication with this account':
    '服务账号当前屏蔽了你的 Steam 账号，请联系管理员处理。',
  'Steam service account is limited and cannot send friend requests':
    '当前服务账号为受限 Steam 账号，无法主动发送好友请求，请切换其他服务账号。',
  'Steam says this account is already a friend': '该账号已经是服务账号好友。',
  'No pending friend request': '没有待处理的好友请求。',
  'Unable to verify the service friend list; try again later':
    '暂时无法核对服务账号好友列表，请稍后重试。',
  'Unable to save the friend request state': '保存好友请求状态失败，请稍后重试。',
}

/** 422 detail[].loc → 中文文案。 */
const FIELD_MESSAGES: Record<string, string> = {
  username: '用户名需为 3-32 位字母、数字、下划线、点或短横线。',
  password: '密码长度需为 8-128 位。',
  email: '请输入有效的邮箱地址。',
  verification_code: '请输入 6 位数字验证码。',
}

function readDetail(payload: unknown): unknown {
  if (payload && typeof payload === 'object' && 'detail' in payload) {
    return (payload as { detail?: unknown }).detail
  }
  return undefined
}

/** 提取后端响应中的字符串 detail 字段；非字符串返回空串。 */
export function readErrorDetail(payload: unknown): string {
  const detail = readDetail(payload)
  return typeof detail === 'string' ? detail : ''
}

/** 读取后端 AppError 返回的结构化错误码。 */
export function apiErrorCode(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || !('code' in payload)) return null
  const code = (payload as { code?: unknown }).code
  return typeof code === 'string' && code.length > 0 ? code : null
}

/** 读取后端 AppError 返回的结构化错误参数。 */
export function apiErrorParams(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object' || !('params' in payload)) return null
  const params = (payload as { params?: unknown }).params
  if (!params || typeof params !== 'object' || Array.isArray(params)) return null
  return params as Record<string, unknown>
}

function detailLocation(item: unknown): string {
  if (!item || typeof item !== 'object') return ''
  const loc = (item as { loc?: unknown }).loc
  if (!Array.isArray(loc) || loc.length === 0) return ''
  return String(loc[loc.length - 1])
}

function describeValidationItem(item: unknown): string | null {
  const field = detailLocation(item)
  return FIELD_MESSAGES[field] ?? null
}

/** 从 422 响应里提取出错的字段名，供组件标红。 */
export function validationFields(payload: unknown): string[] {
  const detail = readDetail(payload)
  if (!Array.isArray(detail)) return []
  const fields = detail
    .map(detailLocation)
    .filter((field) => field.length > 0)
  return [...new Set(fields)]
}

const NETWORK_MESSAGE = '无法连接到服务器，请确认后端服务已启动。'
const EMAIL_COOLDOWN_RE =
  /^Please wait (\d+) seconds before requesting another verification code$/i
const EMAIL_SMTP_REJECTED_RE = /^Failed to send verification email \(SMTP \d+\)$/i

/** 结构化 AppError.code → 中文文案（优先于英文 detail 精确匹配）。 */
const CODE_MESSAGES: Record<string, string> = {
  steam_account_already_bound: '当前账号已绑定 Steam，如需更换请先解绑。',
  steam_id_bound_elsewhere: '该 Steam 账号已被其他账号绑定。',
  steam_binding_conflict: 'Steam 绑定状态已变化，请刷新后重试。',
  steam_profile_not_found: '未找到对应的 Steam 账号，请检查 SteamID64。',
  steam_api_not_configured: '服务端暂未配置 Steam 验证接口，暂时无法绑定。',
  steam_api_rejected: 'Steam 验证接口异常，请稍后再试。',
  steam_verify_timeout: '校验 Steam 账号超时，请稍后重试。',
  steam_verify_failed: '暂时无法校验该 Steam 账号，请稍后重试。',
  steam_not_bound: '请先绑定 Steam 账号。',
  order_not_awaiting_payment: '当前订单不处于待支付状态。',
  order_expired: '订单已超过支付期限，已自动取消。',
  order_refunded: '该订单已原路退款。',
  order_not_paid: '当前订单尚未支付，无需退款。',
  order_already_delivered: '订单已完成交付，无法退款。',
  order_delivering: '订单正在交付中，请稍候核对后再操作。',
  purchase_not_refundable: '订单采购状态尚不可直接退款，请先核对 Steam 钱包扣款记录。',
  alipay_cny_only: '支付宝仅支持人民币（CNY）订单。',
  alipay_zero_amount: '当前订单无需支付宝付款。',
  alipay_already_paid: '该订单已在支付宝完成付款，正在刷新订单状态。',
  alipay_not_enabled: '当前未启用支付宝在线模式。',
  alipay_refund_error: '支付宝退款接口返回失败，请稍后重试。',
  alipay_refund_unconfirmed: '支付宝退款请求已受理但尚未确认到账，请稍后复核。',
  alipay_refund_amount_mismatch: '支付宝实退金额与请求金额不一致，已转人工复核。',
  alipay_refund_trade_mismatch: '支付宝退款交易号核对不一致，已转人工复核。',
  offline_refund_missing_payment_proof: '线下退款需要有效的付款记录，未支付订单不可登记退款。',
  partial_delivery_refund_exceeds_undelivered: '部分交付订单默认仅可退未送达部分金额，超额需强制退款并说明原因。',
  refund_reason_required: '强制退款必须填写明确的退款原因。',
  invalid_refund_amount: '退款金额无效，请检查后重试。',
  rate_limited: '支付操作过于频繁，请稍后再试。',
  steam_purchase_rate_limited:
    '当前 Steam 服务账号近期购买尝试过多，触发了 Steam 官方临时冷却限流，请稍后再试或切换其他服务账号。',
  purchase_not_charged:
    '已核对 Steam 账单确认本次未发生扣款，购买未成交，请稍后排查后再试。',
  service_account_disabled: '所选服务账号暂未启用，请重新选择。',
}

function describeStructuredError(payload: unknown): string | null {
  const code = apiErrorCode(payload)
  if (!code) return null
  const params = apiErrorParams(payload)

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

  return CODE_MESSAGES[code] ?? null
}

function describeError(payload: unknown, status: number): string {
  const structured = describeStructuredError(payload)
  if (structured) return structured

  const detail = readDetail(payload)

  // 已收录的后端 detail 优先，包括 503 这类有明确原因的失败。
  if (typeof detail === 'string') {
    const mapped = BACKEND_MESSAGES[detail]
    if (mapped) return mapped
    const cooldownMatch = EMAIL_COOLDOWN_RE.exec(detail)
    if (cooldownMatch) {
      return `发送过于频繁，请 ${cooldownMatch[1]} 秒后重试。`
    }
    if (EMAIL_SMTP_REJECTED_RE.test(detail)) {
      return '验证邮件发送失败，请检查邮箱地址或稍后重试。'
    }
  }

  // Vite dev proxy / Nginx 在上游不可达时返回 502/503/504（非 JSON），按网络不可达处理。
  if ((status === 502 || status === 503 || status === 504) && payload === null) {
    return NETWORK_MESSAGE
  }

  if (status >= 500) {
    return '服务器暂时不可用，请稍后重试。'
  }

  if (typeof detail === 'string') {
    return `请求失败（HTTP ${status}）。`
  }

  if (Array.isArray(detail)) {
    const messages = [...new Set(detail.map(describeValidationItem))]
      .filter((message): message is string => message !== null)
    if (messages.length > 0) {
      return messages.join(' ')
    }
  }

  return `请求失败（HTTP ${status}）。`
}

const PARTIAL_DELIVERY_RE =
  /^(\d+)\s+of\s+(\d+)\s+community awards could not be delivered/i
const ALL_FAILED_DELIVERY_RE = /^All\s+(\d+)\s+community awards failed/i
const ATTEMPTS_SUFFIX_RE = /^(.*?)\s*\(failed after (\d+) attempts\)$/i

/** 把后端 detail 字符串翻成中文（支持动态拼接的交付失败文案）；未知英文 detail 返回 null。 */
export function backendMessage(detail: string): string | null {
  const exact = BACKEND_MESSAGES[detail]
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
    const mappedBase = BACKEND_MESSAGES[base]
    return mappedBase
      ? `${mappedBase}（已尝试 ${withAttempts[2]} 次）`
      : `该项交付失败（已尝试 ${withAttempts[2]} 次），可重试。`
  }

  return null
}

let tokenProvider: (() => string | null) | null = null

/** 配置全局 Token 读取器；显式传入 options.token 时仍优先使用参数值。 */
export function configureHttp(config: { getToken?: () => string | null }): void {
  tokenProvider = config.getToken ?? null
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  token?: string | null
  signal?: AbortSignal
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  const authToken = options.token !== undefined ? options.token : tokenProvider?.() ?? null
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiError(NETWORK_MESSAGE, 0)
  }

  if (response.status === 204) {
    return undefined as T
  }

  const contentType = response.headers.get('content-type') ?? ''
  const payload: unknown = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null

  if (!response.ok) {
    throw new ApiError(describeError(payload, response.status), response.status, payload)
  }

  return payload as T
}
