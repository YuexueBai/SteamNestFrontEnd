# SteamNestFrontEnd

SteamNest 前端的 Vue 重构工程。当前已实现：

- **可嵌入游戏大厅的登录/注册卡片**（`LoginCard`）与**登录遮罩**（`LoginDialog`）；
- **账号中心 `/account` 与 Steam 绑定流程**：绑定四态、内嵌流程、解绑确认、支付前绑定守卫；
- **社区荣誉页内容区**（`CommunityAwardsPage`，只做内容，不含导航/路由），由 `AwardsRoute` 薄路由包装；
- **游戏赠送 `/games`**：基于服务账号余额的多购买项/捆绑包购买赠送工作台、独立功能开关与服务账号行直接「添加好友」操作；
- **应用骨架**：`AppShell`（导航、全局登录/绑定/支付宝扫码弹层与 Toast）+ History 路由（`/` → `/rewards` 社区荣誉、`/games` 游戏赠送、`/account` 账号中心）；
- **公开目录浏览**：未登录也能看荣誉、点数价格与服务账号，提交时才引导登录/绑定；
- **荣誉图标与服务账号头像本地化**：`/awards-media/` 图标 + `/avatars/` 用户/服务账号头像。

视觉体系：`wiki/concepts/steamnest-unslop-graphite-design.md`

## 技术栈

- Vue 3（Composition API + `<script setup>`）
- Vite 8
- TypeScript（`strict` / `noUnusedLocals` / `noUnusedParameters`）
- Vue Router 5（HTML5 History 路由：`/` 默认跳转 `/rewards` 社区荣誉、`/games` 游戏赠送、`/account` 账号中心）
- Pinia 4
- `qrcode`（支付宝扫码支付二维码生成）

## 目录结构

组件按「同名目录 + `.vue / .ts / .css` 三文件分离」组织：

```
src/
  api/
    http.ts                  # fetch 封装、API base、结构化 code + detail 中文错误归一化
    auth.ts                  # login / register / email-verification / me / logout
    awards.ts                # 公开目录 / 社区荣誉 offer / 订单
    features.ts              # GET /features 公开功能开关
    games.ts                 # 折扣定价 / 推荐 / 搜索 / 多购买项 / 链接解析 / 报价 / 资格
    orders.ts                # 游戏订单 CRUD 与重发
    payments.ts              # 支付配置 / 支付宝扫码预下单 / 主动查单同步
    steam.ts                 # 绑定读取 / 预览 / 写入 / 解绑 / 服务账号好友请求
  framework/
    BaseDialog/              # 原生 <dialog> + 引用计数滚动锁 + busy 门禁
    FeatureGate/             # 功能开关守卫容器
    RingDotLoader/           # 统一加载指示器
    SmartImage/              # 多候选源预加载与首字母回退
    ToastHost/               # 全局轻提示宿主
    useAsyncResource.ts      # 异步资源状态机
    useBackoffPolling.ts     # 页面隐藏跳过 + 退避/固定间隔轮询控制器
    useOrderCollection.ts    # 泛型订单集合引擎
    useScrollLock.ts         # 引用计数 body 滚动锁
    useToast.ts              # 全局 Toast 状态
  components/
    account/                 # AccountCenterPage / GameOrdersSection
    auth/                    # LoginCard / LoginDialog / PasswordField
    awards/                  # AwardsRoute / CommunityAwardsPage（含荣誉与游戏双 Tab）/ 结算与确认弹层 / 奖励订单
    games/                   # GameSelectionPanel / GameOptionsView / GameCard / GamePurchaseDialog / GameOrderItem
    layout/                  # AppShell（顶部导航 + 全局登录/绑定/扫码支付遮罩 + ToastHost）
    payments/                # AlipayQrDialog（支付宝扫码支付弹层）
    steam/                   # SteamBindFlow / SteamBindPreview / SteamBindDialog / SteamUserAvatar / UnbindSteamDialog
  composables/
    useAwardOrders.ts        # 账号中心奖励订单列表与 cancel / retry
    useCommunityAwards.ts    # 公开目录 + 个人化 offer / 选择 / 守卫 / 下单 / 交付轮询
    useGameOptionPicker.ts   # 多购买项选择、链接解析直达与按库试算
    useGameOrders.ts         # 账号中心游戏订单列表、创建与 cancel / retry
    useGameShop.ts           # 推荐 / 关键词搜索目录
    useGiftEligibility.ts    # 服务账号资格列表与单账号实时资格
    useIdentityGate.ts       # 支付前登录/绑定守卫（promptBind / openLogin / handleUnauthorized）
    useProgressiveList.ts    # 长列表渐进渲染与节流
    useScrollCue.ts          # 滚动渐隐提示
  stores/
    alipayPayment.ts         # Pinia：支付宝扫码支付会话与查单轮询
    auth.ts                  # Pinia：session / restore / login / register / logout
    awardAssets.ts           # Pinia：读取图标清单（/awards-media）与头像清单（/avatars）
    features.ts              # Pinia：公开功能开关（game_shop / community_rewards）
    steamBinding.ts          # Pinia：绑定状态唯一事实来源（load / bind / unbind）
  router/
    index.ts                 # History 路由：/ → /rewards、/games、/account
  types/
    auth.ts · awards.ts · games.ts · gifts.ts · orders.ts · steam.ts
  utils/
    avatars.ts               # 本地头像清单解析
    awards.ts                # 荣誉文案、价格、按钮状态、图标地址
    datetime.ts              # 统一短时间格式化（MM-DD HH:mm）
    games.ts                 # 游戏定价、阻断文案、占位报价、商店链接识别
    url.ts                   # 外链与图片 http(s) 协议白名单
  styles/
    graphite.css             # --sn-* 设计 token，仅在 main.ts 引入一次
    index.css                # 基础重置 + 全局勾选标记 .sn-tick
  App.vue                    # 挂载 AppShell
  main.ts                    # 应用入口：Pinia、Router、全局样式

scripts/awards/
  lib.mjs                    # 图片校验、哈希、版本、release 发布、回滚
  sync-images.mjs            # 增量同步（条件 GET + sha256）
  verify-media.mjs           # CI 校验图标 release 与 /avatars 清单
  rollback.mjs               # 回滚 current 到指定 release
```

> Nginx 静态资源与反代规则统一以 `SteamNest/deploy/nginx-allinone.conf` 为唯一事实来源。

## 登录组件与遮罩

`LoginCard` 只负责一张卡片，不依赖大厅、路由或 Element Plus 视觉。

```vue
<LoginCard flat @success="onLoginSuccess" />
```

- **Props**：`initialTab`、`allowRegister`、`flat`、`rememberDefault`、`autofocus`
- **Emits**：`success(session)`（登录成功，Token 已持久化）、`registered(username)`、
  `tab-change(tab)`
- **Expose**：`focus()`、`reset()`

`LoginDialog` 是宿主用的薄封装：原生 `<dialog>` + `showModal()`，透明外壳里放
`LoginCard`，`::backdrop` 负责遮罩；打开时锁定 `body` 滚动并聚焦用户名，`Esc` /
遮罩 / 右上角按钮关闭，关闭后焦点由浏览器还给触发元素。

```vue
<LoginDialog :open="loginOpen" @close="loginOpen = false" @success="onLoginSuccess" />
```

- **Props**：`open`、`initialTab`、`allowRegister`
- **Emits**：`close`、`success(session)`、`registered(username)`
- 不负责登录请求与 Token 持久化；这些仍由 `LoginCard` + `auth` store 完成。
- 宿主只挂一个实例；登录成功后关闭遮罩并调用页面的 `resumeAfterAuth()`。

Token 沿用旧前端键名，保证兼容：

- 勾选「记住我」→ `localStorage`；
- 未勾选 → `sessionStorage`，关闭标签页即失效；
- 启动恢复顺序 `sessionStorage` → `localStorage`，通过 `GET /auth/me` 校验。
- store 创建时同步水合本地会话：未过期即按已登录渲染；`GET /auth/me` 只做后台校验，
  401 时原地降级为匿名。无本地会话时 `restored` 启动即完成。

## 账号中心与 Steam 绑定

`/account` 只依赖 `auth` 与 `steamBinding` 两个 store；绑定状态以 `steamBinding` 为唯一事实来源。

### 路由与骨架

- HTML5 History 路由（无 `#`）：`/` 默认重定向至 `/rewards`（社区荣誉，兼容历史 `/?tab=games` 重定向至 `/games`，并自动清理旧 `/#/...` 书签）、`/games`（游戏赠送）、`/account`（账号中心）；生产由 Nginx `try_files $uri $uri/ /index.html` 保障刷新任意子路由不 404。
- `App.vue` 直接挂载 `AppShell`；`AppShell` 负责顶部导航、唯一 `LoginDialog` / `SteamBindDialog` / `AlipayQrDialog` / `ToastHost`，并 `provideIdentityGate()`。
- 启动顺序：同步水合会话 → 公开开关 / 头像清单 / 绑定状态并行读取；页面数据各自发起，
  不再等待 `auth.restore()` 或整块骨架屏。
- `auth.isAuthenticated` 变 false：`steamBinding.clear()` 并关闭绑定遮罩。
- 渐进式可用约定：页面框架先渲染；loading / error 归属具体面板；已有数据时刷新不阻塞
  输入；图片与头像先占位后替换。设计稿见 `design/progressive-usability.md`。

### 绑定状态

```ts
type SteamBindingStatus = 'idle' | 'loading' | 'bound' | 'unbound' | 'error'
```

- `error` 不降级为 `unbound`；读取失败只显示错误 + 重试。
- `load()` 并发合并；`force` 忽略进行中的请求。
- `bind()` / `unbind()` 成功后写 store；409 先 `load(true)` 再抛错。
- 401：`auth.clearSession()` + `steamBinding.clear()`，由宿主打开登录。

### 绑定流程

`SteamBindFlow` 不读路由、Pinia、toast，只调用 `api/steam.ts`；会话 Token 由宿主
通过 `token` prop 传入（交接书未列此 prop，属于实现补充）。

- `input → previewing → preview → binding`；错误为内联展示态。
- 预览只读，不写库；确认只提交预览返回的 `steam_id`。
- `binding` 中禁止关闭（X / Esc / 遮罩），连点只发一次 POST。
- 404 在 `api/steam.ts` 重映射为「未找到该 Steam 资料，请检查账号或链接。」，
  不覆盖 `http.ts` 中被荣誉页共用的全局 key。

同一个 `SteamBindFlow` 写一份、挂两处：账号中心未绑定卡内嵌，支付守卫由
`SteamBindDialog` 包裹；每次打开通过 `v-if` 重置本地状态。

### 奖励订单

- 奖励订单只在账号中心展示；未登录 / 未绑定时为锁定态，点击分别打开登录或绑定流程。
- 绑定就绪（`bound`）后请求 `GET /steam/awards/orders`；登出、解绑或绑定读取失败时清空列表。
- 支付 / 取消 / 重试成功后原位替换订单，失败静默重拉一次；401 统一交给
  `gate.handleUnauthorized()`，页面不单独开登录弹层。

### 支付前守卫

`AppShell` 通过 `useIdentityGate()` 暴露：

```ts
const account = await gate.promptBind({ context: 'checkout' })
if (!account) return // 取消：不建单、不弹错误 toast、保留选择
```

- 已绑定直接返回账号；`idle/loading` 先 `load()`；`error` 返回 `null`，不打开绑定遮罩。
- 未登录先登录，登录成功再走绑定；登录/绑定取消均返回 `null`。
- 并发 `promptBind()` 共用同一个 Promise。
- 荣誉页 `bind-steam` → `promptBind` → 成功 `resumeAfterAuth()`，取消 `cancelPendingCheckout()`；
  `rebind` 跳转 `/account`。

## 社区荣誉页

`CommunityAwardsPage` 只负责页面内容区：不渲染顶部导航、用户徽章、面包屑，
不引用 Vue Router，也不做任何页面跳转。

```vue
<CommunityAwardsPage
  ref="pageRef"
  :enabled="features.community_rewards"
  :bound="bound"
  :steam-account="steamAccount"
  @require-auth="loginOpen = true"
  @bind-steam="openSteamBinding"
  @order-created="onOrderCreated"
  @rebind="openSteamRebind"
/>
```

- **Props**：`enabled`、`bound`（`null` 表示自己查）、`steamAccount`
- **Emits**：`require-auth`、`bind-steam`、`order-created(order)`、`rebind`
- **Expose**：`refreshOffer()`、`resumeAfterAuth()`、`cancelPendingCheckout()`
- `#target-actions` slot 只在已绑定目标条出现，通过 slot 的 `rebind` 回传。

### 访问模型

| 能力 | 未登录 | 已登录未绑定 | 已登录已绑定 |
| --- | --- | --- | --- |
| 目录 / 价格 / 服务账号 | 可见 | 可见 | 可见 |
| 本地选择荣誉 | 可以 | 可以 | 可以 |
| “已获得”标记 | 不显示 | 不显示 | 显示 |
| 收礼账号 | 引导登录 | 引导绑定 | 显示 |
| 送出 / 支付 | 引导登录 | 引导绑定 | 可用 |

奖励订单不在本页展示，统一在 `/account` 账号中心查看与操作。

- 挂载先请求 `GET /steam/awards/catalog`，不因未登录退出，也不自动弹登录。
- 主按钮拆成两层：数据无效用原生 `disabled`（“请选择荣誉”“点数不足”）；
  身份缺失仍可点击，文案为“登录后送出”“绑定 Steam 后送出”。
- 点击身份按钮只记录 `pendingCheckout` 并触发登录/绑定，不调用订单接口。
- 登录/绑定成功后宿主调用 `resumeAfterAuth()`：重新读绑定 → 拉个人化 offer →
  若仍有下单意图且选择有效，打开确认弹层。
- 浏览中 401：清个人状态，保留公开目录与选择，显示“登录状态已失效”，
  不自动弹登录。
- 奖励订单不在此页请求，也不展示；创建成功后静默刷新 offer，订单在账号中心查看。

### 公开与个人化的归一化

- 页面统一使用 `providers = offer?.providers ?? showcase?.providers ?? []`。
- 公开目录没有 `reserved_points`；tooltip 只在个人化模式显示“已占用点数”。
- 公开目录只显示 `available_points`，不暴露 `reserved_points`。
- 公开模式 `obtained` 恒为 `false`，不伪造“已获得”。

### 选择状态与权威可赠送集合

服务账号圆点常态展示该账号的可赠送状态：`pending`（已绑定、`offer` 读取中）为橙色呼吸；
`available`（`offer` 已到，且用该账号满额 `available_points` 仍能赠送至少 1 项）为绿色；
`unavailable`（`offer` 已到但没有可赠送项）为橙色静态；未登录 / 未绑定或 `offer` 缺失时
`unknown`，保持默认灰色。选中状态由整行橙色光圈承担，圆点不再依赖选中行。
`prefers-reduced-motion` 下停止呼吸，保留约 0.55 透明度的静态橙色。

荣誉卡片按优先级禁用：`obtained`（已获得）→ `gifted`（后端权威 `offer.providers[].gifted_reactionids` 已由该账号赠送）→
`blocked`（账号硬阻断）→ `insufficient`（`points_cost > available_points - 已选合计`）→
`enabled`。已选卡片不受剩余点数影响，永远可以取消；没有可用服务账号时所有卡片按
`blocked`（账号不可用）禁用，有可用账号时按公开 / 个人点数动态禁用。全选从空预算开始
按目录顺序贪心装填；切换服务账号时按新账号重新计算并保留仍可负担的已选项，移除时提示一次。

## 游戏赠送

`/games`：与社区荣誉（`/rewards`）共享 12×12 工作台与右侧结算栏（服务账号 / 收礼账号 / 应付与购买），并受 `game_shop` 开关独立控制（不受 `community_rewards` 影响）。

### 访问与行为

- 页面挂载、登录成功、路由进入都不自动打开登录或绑定遮罩；未登录只显示登录引导，不请求游戏接口。
- 已登录未绑定可以浏览、搜索、查看价格与余额；点击「购买并赠送」才走 `gate.promptBind({ context: 'checkout' })`，取消后列表、筛选与滚动位置不变。
- 服务账号余额由后端读取 Steam 钱包并随 `gift-providers` / `gift-eligibility` 返回；游戏列表带 `provider_steam_id`，后端按余额返回 `purchasable` 与 `purchase_block_reason`，前端只展示与禁用，不做余额算术。
- 无关的「库存礼物」分区与库存份数概念均已从前后端移除，服务统一以服务账号钱包余额为基础；好友添加直接在服务账号行点击「添加好友」完成。
- 绑定成功后重新 `loadEligibility()`，不沿用绑定前的空状态。
- 目录与订单解耦：`game_shop` 关闭时游戏面板提示未开放，存量订单仍可在账号中心支付 / 取消 / 重试。
- 确认弹层通过 `POST /steam/games/quote` 核验所选购买项（版本 / 捆绑包 / DLC）的实时权威价格与收礼人拥有/本体状态；列表价格只用于浏览。
- 目录请求带代次号，快速切换推荐 / 搜索只接受最后一次响应（前端渐进渲染，不依赖后端分页）。
- 订单动作原位替换，并静默刷新当前列表的可购状态；同一订单同一时间只允许一个动作。
- 订单统一放在 `/account`：账号中心用「游戏赠送 / 社区荣誉」切换复用两套订单组件，`/account?orders=game` 可直接打开游戏订单。
- 401 统一交给 `gate.handleUnauthorized()`；页面不单独开登录弹层。

### 实现落点

```text
src/
  api/features.ts             # GET /features
  api/games.ts                # 定价 / 推荐 / 搜索 / 多购买项 / 链接解析 / 实时报价 / 赠送资格
  api/orders.ts               # 游戏订单与 cancel / gift
  api/payments.ts             # 支付配置 / 支付宝扫码预下单 / 查单同步
  api/steam.ts                # 绑定与服务账号好友请求（requestServiceAccountFriend）
  types/games.ts · orders.ts · gifts.ts
  stores/features.ts · alipayPayment.ts
  composables/useGameShop.ts · useGameOptionPicker.ts · useGameOrders.ts · useGiftEligibility.ts
  components/games/           # GameSelectionPanel / GameOptionsView / GameCard / GamePurchaseDialog / GameOrderItem
```

### 后端契约（用户端）

```text
GET  /features
GET  /payments/config
POST /payments/alipay/checkout
POST /payments/alipay/orders/{order_type}/{order_id}/sync
GET  /steam/games/pricing
GET  /steam/games/featured?provider_steam_id=
GET  /steam/games?query=&provider_steam_id=
GET  /steam/games/{app_id}/options?provider_steam_id=
POST /steam/games/resolve
POST /steam/games/quote
GET  /steam/gift-providers
GET  /steam/gift-eligibility?refresh=&provider_steam_id=
GET  /steam/orders
POST /steam/orders
POST /steam/orders/{id}/cancel
POST /steam/orders/{id}/gift
GET  /steam/friend-requests
POST /steam/friend-requests?provider_steam_id=
DELETE /steam/friend-requests
```

- 服务账号对象（`gift-providers` / `gift-eligibility`）带 `balance_status` / `balance_cents` / `balance_currency` / `balance_formatted`；余额由后端读取 Steam 账户页，失败时 `unknown`。
- 游戏列表与购买项带 `purchasable` / `purchase_block_reason`；后端下单接口按服务账号钱包余额预扣（`reserved_cents`），支付宝扫码入账后由服务账号钱包通过 `IAccountCartService` 直发礼物，失败时订单保持 `paid` 并可重试赠送。
- 订单的英文 `error` 与接口 `code` / `detail` 统一走 `api/http.ts` 归一化（结构化 `code` 优先，英文 `detail` 兜底）；未收录的英文用「订单处理失败，请稍后重试。」兜底，不直接展示。
- `Order has expired` 译文为「订单已超过支付期限，已自动取消。」。



## 社区荣誉媒体

### URL 与版本

```text
# 荣誉图标：release 原子发布，可回滚
/awards-media/still/{reactionid}.png?v={icon_version}
/awards-media/animated/{reactionid}.png?v={icon_version}
/awards-media/current.json

# 头像：独立目录，后端运行时与同步脚本共用
/avatars/users/{steam_id}-{hash}.{ext}
/avatars/providers/{steam_id}-{hash}.{ext}
/avatars/manifest.json
```

- 图标文件名稳定，靠 `?v=icon_version` 失效缓存；头像用内容寻址文件名。
- 头像按 `users`（收礼用户）/ `providers`（服务账号）分目录，同一 SteamID
  两边互不覆盖；`manifest.json` 记录 `{ name, path }`，服务账号即使没有头像
  也会保存名称。
- 前端会话内分别读取一次 `current.json` 与 `avatars/manifest.json`；
  图标失败回退构建期 `VITE_AWARD_IMAGE_VERSION`，头像缺失回退
  `avatar_url`，再回退首字母。接口返回的本地头像路径优先于静态清单。
- 生产默认不再请求 Steam CDN 的荣誉图标；只有本地头像未命中时才回退目录返回的
  `avatar_url`。

### 环境变量

```bash
VITE_AWARD_IMAGE_BASE=/awards-media   # 可选，默认 /awards-media
VITE_AWARD_IMAGE_VERSION=             # 可选，current.json 读取失败时的图标版本兜底
VITE_AVATAR_BASE=/avatars             # 可选，默认 /avatars
VITE_API_BASE=                        # 可选，后端 API base
```

后端头像缓存（`backend/app/avatar_store.py`）：

```bash
AVATAR_STORAGE_DIR=                   # 头像目录；本地默认 <仓库>/avatars，Docker 建议 /data/avatars
AVATAR_PUBLIC_BASE=/avatars           # 写进接口 URL 的公开前缀
```

### 同步

同步脚本以 `GET /steam/awards/catalog`（或离线 JSON）为唯一事实来源：

```bash
# 从公开目录同步（推荐）
npm run awards:sync -- --catalog-url http://127.0.0.1:8000/steam/awards/catalog

# 离线导出（头像默认写到 <out>/../avatars）
npm run awards:sync -- --catalog-file ./tmp/catalog.json --out .awards-media
npm run awards:sync -- --catalog-file ./tmp/catalog.json --avatar-dir ./avatars

# 只校验 / 只看差异
npm run awards:verify -- --out .awards-media --catalog-file ./tmp/catalog.json
npm run awards:sync -- --catalog-file ./tmp/catalog.json --dry-run

# 回滚（只回滚荣誉图标；头像不参与 release）
npm run awards:rollback -- --list
npm run awards:rollback -- --version 2026-11-20T02-00-00Z-9f8e7d
```

常用参数：

- `--out`（默认 `.awards-media`）、`--avatar-dir`（默认 `<out>/../avatars`）、
  `--concurrency 4`、`--timeout 15000`、`--retries 3`
- `--force`：忽略 HTTP 元数据做全量校验，哈希相同仍不替换
- `--skip-avatars`：只同步图标，头像沿用上一版
- `--prune`：把已下架图标移到 `trash/<date>/`，过期头像移到 `avatars/.trash/<date>/`。
  注意它会从旧 release 中移走图标文件，回滚到旧 release 时可能缺资源；需要完整回滚时
  不要开启，改用 `--keep` 轮转旧 release。
- `--keep 3`：保留最近 3 个 release
- `--publish link|copy`：POSIX 符号链接 / Windows 无权限时的目录复制
- `--dry-run`：只打印差异，不写任何文件

行为要点：

- 先发条件 GET；304 不下载、不替换，只更新 `state.json.checked_at`。
- 200 先校验 PNG/JPEG/WebP、大小与尺寸，再用 `sha256` 决定是否替换。
- 图标没有任何变化：不生成 release、不切换 `current`；头像有变化仍会单独落盘。
- `still` 失败且无旧文件：中止发布，保留 `current`，退出码非 0。
- `animated` / 服务账号头像失败只降级：静态图 / 远端 `avatar_url` / 首字母。
- 头像清单写入前会重新读取一次现有 `manifest.json`，保留后端写入的 `users` 与
  当前目录之外的服务账号条目，避免互相覆盖。
- 每次运行写 `sync-report-<timestamp>.json`，失败不静默。

### 开发环境

`vite.config.ts` 内置 `configureServer` 中间件：`/awards-media` 映射到
`.awards-media/current/`，`/avatars` 映射到 `avatars/`；文件不存在时返回 404，
不会回落到 SPA。`.awards-media/` 与 `avatars/` 的运行时内容已加入 `.gitignore`，
只提交目录占位。

`npm run dev:joint` 会把后端的 `AVATAR_STORAGE_DIR` 指向前端仓库的 `avatars/`，
因此后端运行时生成的头像可以直接被 Vite 托管。

需要验证真实 Nginx 的缓存头和 404 行为时，可改用 Vite proxy：

```ts
server: {
  proxy: {
    '/awards-media': { target: 'http://127.0.0.1:8080', changeOrigin: true },
    '/avatars': { target: 'http://127.0.0.1:8080', changeOrigin: true },
  },
}
```

### 生产 Nginx

把 `deploy/nginx/awards-media-map.conf` include 到 `http {}`，把
`deploy/nginx/awards-media.conf` 与 `deploy/nginx/avatars.conf` include 到站点
`server {}` 内、SPA fallback 之前。

- `/awards-media/` alias 到 `.../current/`：图标带 `?v=icon_version` 时长缓存；
  没有版本号时通过 map 退化为 7 天，避免旧图被 `immutable` 长期钉住；
  `current.json` 使用 `no-cache`；
- `/avatars/` alias 到独立的 `.../avatars/`：头像文件内容寻址，无条件长缓存；
  `manifest.json` 使用 `no-cache`，保证后端新增用户头像后立即生效；
- 两者都关闭目录列表、限制方法。

从旧的 `/awards-media/avatars/` 迁移到 `/avatars/`：

```bash
sudo mkdir -p /srv/steamnest/avatars/users /srv/steamnest/avatars/providers
sudo mv /srv/steamnest/awards-media/current/avatars/providers/* \
  /srv/steamnest/avatars/providers/
# 再执行一次同步，生成 avatars/manifest.json 并补上服务账号名称
npm run awards:sync -- --catalog-url https://<host>/steam/awards/catalog \
  --out /srv/steamnest/awards-media --avatar-dir /srv/steamnest/avatars
```

旧的 `current/avatars/` 不再由 Nginx 提供，可在确认新路径可用后手动删除。

## 后端契约

公开接口（无需登录）：后端已实现，响应带 `Cache-Control: public, max-age=30`。
进程内保留 5 分钟快照；过期后先返回旧快照（`stale: true`）并在后台刷新，
避免 30 秒级的 Steam 回源重建阻塞页面。Steam 读取失败时回退最近一次成功快照并标记 `stale: true`。
ETag 与按 IP 限流仍属后续项。

```http
GET /steam/awards/catalog
```

```json
{
  "product_key": "community_award_set",
  "pricing": {
    "product_key": "community_award_set",
    "free_mode": false,
    "currency": "CNY",
    "price_cents_per_1000_points": 100,
    "updated_at": "2026-11-25T00:00:00Z"
  },
  "award_catalog": [{ "reactionid": "123", "title": "某荣誉", "points_cost": 500 }],
  "providers": [
    {
      "steam_id": "7656119...",
      "nickname": "服务账号 A",
      "avatar_url": "https://...",
      "points": 12000,
      "available_points": 10000,
      "selectable": true,
      "reason": "ok"
    }
  ],
  "updated_at": "2026-11-25T00:00:00Z",
  "stale": false
}
```

约束：

- 不返回 `target`、`obtained_reactionids`、`orders`、`reserved_points`。
- 服务账号 `reason` 只表达服务端全局状态（`ok` / `insufficient_points` /
  `points_unavailable` / `cookie_expired`）；`target_is_provider` 由绑定后的 offer 返回。
- Cookie 失效或 Steam 点数商店不可用时返回最近一次成功快照（`stale: true`），
  不会让公开页整页 503；只有没有任何可用快照时才返回 503。
- 单个服务账号点数读取失败只把该账号的 `points` / `available_points` 置空，
  不影响其余目录内容。

个人化接口保持不变，前端仍要求登录 + 绑定（支付统一走 `/payments/alipay/checkout`）：

```text
GET  /steam/awards/offer
GET  /steam/awards/orders
POST /steam/awards/orders
POST /steam/awards/orders/{id}/cancel
POST /steam/awards/orders/{id}/retry
```

前端守卫只是体验层，服务端仍必须校验登录、绑定、点数与订单状态。

> 后端接口不可用时，页面会显示公开目录错误与重试入口；不会伪造数据。
> 本工程未内置前端 mock，避免测试数据进入生产构建。

## 开发

环境要求：Node `^20.19` 或 `>=22.12`（Vite 8）、Python 3.12；后端依赖装在
`../SteamNest/backend/.venv`。

```bash
npm install          # 首次拉取依赖
npm run dev          # 本地开发
npm run build        # 类型检查 + 生产构建
npm run preview      # 预览构建产物
npm run type-check   # 仅类型检查
```

开发时 `/auth/*`、`/steam/*`、`/features`、`/payments/*` 由 Vite 代理到 `http://127.0.0.1:8000`。
也可用 `VITE_API_BASE` 指向其他后端地址。

本机覆盖：复制 `.env.example` 为 `.env.local`（`*.local` 已被忽略），设置
`STEAMNEST_BACKEND_URL` / `STEAMNEST_FRONTEND_PORT` 即可，无需改代码。
进程环境变量优先于 `.env.local`。

### 联调一键启动

```bash
npm run dev:joint
```

`scripts/dev-joint.mjs` 同时拉起后端 `uvicorn app.main:app`（默认
`../SteamNest/backend`、port 8000）和前端 Vite（127.0.0.1:5173），等待
`/health` 与首页就绪后打印联调地址，按 `Ctrl+C` 一并结束。Windows 也可双击
`scripts/dev-joint.cmd`。

- 后端地址默认按同级目录推断，可用 `STEAMNEST_BACKEND_DIR` 指定；
  解释器优先用 `<backend>/.venv`，其次兼容旧布局 `<backend>/../.venv`，
  可用 `STEAMNEST_PYTHON` 覆盖。启动前会检查该解释器能否导入 `uvicorn`，
  缺失时直接提示安装命令，而不是等到后端进程报错。
- 端口可用 `STEAMNEST_BACKEND_PORT` / `STEAMNEST_FRONTEND_PORT` 调整；
  `STEAMNEST_BACKEND_URL` 会作为 Vite 代理目标（也可指向其他机器上的后端）。
- 端口已被占用时只跳过对应服务，不会重复启动；只想启动其中一端时加
  `--skip-backend` 或 `--skip-frontend`。
- 联调请打开前端地址；后端 8000 的 `/` 是旧版静态页面。

## 说明

- 视觉以 unslop 石墨冷黑为起点：主按钮纸白；选中态（卡片勾选、服务账号光圈、复选框、Tab 激活指示条、输入框聚焦）使用成功绿（`--sn-success` `#4cc38a`）；键盘 Tab 聚焦（`:focus-visible`）及小面积强调/警示状态保留余烬橙（`--sn-accent` `#e2603c`）。
- 勾选/选中标记统一用全局 `.sn-tick`（`src/styles/index.css`）：组件只负责底色、尺寸与动效，
  勾号由 `::after` 在容器内自动居中，不要再手写 `left/top` 偏移。
- 原生 `<dialog>` 必须写 `width: fit-content`（不能用 `width: auto`）：fixed 定位下
  `width: auto` 会撑满视口，`margin: auto` 失效导致面板贴左；实际宽度交给内层容器。
- `App.vue` 目前是临时宿主：页面常驻，`require-auth` 打开登录遮罩；真实大厅
  按同一事件与 `resumeAfterAuth()` 契约接入。
- 原前端由后端/Nginx 同源托管静态文件；本工程构建产物为 `dist/`，生产由 `SteamNest/deploy/nginx-allinone.conf` 统一托管。
- `design/*.md` 与 `design/*.html` 仅作为历史设计与交互参考留档，不参与运行时构建。
