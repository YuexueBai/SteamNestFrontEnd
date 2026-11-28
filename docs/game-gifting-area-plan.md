# 游戏赠送区（购买赠送 + 库存礼物）：实现细节清单

> 状态：设计稿，未实现。
> 关联：`docs/account-center-and-steam-binding-plan.md`、`docs/design-rules-copy-density.md`。
> 范围：非管理端「游戏赠送」页面，包含两条链路：
> 1. **购买赠送**：用户挑选 Steam 游戏并下单，由服务账号从自己的库存赠送；
> 2. **库存礼物**：用户把自己库存中的礼物副本直接送给 Steam 好友。
> 不在范围：好友请求/好友列表页面、管理后台、外部支付系统对接、退款流程。

## 0. 结论与信息架构

1. 新增 `/games` 路由，导航名「游戏」，页面标题「游戏赠送」。
2. 页面内用两个 Tab 承载两条独立链路：
   - `购买赠送`：搜索 / 推荐 / 全部游戏 + 我的游戏订单；
   - `库存礼物`：选择库存礼物 + 选择好友 + 留言 + 赠送记录。
3. 两条链路共用 `steamBinding` store、`useIdentityGate()` 和好友数据源，但互不依赖：
   - `库存礼物` 不受 `game_shop` 功能开关影响；
   - `game_shop` 关闭时，购买区隐藏/禁用，但已有订单仍可支付、取消、重试赠送。
4. 不在页面挂载、登录成功、路由进入时自动弹登录或绑定。游戏目录本身要求登录（后端限制），所以未登录时页面显示登录引导；未绑定用户可以正常浏览、搜索、看价格与库存，只有点「购买并赠送」时才走 `gate.promptBind()`。
5. 库存礼物组件与页面位置解耦：如果后续好友页先落地，可以把 `InventoryGiftPanel` 直接挂到好友页，不改组件契约。

旧前端对照：

- 购买赠送：`frontend/index.html:268-314`、`frontend/app.js:936-1202`、`2151-2422`；
- 库存礼物：`frontend/index.html:367-401`、`frontend/app.js:2744-2809`、`3132-3178`。

## 1. 权限与身份矩阵

| 条件 | 购买赠送 Tab | 库存礼物 Tab | 我的订单 / 赠送记录 |
| --- | --- | --- | --- |
| 未登录 | 登录引导，不请求游戏接口 | 登录引导 | 隐藏 |
| 已登录、未绑定 | 可浏览 / 搜索 / 看价格与库存；点购买 → 绑定遮罩 | 锁定态；点加载/赠送 → 绑定遮罩 | 订单可见；赠送记录可见 |
| 已登录、已绑定 | 完整可用 | 完整可用 | 完整可用 |
| `game_shop = false` | 目录与购买隐藏，显示「服务暂未开放」 | 不受影响 | 订单仍可支付 / 取消 / 重试 |
| 绑定状态 `loading` | 可浏览，购买按钮暂时禁用 | 锁定态加载中 | 订单可加载 |
| 绑定状态 `error` | 显示绑定读取错误 + 重试；不误开绑定流程 | 同左 | 订单可加载 |

后端权限事实：

- `GET /steam/games*`：登录 + `game_shop` 开关；
- `POST /steam/orders`：登录 + `game_shop`；
- `GET /steam/orders`、`pay`、`cancel`、`gift`：只要求登录，不要求开关；
- `GET /steam/gift-eligibility`、`/steam/gifts/inventory`、`POST /steam/gifts`：登录 + 绑定；
- `GET /steam/gifts`：只要求登录；
- `GET /steam/friends`：登录 + 绑定；
- `GET /features`：公开。

因此：

- 未绑定用户可以看游戏，但不能下单；点击购买时再绑定。
- 未绑定仍能看到历史游戏订单与赠送记录。
- 解绑后后端会取消未支付游戏订单并释放库存；前端收到绑定状态变化后刷新订单。
- 库存礼物不经过赠送资格检查（`gift-eligibility`），那是「服务账号送给你」的检查，不适用于「你送好友库存礼物」。

## 2. 用户流程

### 2.1 浏览游戏

```text
进入 /games（已登录）
  ├─ game_shop 开启 → 默认加载「推荐游戏」
  └─ game_shop 关闭 → 显示关闭提示，订单区仍加载
       ├─ 搜索框提交 → mode=search（关键词为空则转全部游戏）
       ├─ 「推荐」→ mode=featured
       └─ 「全部游戏」→ mode=catalog，分页每页 20
```

- 搜索/推荐返回 `source=steam`；全部游戏与搜索回退返回 `source=catalog`。
- 只有 `source=catalog` 显示分页器；`source=steam` 隐藏。
- 请求带 generation 计数或 `AbortController`，快速切换模式时只接受最后一次响应。

### 2.2 购买赠送

```text
点击游戏卡「购买并赠送」
  └─ gate.promptBind({ context: 'checkout' })
       ├─ 未登录 → 登录遮罩；取消 → 不建单、不弹错误
       ├─ 未绑定 → 绑定遮罩；取消 → 保留列表与滚动位置
       └─ 已绑定 → 继续
            └─ 检查赠送资格（GET /steam/gift-eligibility）
                 ├─ 不可赠送 → 显示原因与「预计可赠送时间」，不建单
                 └─ 可赠送 → 拉实时详情（GET /steam/games/{app_id}）
                      └─ 打开确认弹层（价格、收礼账号、留言）
                           ├─ 确认 → POST /steam/orders
                           │    ├─ 成功 → 关闭弹层、插入订单、刷新库存、提示「已锁定礼物，请完成支付」
                           │    ├─ 409 无库存 / 不可购买 / 资格变化 → 弹层内联错误 + 刷新列表与资格
                           │    └─ 401 → 关闭弹层 + gate.handleUnauthorized()
                           └─ 取消 → 不发请求
```

- 确认弹层用实时详情价格，不直接用列表缓存价格；列表价格只用于浏览。
- 赠送资格在确认前检查，后端在下单时仍会再次校验；前端守卫只负责体验。
- 下单成功后订单进入 `pending_payment`，默认 15 分钟内支付（`STEAM_ORDER_HOLD_SECONDS=900`），超时由后端取消并释放礼物。

### 2.3 订单操作

```text
pending_payment → 支付 / 取消订单
paid            → 重试赠送
gifted          → 无操作
cancelled       → 无操作
```

- 支付：`POST /steam/orders/{id}/pay`。mock 模式会立即赠送；成功可能是 `gifted`，也可能是 `paid` + `error`（支付成功但赠送失败）。
- 取消：`POST /steam/orders/{id}/cancel`，只允许待支付；成功后刷新库存。
- 重试：`POST /steam/orders/{id}/gift`，只允许 `paid`；失败时订单仍是 `paid`，错误写回订单。
- 每次订单变更后在原位置替换该订单，并静默刷新当前游戏列表库存；不做整页骨架。

### 2.4 库存礼物

```text
进入「库存礼物」Tab（已登录）
  ├─ 未绑定 → 锁定卡片 + 「绑定 Steam 后使用」
  └─ 已绑定 → 加载库存（GET /steam/gifts/inventory）
       ├─ 选择礼物（或手动填写礼物 ID）
       ├─ 选择收礼好友（GET /steam/friends?refresh=false 缓存；可手动输入 SteamID64）
       ├─ 可选留言（最多 512 字）
       └─ 赠送 → POST /steam/gifts
            ├─ 成功 → 清空表单、刷新库存与赠送记录、提示
            └─ 失败 → 表单内联错误；后端已写入 failed 记录，刷新记录核对
```

- 赠送记录与订单分开：库存礼物使用 `/steam/gifts`，购买赠送使用 `/steam/orders`。
- 库存读取失败（私密库存、商店会话失效）时仍允许手动填写礼物 ID，但提交是否成功由后端决定。

## 3. 状态模型

### 3.1 页面级

```ts
const tab = ref<'shop' | 'gifts'>('shop')

type ListStatus = 'idle' | 'loading' | 'ready' | 'error'
type EligibilityStatus = 'idle' | 'loading' | 'ready' | 'error'

const shop = reactive({
  mode: 'featured' as 'featured' | 'search' | 'catalog',
  query: '',
  page: 1,
  pageSize: 20,
  items: [] as GameSummary[],
  total: 0,
  source: 'steam' as 'steam' | 'catalog',
  status: 'idle' as ListStatus,
  error: '',
})

const orders = reactive({
  items: [] as GameOrder[],
  status: 'idle' as ListStatus,
  error: '',
  busy: null as { orderId: number; action: 'pay' | 'cancel' | 'retry' } | null,
})

const eligibility = reactive({
  data: null as GiftEligibility | null,
  status: 'idle' as EligibilityStatus,
  error: '',
})

const inventory = reactive({
  items: [] as GiftInventoryItem[],
  status: 'idle' as ListStatus,
  error: '',
})

const giftHistory = reactive({
  items: [] as SteamGift[],
  status: 'idle' as ListStatus,
  error: '',
})

const purchase = reactive({
  open: false,
  detail: null as GameDetail | null,
  detailStatus: 'idle' as ListStatus,
  detailError: '',
  submitting: false,
  error: '',
})
```

### 3.2 赠送资格展示

| `reason` | `eligible` | 展示 | 是否允许下单 |
| --- | --- | --- | --- |
| `eligible` | true | 已满足（已成为好友 N 天，需满 M 天） | 是 |
| `check_disabled` | true | 好友时长检查已关闭 | 是 |
| `friend_since_unknown` | true | 无法确认成为好友时间，按当前配置允许下单（警告） | 是 |
| `friend_since_unknown` | false | 无法确认成为好友时间，暂时无法下单 | 否 |
| `not_friend` | false | 服务账号尚未添加当前账号为好友，请先完成好友请求 | 否 |
| `friendship_too_recent` | false | 已成为好友 N 天，需满 M 天，预计 {eligible_at} 后可赠送 | 否 |
| 请求失败 | — | 检查失败，暂时无法确认 + 重试 | 允许尝试，后端最终校验 |

- 未绑定时不请求资格接口，购买按钮仍可点击，点击先走绑定。
- 绑定成功后必须重新 `loadEligibility()`，不能沿用绑定前的空状态。
- `eligible_at` 用本地时间展示到分钟；没有该字段时不显示预计时间。
- 资格接口返回 409「请先绑定」时不当作错误弹窗，转为绑定引导。

## 4. 组件与文件结构

```text
src/
  api/
    features.ts              # GET /features
    games.ts                 # featured / list / detail / gift-eligibility
    orders.ts                # 游戏订单列表与动作
    gifts.ts                 # 库存、赠送记录、发送库存礼物
    steam.ts                 # 追加 GET /steam/friends
  types/
    games.ts                 # GamePrice / GameSummary / GameList / GameDetail
    orders.ts                # GameOrder / GameOrderStatus
    gifts.ts                 # GiftInventoryItem / SteamGift / GiftEligibility
    steam.ts                 # 追加 SteamFriend
  stores/
    features.ts              # 公开功能开关，默认关闭
    steamFriends.ts          # 好友缓存（库存礼物收礼人选择共用）
  composables/
    useGameShop.ts           # 目录模式、搜索、分页、请求代次
    useGameOrders.ts         # 订单列表、创建、支付、取消、重试
    useGiftEligibility.ts    # 资格查询与文案
    useInventoryGifts.ts     # 库存、赠送记录、发送
  components/
    games/
      GameGiftingPage.vue        # 页面编排、Tab、登录/绑定状态
      GameShopPanel.vue          # 工具条 + 资格条 + 网格 + 分页
      GameCard.vue               # 封面、价格、折扣、库存、购买按钮
      GiftEligibilityBar.vue     # 资格状态与原因
      GamePurchaseDialog.vue     # 实时详情 + 留言 + 确认下单
      GameOrdersSection.vue      # 我的游戏订单
      GameOrderItem.vue          # 单笔订单与动作
      InventoryGiftPanel.vue     # 库存礼物表单
      GiftInventoryPicker.vue    # 库存礼物选择 / 手动 gift_id
      FriendPicker.vue           # 好友选择 / 手动 SteamID64
      GiftHistorySection.vue     # 赠送记录
      GiftHistoryItem.vue        # 单条赠送记录
      GiftStatusPill.vue         # 订单/礼物状态徽标（可共用）
  router/index.ts            # 增加 /games
  components/layout/AppShell.vue  # 导航「游戏」+ features.load()
  vite.config.ts             # dev proxy 增加 /features
```

职责：

- `GameGiftingPage`：处理登录/绑定/功能开关与 Tab；不直接发请求，调用 composables。
- composables：持有列表与动作状态；页面卸载后忽略迟到响应。
- `GiftEligibilityBar`：只展示，不请求。
- `GamePurchaseDialog`：只负责确认与留言；下单请求由 `useGameOrders.create()` 承担。
- `InventoryGiftPanel`：不依赖 `/games` 路由，可直接挂到好友页。
- `stores/features.ts`：唯一功能开关来源；读取失败按关闭处理。
- `stores/steamFriends.ts`：好友缓存唯一来源，供收礼人选择与后续好友页共用。

## 5. 后端契约

| 方法 | 路径 | 权限 | 关键响应 |
| --- | --- | --- | --- |
| GET | `/features` | 公开 | `{ features: { game_shop, community_rewards } }` |
| GET | `/steam/games/featured` | 登录 + 开关 | `{ games, total, source: 'steam' }` |
| GET | `/steam/games?query=&page=&page_size=` | 登录 + 开关 | `{ games, total, page, page_size, source }` |
| GET | `/steam/games/{app_id}` | 登录 + 开关 | 详情 + 实时价格 + `available_gifts` |
| GET | `/steam/gift-eligibility?refresh=` | 登录 + 绑定 | `{ eligible, reason, friendship_days, required_friend_days, eligible_at, ... }` |
| GET | `/steam/orders` | 登录 | `GameOrder[]`，顺带取消超时订单 |
| POST | `/steam/orders` | 登录 + 开关 | 新建 `pending_payment` 订单，锁定库存 |
| POST | `/steam/orders/{id}/pay` | 登录 | mock 模式支付并赠送；外部模式返回 409 |
| POST | `/steam/orders/{id}/cancel` | 登录 | 取消待支付订单并释放库存 |
| POST | `/steam/orders/{id}/gift` | 登录 | 重试赠送已支付订单 |
| GET | `/steam/friends?refresh=false` | 登录 + 绑定 | 好友缓存（收礼人选择） |
| GET | `/steam/gifts/inventory` | 登录 + 绑定 | `{ gifts: [{ gift_id, app_id, game_name, icon_url }] }` |
| GET | `/steam/gifts` | 登录 | `SteamGift[]`（最新在前） |
| POST | `/steam/gifts` | 登录 + 绑定 | 发送库存礼物；失败也会落一条 failed 记录 |

关键事实：

- 下单时后端重新拉取游戏详情并以当时价格建单；列表价格仅作展示。确认弹层必须用 `/steam/games/{app_id}` 的实时价格。
- 创建订单前会校验：绑定、服务账号 SteamID、服务账号商店会话、赠送资格、游戏类型、可购买价格、库存；任何一项失败都不建单、不锁定礼物。
- 创建订单会锁定一份服务账号库存；待支付超时（默认 15 分钟）或取消时释放。
- 支付成功但赠送失败时，订单保持 `paid` 并写入 `error`，可重试；Steam 好友时长限制会以固定文案返回并保留订单。
- `game_shop` 关闭只影响目录与下单；已有订单的支付/取消/重试以及库存礼物都不受影响。
- 库存礼物的收礼人必须是绑定账号的 Steam 好友；后端优先用缓存，缓存缺失时回源；无法确认且没有缓存时允许继续（最终由 Steam 校验）。
- 绑定账号变化后，已支付订单无法继续赠送，错误为「绑定账号已变更」。
- 解绑会取消未支付游戏订单并释放库存；赠送记录与已支付订单保留。

### 5.1 状态与文案

订单：

| 状态 | 文案 | 可用动作 |
| --- | --- | --- |
| `pending_payment` | 待支付 | 支付、取消订单 |
| `paid` | 已支付 · 待赠送 | 重试赠送 |
| `gifted` | 已赠送 | — |
| `cancelled` | 已取消 | — |

库存礼物：

| 状态 | 文案 |
| --- | --- |
| `pending` | 处理中 |
| `sent` | 已赠送 |
| `failed` | 赠送失败 |

## 6. API、类型与错误

### 6.1 类型

```ts
export interface GamePrice {
  currency: string | null
  initial_cents: number | null
  final_cents: number | null
  discount_percent: number | null
  initial_formatted: string | null
  final_formatted: string | null
}

export interface GameSummary {
  app_id: number
  name: string
  image_url: string | null
  price: GamePrice | null
  available_gifts: number
  category: string | null
}

export interface GameList {
  games: GameSummary[]
  total: number
  page: number
  page_size: number
  source: 'steam' | 'catalog'
}

export type GiftEligibilityReason =
  | 'eligible'
  | 'not_friend'
  | 'friendship_too_recent'
  | 'friend_since_unknown'
  | 'check_disabled'

export interface GiftEligibility {
  eligible: boolean
  reason: GiftEligibilityReason
  service_steam_id: string | null
  friend_since: string | null
  friendship_days: number | null
  required_friend_days: number
  source: string
  eligible_at: string | null
  checked_at: string
}

export type GameOrderStatus = 'pending_payment' | 'paid' | 'gifted' | 'cancelled'

export interface GameOrder {
  id: number
  app_id: number
  game_name: string
  recipient_steam_id: string
  price_cents: number
  currency: string
  price_formatted: string | null
  status: GameOrderStatus
  error: string | null
  message: string | null
  signature: string | null
  gift_id: string | null
  created_at: string
  updated_at: string
  expires_at: string | null
  paid_at: string | null
  gifted_at: string | null
}

export interface GiftInventoryItem {
  gift_id: string
  app_id: number | null
  game_name: string | null
  icon_url: string | null
}

export type SteamGiftStatus = 'pending' | 'sent' | 'failed'

export interface SteamGift {
  id: number
  gift_id: string
  recipient_steam_id: string
  recipient_name: string | null
  message: string | null
  signature: string | null
  status: SteamGiftStatus
  error: string | null
  created_at: string
  sent_at: string | null
}

export interface SteamFriend {
  steam_id: string
  relationship: string
  friend_since: string | null
  personaname: string | null
  profile_url: string | null
  avatar_url: string | null
  persona_state: number | null
  game_id: string | null
  game_name: string | null
}
```

### 6.2 错误文案

补进 `api/http.ts`（键必须与后端 detail 完全一致）：

| detail / 状态 | 文案 |
| --- | --- |
| `Feature is disabled: game_shop` | 游戏出售服务暂未开放。 |
| `The service account has not added this Steam account as a friend` | 服务账号尚未添加当前 Steam 账号为好友，请先通过好友请求建立好友关系。 |
| `The service account friendship is too recent to send gifts (requires N days)` | 服务账号与当前账号成为好友未满 N 天，暂时无法下单赠送。 |
| `Unable to confirm when the service account became friends with this Steam account` | 无法确认服务账号与当前 Steam 账号成为好友的时间，暂时无法赠送。 |
| `Gift eligibility check failed` | 赠送资格检查失败，请稍后重试。 |
| `No gift copy of this game is available in the service account inventory` | 服务账号库存中没有该游戏的礼物副本，暂时无法下单。 |
| `The game is free or has no purchasable price in the configured store region` | 该游戏免费或当前商店地区不可购买，无法下单。 |
| `Only Steam games can be purchased with this flow` | 该条目不是可购买的游戏，无法下单。 |
| `Steam game details are not available for this app` | 未获取到该游戏的信息，可能已下架或当前地区不可用。 |
| `Steam service store session is not configured (STEAM_SERVICE_STORE_SESSION_ID / STEAM_SERVICE_STORE_LOGIN_SECURE or STEAM_SERVICE_COOKIE)` | 服务器未配置服务账号的 Steam 商店会话，无法赠送游戏。 |
| `Steam service store session is invalid or expired; update STEAM_SERVICE_STORE_SESSION_ID / STEAM_SERVICE_STORE_LOGIN_SECURE or STEAM_SERVICE_COOKIE` | 服务账号的 Steam 商店会话已失效，请更新服务器配置。 |
| `Steam service store session does not belong to the service account` | 服务器上的 Steam 商店会话不属于服务账号。 |
| `Order not found` | 订单不存在。 |
| `Order is not awaiting payment` | 订单当前状态不可支付或取消。 |
| `Order has expired` | 订单已超时，请重新下单。 |
| `Order is not ready for gifting` | 订单尚未支付，无法赠送。 |
| `Order is not in a deliverable state` | 订单当前状态不可重试赠送。 |
| `The bound Steam account changed; the gift cannot be delivered` | 绑定账号已变更，无法继续赠送该订单，请联系管理员处理。 |
| `Steam requires a longer friendship before this gift can be sent` | Steam 判定好友时长不足，暂时无法赠送；已支付订单会保留，可等待条件满足后重试或退款。 |
| `Payment must be confirmed by the payment provider` | 当前为外部支付模式，请通过支付系统完成付款确认。 |
| `Steam rejected the gift request` | Steam 拒绝了本次赠送请求，请检查礼物 ID 与好友关系。 |
| `Steam did not confirm the gift was sent` | Steam 未确认赠送成功，请稍后到 Steam 库存中核对。 |
| `Recipient is not in the Steam friend list` | 收礼人不在该 Steam 账号的好友列表中。 |
| `Cannot send a gift to yourself` | 不能给自己赠送游戏。 |
| `Steam inventory is not accessible; it may be private` | 无法读取 Steam 礼物库存：请将 Steam 库存设为公开。 |
| `Steam store session is not configured` / `Steam store session is not configured (STEAM_STORE_SESSION_ID / STEAM_STORE_LOGIN_SECURE)` | 服务器未配置 Steam 商店会话，无法赠送游戏。 |
| `Steam store session is invalid or expired; update STEAM_STORE_SESSION_ID / STEAM_STORE_LOGIN_SECURE` | Steam 商店会话已失效，请更新服务器配置。 |
| `Steam store session does not belong to the bound Steam account` | 服务器上的 Steam 商店会话不属于当前绑定账号。 |
| `STEAM_API_KEY is not configured` | 服务器未配置 Steam Web API Key，暂时无法获取好友列表。 |
| `Steam friend list is not accessible; check STEAM_API_KEY or make the profile and friend list public` | 无法获取 Steam 好友列表：请检查 API Key，并将个人资料与好友列表设为公开。 |

注意：

- `Order has expired` 当前在 `http.ts` 的译文是「订单已超时，占用的点数已释放，请重新下单。」，这是荣誉页措辞；游戏订单会显示错误的「点数」。建议改成中性文案「订单已超时，请重新下单。」，两个页面都成立。
- 后端写入 `order.error` / `gift.error` 的也是英文 detail，展示时必须走同一套映射；未收录的英文不要直接展示，用「赠送失败，请稍后重试。」兜底。
- 401 统一交给 `gate.handleUnauthorized()`；不要在页面里单独开登录弹层。

### 6.3 功能开关 store

```ts
// stores/features.ts
status: 'idle' | 'loading' | 'ready' | 'error'
features: Record<'game_shop' | 'community_rewards', boolean>
error: string
load(force?: boolean): Promise<void>
enabled(key: 'game_shop' | 'community_rewards'): boolean
```

要求：

- 默认 `game_shop=false`、`community_rewards=false`；读取失败按关闭处理。
- `AppShell` 挂载时加载一次；游戏页在开关关闭时提供「重新检查」按钮。
- Vite dev proxy 增加 `/features`。
- 本页只消费 `game_shop`；`community_rewards` 可顺带接入荣誉页，属于另一个任务。

### 6.4 好友 store

```ts
// stores/steamFriends.ts
items: SteamFriend[]
syncedAt: string | null
source: 'steam' | 'cache'
status: 'idle' | 'loading' | 'ready' | 'error'
error: string
load(refresh?: boolean): Promise<void>
refresh(): Promise<void>
clear(): void
```

- 首次用 `refresh=false` 读缓存；空列表时提供「同步好友」按钮（`refresh=true`）。
- 绑定状态变为 `unbound` 或退出登录时 `clear()`。
- 与后续好友页共用；库存礼物的收礼人选择只读这个 store。

## 7. 购买赠送 UI

### 7.1 工具条

- 搜索输入 + 「搜索」；
- 「推荐」/「全部游戏」两个模式按钮；
- 状态行：`推荐游戏 · 24 个结果`、`搜索「xxx」 · 12 个结果（Steam 商店）`、`全部游戏 · 共 1024 个（本地目录）`；
- 加载中禁用工具条，但保留上一次列表；
- 搜索提交时关键词为空 → 全部游戏第 1 页。

### 7.2 游戏卡

- 封面：`image_url`，懒加载；加载失败回退游戏名首字母；`http:` 升级为 `https:`；
- 名称最多两行；
- 价格：优先 `price.final_formatted`；否则按币种符号格式化 `final_cents/100`；折扣显示 `-N%`；无价格显示「暂无价格」；
- 库存：`available_gifts > 0` → 「服务账号库存 N 份」；0 → 「暂时无库存」；
- 购买按钮：
  - 未绑定也可点击（触发绑定）；
  - `available_gifts === 0` 时禁用并提示「暂时无库存」；
  - 资格明确不可赠送时禁用并显示原因；
  - 功能关闭时整块隐藏；
  - 购买请求进行中时只禁用当前卡。

### 7.3 资格条

- 只在已绑定时显示；未绑定不显示空条。
- 文案按第 3.2 节；`not_friend` 给「去好友页」链接（好友页未实现时先不渲染链接）。
- 右侧「刷新资格」按钮调用 `refresh=true`，请求中禁用。
- 资格错误用警告色，不阻塞浏览，但购买按钮是否禁用遵循第 3.2 节。

### 7.4 确认弹层

`GamePurchaseDialog.vue`（原生 `<dialog>`）：

- 打开后先请求 `GET /steam/games/{app_id}`：
  - 加载中：骨架 + 「正在确认价格…」；
  - 失败：错误 + 重试 / 取消；不允许下单；
  - 成功：展示封面、名称、简短描述（可选）、实时价格、服务账号库存。
- 收礼账号：显示 `SteamID64`（绑定账号即收礼人，不可编辑）。
- 留言：可选，最多 512 字；`trim()` 后提交。
- 主按钮「确认下单」：
  - 无库存 / 不可购买 / 资格不可用 / 提交中 → 禁用；
  - 点击后 `POST /steam/orders`，按钮「下单中…」，禁止关闭；
- 成功：关闭弹层，插入订单，刷新当前列表库存，提示「已锁定一份「游戏名」，请在 15 分钟内完成支付。」
- 错误：
  - 401 → 关闭 + `handleUnauthorized()`；
  - 403 → 关闭 + 提示服务未开放 + 刷新 features；
  - 409 → 弹层内联错误；按 detail 刷新资格或列表；
  - 其他 → 内联错误 + 重试。
- 取消/关闭：不建单，不发请求，保留列表与筛选状态。

### 7.5 我的订单

- 登录后自动加载；不与功能开关绑定。
- 排序按后端（最新在前）。
- 单笔展示：
  - 游戏名 + 状态徽标；
  - 价格、收礼 SteamID64、创建时间；
  - 留言（有则显示）；
  - 错误原因（`order.error` 映射后）；
  - `pending_payment`：显示「请在 {expires_at} 前支付」+ 支付 / 取消；
  - `paid`：重试赠送 + 错误原因；
  - 每笔订单同一时间只允许一个动作，按钮显示「支付中…」「取消中…」「赠送中…」。
- 成功文案：
  - 支付后 `gifted`：「支付成功，服务账号已赠送「游戏名」。」；
  - 支付后 `paid`：「支付成功，赠送尚未完成，可稍后重试赠送。」；
  - 取消：「订单已取消，锁定的礼物已释放。」；
  - 重试成功：「服务账号已赠送「游戏名」。」
- 订单变更后静默刷新当前游戏列表库存（不显示骨架）。
- 订单列表加载失败：显示错误 + 重试；不影响目录浏览。

## 8. 库存礼物 UI

### 8.1 表单

- 礼物选择：
  - 已加载库存：下拉/单选列表，显示 `game_name || app_id` 与 `gift_id`；
  - 库存为空 / 加载失败：显示原因 + 「重新加载」，同时允许手动填写 `gift_id`（仅数字，最多 32 位）；
  - 切换来源时清空已选礼物。
- 收礼人：
  - 好友缓存列表：头像、昵称、在线状态；在线优先（后端已排序）；
  - 空列表：「尚未同步好友」+「同步好友」；
  - 手动输入：支持 SteamID64、个人资料链接、STEAM_0；与选择互斥，输入优先；
  - 选择后显示收礼人名称与 SteamID64 供核对。
- 留言：可选，最多 512 字。
- 主按钮「赠送游戏」：
  - 未绑定 → 点击先 `gate.promptBind()`；绑定成功后重新加载库存与好友，不自动提交；
  - 校验：礼物 ID 非空且为数字、收礼人非空、收礼人不是绑定账号自己；
  - 提交中「赠送中…」并禁止重复提交。

### 8.2 发送结果

- 成功：清空留言与收礼人（保留礼物来源），刷新库存与赠送记录，提示「游戏赠送成功。」。
- 失败：
  - 表单内联错误；
  - 后端已写入 failed 记录 → 刷新赠送记录；
  - 库存可能仍在 → 刷新库存；
  - 401 → `handleUnauthorized()`。
- 不自动重试；用户修正后再次提交。

### 8.3 赠送记录

- 登录后自动加载；未绑定也可查看。
- 单条展示：收礼人名称/SteamID64、礼物 ID、状态徽标、创建时间、留言、失败原因。
- 状态：处理中 / 已赠送 / 赠送失败。
- 顶部可显示「共 N 条赠送记录」+ 刷新按钮。
- 空状态：「暂无赠送记录。」

## 9. 边界与异常

| 场景 | 期望行为 |
| --- | --- |
| 功能开关读取失败 | 按关闭处理；显示关闭提示 + 「重新检查」；订单区仍加载 |
| 浏览中开关被关闭 | 下一次购买/刷新返回 403；隐藏目录、保留订单、提示已关闭 |
| 未登录进入 `/games` | 登录引导，不自动弹登录；登录成功后加载推荐游戏与订单 |
| 未绑定点击购买 | 绑定遮罩；取消不建单、不提示错误、保留筛选与滚动位置 |
| 绑定成功回到购买 | 重新加载资格后再拉详情、开确认；资格不满足则显示原因 |
| 资格接口 409「请先绑定」 | 转为绑定引导，不显示错误 toast |
| 游戏列表价格与下单价格不一致 | 确认弹层使用实时详情价格；订单显示后端返回价格 |
| 库存显示 0 | 购买按钮禁用；仍可刷新列表；不要仅靠前端库存判断 |
| 下单 409 无库存 | 关闭或内联错误；刷新列表库存与订单 |
| 支付 409 已超时 | 刷新订单与库存；提示「订单已超时，请重新下单」 |
| 外部支付模式点击支付 | 显示「当前为外部支付模式」；不重复点击 |
| 赠送失败后订单 `paid` | 保留订单与错误；提供重试赠送 |
| 解绑后回到本页 | 清资格/库存；订单重新加载（未支付已被后端取消）；购买需重新绑定 |
| 好友列表私密 / API Key 未配置 | 收礼人仍可手动输入 SteamID64；给出原因 |
| 库存私密 | 允许手动 gift_id；提交由后端校验 |
| 给自己赠送 | 前端校验拦截，提示「不能给自己赠送游戏」；后端同样拒绝 |
| 快速切换搜索/推荐/分页 | 只接受最后一次请求的响应 |
| 401 | 清会话、关闭弹层、打开登录；页面清空用户态数据 |
| 恶意游戏名/好友昵称/留言 | 只用文本插值；图片仅 `http(s)`；禁止 `v-html` |

## 10. 可访问性与视觉

- 原生 `<dialog>` + `showModal()`；Esc/遮罩关闭；`submitting` 中禁止关闭。
- 焦点：弹层打开聚焦主按钮或留言框；关闭后回到触发购买按钮。
- 表格化状态不要只靠颜色：状态徽标有文字。
- 按钮 busy 时 `aria-busy`、禁用重复提交；错误区 `role="alert"`。
- 图片 `alt=""`（装饰），游戏名用文本；封面回退首字母。
- 使用 `--sn-*` token；Element Plus 只用于无视觉组件。
- 移动端：工具条换行、游戏卡单列、订单动作不溢出；375px 验收。

## 11. 实现顺序（勾选清单）

### 阶段 0：共享基础

- [ ] `types/games.ts`、`types/orders.ts`、`types/gifts.ts`；`types/steam.ts` 增加 `SteamFriend`。
- [ ] `api/features.ts`、`api/games.ts`、`api/orders.ts`、`api/gifts.ts`；`api/steam.ts` 增加 `fetchSteamFriends`。
- [ ] `api/http.ts` 补齐游戏/礼物错误文案；把 `Order has expired` 改为中性译文。
- [ ] `stores/features.ts`：默认关闭、并发合并、失败降级。
- [ ] `stores/steamFriends.ts`：缓存读取、手动同步、解绑清理。
- [ ] `vite.config.ts` 增加 `/features` 代理。
- [ ] `AppShell` 挂载时加载 features；导航增加「游戏」；路由增加 `/games`。
- [ ] `npm run type-check` 通过。

### 阶段 1：页面骨架与权限态

- [ ] `GameGiftingPage.vue`：标题、Tab、未登录引导、绑定状态、功能关闭态。
- [ ] 登录态变化：登录后加载目录/订单；退出或 401 清用户态。
- [ ] 绑定态变化：绑定后加载资格/好友；解绑后清资格/库存并刷新订单。
- [ ] 页面挂载不自动打开登录/绑定遮罩。

### 阶段 2：购买赠送浏览

- [ ] `useGameShop.ts`：推荐 / 搜索 / 全部游戏 / 分页 / 请求代次。
- [ ] `GameShopPanel.vue` + `GameCard.vue`：封面回退、价格/折扣、库存、购买按钮。
- [ ] 工具条状态行、加载/错误/空结果、分页器只在 `catalog` 出现。
- [ ] 快速切换模式只接受最后一次响应。

### 阶段 3：资格与下单

- [ ] `useGiftEligibility.ts` + `GiftEligibilityBar.vue`：六种展示、刷新、错误。
- [ ] 购买点击 → `gate.promptBind()`；取消直接返回。
- [ ] `GamePurchaseDialog.vue`：实时详情、留言、下单、busy、错误分支。
- [ ] 下单成功后插入订单、刷新库存、提示支付期限。
- [ ] 409（无库存/不可购买/资格变化/功能关闭）分别处理。

### 阶段 4：订单

- [ ] `useGameOrders.ts`：加载、创建、支付、取消、重试、原位替换。
- [ ] `GameOrdersSection.vue` + `GameOrderItem.vue`：四种状态、动作、错误、时间。
- [ ] 每笔订单单动作锁；支付/取消/重试后刷新库存。
- [ ] 订单超时、外部支付模式、资格不足、绑定变更错误处理。
- [ ] 功能关闭时订单仍可操作。

### 阶段 5：库存礼物

- [ ] `useInventoryGifts.ts`：库存、赠送记录、发送、刷新。
- [ ] `InventoryGiftPanel.vue`：库存选择/手动 gift_id、好友选择/手动 SteamID64、留言、校验。
- [ ] `FriendPicker.vue` 读取 `steamFriends`；空缓存提供同步。
- [ ] `GiftHistorySection.vue` + `GiftHistoryItem.vue`：状态、错误、时间。
- [ ] 发送成功/失败后刷新库存与记录；不自动重试。

### 阶段 6：收口

- [ ] 统一的订单/礼物错误映射工具；未知英文不直接展示。
- [ ] 401 全部走 `gate.handleUnauthorized()`。
- [ ] 检查所有请求走 `apiRequest`，Token 不进 URL。
- [ ] 检查弹层不叠加、焦点还原、移动端布局。
- [ ] README 增加游戏赠送章节并链接本文件。
- [ ] `npm run build`（含 `vue-tsc`）通过。

## 12. 验收场景

1. 未登录进入 `/games`：显示登录引导；不自动弹登录；登录后加载推荐游戏。
2. 已登录未绑定：能浏览/搜索/分页并看到价格与库存；点购买弹出绑定遮罩；取消后列表、筛选、滚动位置不变。
3. 绑定成功后继续购买：重新检查资格 → 实时详情 → 确认下单；未满足资格时不建单。
4. 资格 `not_friend` / `friendship_too_recent`：显示对应原因与预计时间；购买按钮禁用。
5. 下单成功：订单出现在「我的订单」，显示 15 分钟支付期限；列表库存减少。
6. 支付成功：订单变为已赠送或已支付待赠送；失败原因可读；可重试赠送。
7. 取消待支付订单：订单变已取消，库存恢复。
8. 待支付订单超时后支付：提示已超时，订单与库存刷新。
9. `game_shop` 关闭：购买区显示关闭提示；已有订单仍能支付/取消/重试；库存礼物仍可用。
10. 库存礼物：加载库存、选择好友、填写留言、赠送成功；记录出现且库存刷新。
11. 库存私密 / 好友列表不可读：给出原因，仍可手动填写 gift_id / SteamID64。
12. 给自己赠送：前端拦截提示，后端也不会创建成功记录。
13. 发送失败：表单内联错误，赠送记录出现 failed 及原因。
14. 解绑后回本页：资格与库存清空，未支付订单已被取消，购买重新要求绑定。
15. 401：清会话、关闭弹层、打开登录；不残留上一账号数据。
16. 375px 宽度下工具条、游戏卡、订单动作、库存表单不溢出。
17. `npm run type-check` 与 `npm run build` 通过。

## 13. 明确不做 / 待定

- **不做匿名游戏浏览**：后端游戏接口要求登录；如要匿名浏览需后端改公开接口，本期不涉及。
- **不做外部支付页面**：mock 模式直接支付；callback 模式只展示后端返回的提示。
- **不做退款流程**：已支付但赠送失败的订单由人工/外部支付处理。
- **不做独立游戏详情页**：详情只用于确认弹层；列表点击不跳转。
- **不暴露签名输入**：后端支持 `signature`，但旧前端没有入口，本期只做留言。
- **不自动轮询**：库存与订单用显式刷新/动作后刷新，不做定时器。
- **库存礼物位置待定**：默认放在 `/games?tab=gifts`；如好友页先落地，可把 `InventoryGiftPanel` 原样挂到好友页。
- **好友页未实现前的链接**：`not_friend` 的「去好友页」可先隐藏，等 `/friends` 路由落地再接。
