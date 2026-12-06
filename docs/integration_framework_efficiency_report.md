# SteamNest 前后端联调分析、可框架化设计与执行效率优化报告

> **Status: Archived（历史阶段报告，2026-11-29）**  
> 本报告为阶段性架构演进快照，文内部分旧文件路径（如 `backend/app/routers/steam.py`）与旧组件状态（如 `GameGiftingPage`）后续已重构或移除；现行结构以各自仓库 `README.md` 与 `docs/code-cleanup-rules.md` 为准。

> **分析范围**：以现有前端（`SteamNestFrontEnd`）已实现功能与后端（`SteamNest`）的联调链路为基准，**排除游戏页面（`/games` 及 `GameGiftingPage` 专属链路）**，完整覆盖 **认证会话、功能开关、静态媒体与头像、Steam 绑定/解绑、社区荣誉目录与报价、社区荣誉下单/支付/取消/重试与账号中心订单管理**。

---

## 执行摘要

> **文档维护规则（状态前置原则）**：
> - 所有已落地、进行中与待实施的功能/优化项，**必须在本文「执行摘要」中第一时间标记最新状态**，禁止只追加在文末导致读者反复前后翻找。
> - 统一状态标记：`✅ 已实现`（已完成编码与验证）、`🟡 部分实现`（核心已落地，保留演进项）、`⬜ 待实现`（尚未开始）。

### 当前实现进度总览

| 维度 | 核心发现与落地项 | 当前状态 | 实现摘要 / 剩余事项 |
| --- | --- | --- | --- |
| **联调一致性** | 6 处联调缺口修复（`community_rewards` 开关、解绑取消待支付奖励单、改价失效公开目录、消除重复 `/steam/binding`、动态失败文案解析、`useScrollCue` 骨架屏监听） | `✅ 已实现` | 6 项联调缺口已全部闭环并通过前后端验证；解绑后账号中心仍保留历史奖励订单可见。 |
| **后端框架化** | 后端 5 大通用框架沉淀（`app/framework/`：`TieredCache`、`StripedLock`、`HttpGateway`、`TokenAuthService`/`UtcDatetime`/`AppError`、`AsyncMediaPipeline`） | `✅ 已实现` | 5 大框架模块全部落地并接入 `features`、`auth`、`admin_console`、`schemas`、`steam_service`、`avatar_store`、`award_service`、`award_orders`。 |
| **后端执行效率** | Keep-Alive 连接池、SQLite WAL+复合索引、多账号并行点数拉取、下单单账号强刷、GROUP BY 点数占用、拆解全局大锁、异步头像管线、异步履约队列、按开关降频维护、P50/P95/P99 耗时观测 | `✅ 已实现` | 全部 P0/P1/P2 后端效率项均已落地并通过自动化验证：`deliver_order` 已支持 `delivering` 跨进程原子领单 + Kafka `award_order.delivery_requested` / 本地有界线程池异步履约（下单 RT < 10ms）与滞留补偿；非游戏模式跳过好友同步与游戏扫描；`MetricsMiddleware` + `Server-Timing` + `/system/metrics` 已上线。 |
| **前端框架化** | 前端 5 大通用框架沉淀（`src/framework/`：`useAsyncResource`、`useOrderCollection`、`BaseDialog`+`useScrollLock`+`useToast`、`SmartImage`、`FeatureGate`） | `✅ 已实现` | 5 大框架模块全部落地，已重构 4 个弹窗、3 个媒体组件、`features` Store、`useAwardOrders`、`AwardsRoute` 与 `AccountCenterPage`。 |
| **前端执行效率** | `/auth/me` 顺带水合 `steamBinding`、去重 `binding`/`manifest` 请求、路由与游戏订单懒加载、图标清单就绪门控、移除全局 `element-plus`、单次遍历派生计算、异步订单退避轮询 | `✅ 已实现` | 全部前端效率项均已落地并通过构建验证：彻底移除 `element-plus` 及自动导入插件，构建转换模块数 **1735 → 161（-90.7%）**，构建耗时 **495ms → 313ms**，入口 JS/CSS 合计减少 **15.64 kB（gzip -5.30 kB）**；`useCommunityAwards` 点选派生合并为单次遍历并接入单笔异步订单退避轮询。 |

### 一览式进度清单（按阶段）

- **P0 联调止血与快赢提速**：
  - `✅ 已实现` `community_rewards` 前后端功能开关打通（[awards.py](file:///e:/projects2/SteamNest/backend/app/routers/awards.py)、[AwardsRoute.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/AwardsRoute.vue)、[http.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/http.ts)）
  - `✅ 已实现` 解绑 Steam 同步释放待支付奖励订单点数 + 账号中心保留历史奖励订单查看（[steam.py](file:///e:/projects2/SteamNest/backend/app/routers/steam.py)、[AccountCenterPage.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/account/AccountCenterPage.vue)）
  - `✅ 已实现` 管理端改价/切免费模式立即失效公开目录缓存（[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py)）
  - `✅ 已实现` SQLite 开启 WAL + `busy_timeout=5000` + `award_orders` 4 组复合索引（[database.py](file:///e:/projects2/SteamNest/backend/app/database.py)、[models.py](file:///e:/projects2/SteamNest/backend/app/models.py)）
  - `✅ 已实现` 消除首屏重复 `/steam/binding` 与并发 `manifest.json`；`GetReactionConfig` 30 分钟缓存 + 配置文件 `mtime` 缓存 + `GROUP BY` 批量占用 + 下单仅刷单账号点数
  - `✅ 已实现` `/games` 与 `/account` 路由及游戏订单面板懒加载分包 + 修复 [useScrollCue.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useScrollCue.ts) 骨架屏切换漏绑监听
- **P1 核心框架与并发提速**：
  - `✅ 已实现` 后端 `HttpGateway` Keep-Alive 长连接池 + 多服务账号并行拉取点数（[http_client.py](file:///e:/projects2/SteamNest/backend/app/framework/http_client.py)、[steam_service.py](file:///e:/projects2/SteamNest/backend/app/steam_service.py)）
  - `✅ 已实现` 后端 `TieredCache`（L1+L2 Redis / Singleflight / SWR / 标签失效）收编分散缓存（[cache.py](file:///e:/projects2/SteamNest/backend/app/framework/cache.py)）
  - `✅ 已实现` 后端 `StripedLock` 拆解全局大锁，锁外执行全部外部 HTTP（[locks.py](file:///e:/projects2/SteamNest/backend/app/framework/locks.py)）
  - `✅ 已实现` 后端 `AsyncMediaPipeline` 内存镜像 + 防抖刷盘 + 异步头像下载（[media.py](file:///e:/projects2/SteamNest/backend/app/framework/media.py)、[avatar_store.py](file:///e:/projects2/SteamNest/backend/app/avatar_store.py)）
  - `✅ 已实现` 后端泛型 `TokenAuthService`（`/auth/me` 顺带水合 `steam_account`）与 `UtcDatetime`（[auth.py](file:///e:/projects2/SteamNest/backend/app/framework/auth.py)、[contracts.py](file:///e:/projects2/SteamNest/backend/app/framework/contracts.py)）
  - `✅ 已实现` 前端 `useAsyncResource`、`useOrderCollection`（含退避轮询）、`BaseDialog`+`useScrollLock`、`ToastHost`、`SmartImage`、`FeatureGate`、`configureHttp`
  - `✅ 已实现` 社区奖励交付 `deliver_order` 异步下沉至 Kafka Worker / 本地有界线程池（新增 `delivering` 原子领单、滞留订单补偿、`GET /steam/awards/orders/{order_id}` 及前端退避轮询闭环）
- **P2 长期演进与瘦身**：
  - `🟡 部分实现` 错误文案解析：前端已支持动态交付失败英文正则翻译，后端已预置 `AppError(code, params)`；待后续全面切换结构化 `code` 渲染
  - `✅ 已实现` 彻底移除未使用的全局入口 `element-plus` / `@element-plus/icons-vue` 与自动导入插件，以及 `useCommunityAwards` 点选派生单次遍历优化
  - `✅ 已实现` 非游戏模式下按 `game_shop` 开关跳过游戏好友同步并降频维护循环 + 补齐 `MetricsMiddleware` / `Server-Timing` / `/system/metrics` P50/P95/P99 与上游 Steam 耗时占比埋点

---

## 一、前后端联调全景与缺口审计（不含游戏页面）

### 1.1 非游戏业务接口联调矩阵

| 业务域 | 前端入口 | 后端接口 | 联调状态 | 关键问题摘要 |
| --- | --- | --- | --- | --- |
| **认证会话** | [auth.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/auth.ts)、[auth.ts (store)](file:///e:/projects2/SteamNestFrontEnd/src/stores/auth.ts) | `POST /auth/register`、`POST /auth/login`、`GET /auth/me`、`POST /auth/logout` | 已通 | `/auth/me` 不返回绑定态，导致首屏串行；后端每次鉴权 2 次 DB 查询无缓存。 |
| **功能开关** | [features.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/features.ts)、[AppShell.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/layout/AppShell.vue) | `GET /features` | **存在断层** | 前端 [AwardsRoute.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/AwardsRoute.vue) 未传递 `:enabled`；后端 [awards.py](file:///e:/projects2/SteamNest/backend/app/routers/awards.py) 未挂载 `require_feature("community_rewards")`。 |
| **Steam 绑定** | [steam.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/steam.ts)、[steamBinding.ts](file:///e:/projects2/SteamNestFrontEnd/src/stores/steamBinding.ts) | `GET /steam/binding`、`GET /steam/binding/preview`、`POST /steam/binding`、`DELETE /steam/binding` | **部分缺口** | 首页冷启动并发发出 **2 次** `GET /steam/binding`；`DELETE /steam/binding` 未取消未支付的社区奖励订单。 |
| **社区荣誉展示与报价** | [awards.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/awards.ts)、[useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts) | `GET /steam/awards/catalog`、`GET /steam/awards/offer` | **性能与一致性缺陷** | 改价不失效 `catalog` 缓存（最长 5 分钟不一致）；前端未消费 `stale` 字段；`offer` 串行查询所有服务账号且同步下头像。 |
| **社区荣誉订单** | [awards.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/awards.ts)、[useAwardOrders.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useAwardOrders.ts)、[AccountCenterPage.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/account/AccountCenterPage.vue) | `GET /steam/awards/orders`、`POST /steam/awards/orders`、`POST .../pay`、`POST .../cancel`、`POST .../retry` | **阻塞与文案失配** | 同步交付阻塞 HTTP 长达数十秒；动态拼接英文 `error` 无法命中前端全等翻译字典；解绑后前端错误隐藏历史奖励订单。 |
| **静态媒体与头像** | [awardAssets.ts](file:///e:/projects2/SteamNestFrontEnd/src/stores/awardAssets.ts)、[vite.config.ts](file:///e:/projects2/SteamNestFrontEnd/vite.config.ts) | `/awards-media/current.json`、`/avatars/manifest.json`、`/avatars/*` | 基本打通 | 独立 `npm run dev` 与后端头像目录易割裂；`manifest.json` 在后端被高频重复读写盘；前端重复触发 `refreshAvatars()`。 |

### 1.2 已确认的 6 项联调缺口明细

> [!WARNING]
> 以下问题均为代码级实锤缺口，建议在框架重构前或 P0 阶段优先修复。

1. **`community_rewards` 开关前后端两端失联（高危）**
   - 后端 [features.py](file:///e:/projects2/SteamNest/backend/app/features.py#L42-L47) 已定义 `community_rewards`（默认关闭），但 [awards.py](file:///e:/projects2/SteamNest/backend/app/routers/awards.py#L34-L172) 所有路由均未添加 `dependencies=[Depends(require_feature("community_rewards"))]`。
   - 前端 [AwardsRoute.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/AwardsRoute.vue#L43-L49) 未读取 `useFeaturesStore().enabled('community_rewards')`，导致 `CommunityAwardsPage` 始终以默认 `enabled = true` 渲染。
   - 前端 [http.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/http.ts#L88) 仅收录 `'Feature is disabled: game_shop'`，缺失 `'Feature is disabled: community_rewards'` 的错误映射。

2. **解绑 Steam 漏清理社区奖励待支付订单，且前端误锁历史订单（中高危）**
   - 后端 [steam.py](file:///e:/projects2/SteamNest/backend/app/routers/steam.py#L470-L491) 在 `DELETE /steam/binding` 中调用了 `game_orders.cancel_pending_orders_for_user()`，但未调用对应的奖励订单取消逻辑，导致 `pending_payment` 奖励订单持续占用服务账号点数直至 15 分钟过期。
   - 前端 [AccountCenterPage.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/account/AccountCenterPage.vue#L140-L157) 将奖励订单列表强绑定到 `steamBinding.status === 'bound'`，解绑后历史已交付订单不可见；但后端 [awards.py](file:///e:/projects2/SteamNest/backend/app/routers/awards.py#L62-L70) 的 `GET /steam/awards/orders` 仅依赖登录态（按 `user_id` 查询），前后端约束不一致。

3. **管理端改价/切免费模式后，`catalog` 与 `offer` 价格最长不一致 5 分钟**
   - [award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L357-L381) `update_pricing()` 提交数据库后未清空或刷新 `_showcase_cache`（`SHOWCASE_CACHE_SECONDS = 300.0`），同时 Nginx / 浏览器还缓存 `max-age=30`。用户未登录时在 `/catalog` 看到旧价格，登录后 `/offer` 突然变成新价格。

4. **首屏冷启动重复发起 `GET /steam/binding` 与多次 `manifest.json` 拉取**
   - [AppShell.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/layout/AppShell.vue#L62-L64) 在 `auth.restore()` 完成后调用 `steamBinding.load()`；同时 [CommunityAwardsPage.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/CommunityAwardsPage.vue#L90-L92) 挂载即执行 [useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts#L523-L567) 的 `resolveBinding()`，此时 `options.bound.value` 仍为 `null`，导致绕过 Store 直接再发一次 `fetchSteamBinding()`。
   - [AppShell.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/layout/AppShell.vue#L49-L55) 与 [useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts#L76-L81) 分别监听 `steamId` 和 `offer.target.steam_id` 调用 `assets.refreshAvatars()`，而 `refreshAvatars()` 没有并发合并，产生重复请求。

5. **动态错误文案与前端静态全等字典失配**
   - 后端 [award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1050-L1052) 与 [L1204-L1214](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1204-L1214) 将错误次数/条数直接拼入英文句子（如 `"{error} (failed after 4 attempts)"`、`"{n} of {m} community awards could not be delivered..."`），而前端 [http.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/http.ts#L287-L289) 的 `backendMessage()` 只做精确字典匹配，导致用户端无法看到真实失败原因。

6. **公开目录 `stale` 契约未消费 & `useScrollCue` 挂载时机缺陷**
   - 后端 [schemas.py](file:///e:/projects2/SteamNest/backend/app/schemas.py#L488-L497) `AwardShowcaseOut` 输出 `stale: bool`，前端 [awards.ts (types)](file:///e:/projects2/SteamNestFrontEnd/src/types/awards.ts#L81-L87) 未定义该字段，降级缓存态对用户不可见。
   - [useScrollCue.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useScrollCue.ts#L84-L99) 仅在 `onMounted` 时判断 `target.value`，当 [AwardsSelectionPanel.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/AwardsSelectionPanel.vue#L72-L87) 首次渲染骨架屏时 `scrollEl` 为 `null`，数据加载完成后列表滚动条提示与渐隐遮罩永久失效。

---

## 二、端到端执行效率瓶颈深度剖析

### 2.1 当前首屏与下单链路时序对比

```mermaid
sequenceDiagram
    autonumber
    participant Browser as "前端 (Vue 3)"
    participant API as "后端 (FastAPI 同步线程池)"
    participant DB as "SQLite (无 WAL)"
    participant Steam as "Steam 上游 (无连接池)"

    Note over Browser,Steam: 【现状】首屏与免费下单串行阻塞链路
    par 首屏并发但含冗余
        Browser->>API: GET /features + GET /auth/me + GET /steam/awards/catalog
        Browser->>API: GET /steam/binding (CommunityAwards 绕过 Store 发起)
    end
    API-->>Browser: /auth/me 返回
    Browser->>API: GET /steam/binding (AppShell 再次发起，重复!)
    API-->>Browser: /steam/binding 返回
    Browser->>API: GET /steam/awards/offer (串行等待 binding 完成)
    API->>Steam: 1. GetPlayerSummaries (新建 TCP+TLS)
    API->>Steam: 2. 同步下载用户头像 + 读写 manifest.json
    API->>Steam: 3. GetReactionConfig (无缓存!)
    API->>Steam: 4. GetReactions
    loop 串行遍历 N 个服务账号
        API->>DB: SUM reserved_points (N 次 SQL)
        API->>Steam: GetSummary / 302 jwt/refresh (逐个串行!)
    end
    API-->>Browser: /offer 返回 (典型 1.5s ~ 8s+)
    Browser->>Browser: 再次请求 /avatars/manifest.json

    Browser->>API: POST /steam/awards/orders (确认送出)
    Note over API: 抢占全局 _lock (阻塞全站其它所有用户!)
    API->>Steam: 再次串行调用完整 build_offer(force_points=True)!
    API->>DB: 写入订单
    API->>Steam: 同步执行 AddReaction 池 + 3x1.2s 回查 sleep + 两次 GetSummary
    Note over API: 释放全局 _lock (整个 HTTP 挂起 10s ~ 60s+)
    API-->>Browser: 订单最终结果
```

### 2.2 后端核心执行效率瓶颈（8 项）

#### P0 — 严重阻塞与吞吐瓶颈

1. **全链路短连接无连接池（TCP/TLS 握手放大）**
   - **定位**：[steam_service.py](file:///e:/projects2/SteamNest/backend/app/steam_service.py#L200-L218)、[L2066](file:///e:/projects2/SteamNest/backend/app/steam_service.py#L2066)、[L2117](file:///e:/projects2/SteamNest/backend/app/steam_service.py#L2117)、[avatar_store.py](file:///e:/projects2/SteamNest/backend/app/avatar_store.py#L193)
   - **成因**：所有 Steam HTTP 请求均通过标准库 `urllib.request.build_opener().open()` 发起，每次请求新建连接且关闭后销毁，不复用 Keep-Alive Socket，也无 HTTP/2。
   - **影响**：跨境访问 `api.steampowered.com` / `store.steampowered.com` 单次握手约 150～400ms。一次 `offer` 或交付链路触发 6～20 次上游调用，纯握手耗时即达 **1～6 秒**。

2. **全局粗粒度可重入锁 `_lock` 包裹慢速网络 I/O，全站吞吐退化为 1**
   - **定位**：[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L58)、[create_order L851-L853](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L851-L853)、[deliver_order L1086-L1219](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1086-L1219)、[reconcile_order L1266-L1268](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1266-L1268)、[expire_pending_orders L1380](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1380)
   - **成因**：下单（含 `build_offer(force_points=True)`）、交付（含全部 `AddReaction` + `time.sleep(1.2)` 回查）、对账、取消、过期扫描共用同一把模块级 `threading.RLock()`。
   - **影响**：只要任意 1 位用户在执行交付（10～60s），**全站所有用户的下单、支付、取消，乃至仅查看订单列表（`list_award_orders` 调用 `expire_pending_orders` 需抢锁）全部被挂起**。

3. **`build_offer` / `_build_showcase_uncached` 串行拉取 + `create_order` 全量强刷 + 缺失 `GetReactionConfig` 缓存**
   - **定位**：[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L501-L605)、[L701-L772](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L701-L772)、[L853](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L853)；[award_service.py](file:///e:/projects2/SteamNest/backend/app/award_service.py#L342-L372)、[L622-L676](file:///e:/projects2/SteamNest/backend/app/award_service.py#L622-L676)
   - **成因**：
     - 串行遍历 `for account in accounts:` 读取每个服务账号的 Steam 点数（而非并发 fan-out）。
     - `create_order` 用户已经指定了**单个** `provider_steam_id`，却调用 `build_offer(..., force_points=True)` 强行回源刷新**所有**服务账号的点数。
     - `fetch_awards()`（`GetReactionConfig`）返回的是全站几乎不变的社区奖励目录，却**完全没有缓存**，每次 `offer` 与下单都重新向 Steam 拉取。
     - `list_provider_accounts()` 每次调用都重新从磁盘读取 `ServiceAccount.json` 并完整解析 JSON 和 Cookie，没有按文件 `mtime` 缓存。
     - 循环内逐个账号发 SQL 查询 `reserved_points(db, account.steam_id)`（N+1 查询），可合并为 1 条 `GROUP BY` 查询。

#### P1 — 高影响延迟与扩展性瓶颈

4. **HTTP 请求内同步执行长耗时交付，易耗尽 FastAPI 线程池**
   - **定位**：[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L964-L965)、[L1254](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1254)、[L1357](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L1357)
   - **成因**：免费下单、模拟支付、重试交付均在同步 `def` 路由中跑完整个交付流程。FastAPI 默认 AnyIO 线程池为 40 线程，高并发时几十个慢交付即可占满全部线程，导致登录、健康检查等轻接口一并超时。

5. **头像缓存 `avatar_store.py` 同步下载 + 高频全量读/写盘 `manifest.json`**
   - **定位**：[avatar_store.py](file:///e:/projects2/SteamNest/backend/app/avatar_store.py#L83-L103)、[L125-L169](file:///e:/projects2/SteamNest/backend/app/avatar_store.py#L125-L169)、[L257-L298](file:///e:/projects2/SteamNest/backend/app/avatar_store.py#L257-L298)；[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L220-L258)、[L508-L513](file:///e:/projects2/SteamNest/backend/app/award_orders.py#L508-L513)
   - **成因**：`cached_url`、`cached_name`、`save_name`、`save_avatar` 每次调用都执行 `ensure_storage()` + 从磁盘读取整份 `manifest.json` + `json.loads` + 计算 SHA-256。在 `_provider_profiles()` 中对 M 个账号逐个调用，单次构建即产生 **3M～4M 次磁盘读与哈希计算**；且 `build_offer` 在关键路径同步下载用户头像（单次超时可达 10s）。

6. **SQLite 缺少 WAL / `busy_timeout` 与关键复合索引，且每次鉴权 2 次 DB 查询**
   - **定位**：[database.py](file:///e:/projects2/SteamNest/backend/app/database.py#L11-L24)、[dependencies.py](file:///e:/projects2/SteamNest/backend/app/dependencies.py#L26-L44)、[models.py](file:///e:/projects2/SteamNest/backend/app/models.py#L436-L505)
   - **成因**：
     - SQLite 未开启 `PRAGMA journal_mode=WAL`、`synchronous=NORMAL`、`busy_timeout=5000`，读写并发易触发 `database is locked`。
     - `get_current_user` 每次请求分别查 `tokens` 表与 `users` 表（2 次往返，未 `JOIN` 也未做短期缓存）。
     - `award_orders` 缺少复合索引：`(provider_steam_id, status)`、`(user_id, status)`、`(target_steam_id, provider_steam_id, status)`、`(status, expires_at)`；其中 `target_steam_id` 甚至无任何索引。

7. **已部署 Redis / Kafka 基础设施未赋能非游戏主链路**
   - **定位**：[cache.py](file:///e:/projects2/SteamNest/backend/app/cache.py)、[worker.py](file:///e:/projects2/SteamNest/backend/app/worker.py)、[docker-compose.yml](file:///e:/projects2/SteamNest/docker-compose.yml)
   - **成因**：Docker Compose 已常驻 Redis 7.4 和 Kafka + `worker`，但非游戏核心缓存（`showcase`、`GetReactionConfig`、服务账号点数、玩家摘要、`feature_flags`）全部滞留在进程内 `dict` 或直查 SQLite；`worker.py` 目前只把事件写入 Redis 计数，未承担任何异步履约或头像异步同步职责。

#### P2 — 细节优化项

8. **Token 刷新惊群 & `/features` N 次点查 & 冗余后台协程**
   - [award_service.py](file:///e:/projects2/SteamNest/backend/app/award_service.py#L479-L535) `_get_webapi_token` 过期或 401 时无 per-account 单飞锁，并发交付线程可能同时发起多次商店页 HTML + `jwt/refresh` 抓取。
   - [routers/features.py](file:///e:/projects2/SteamNest/backend/app/routers/features.py#L17-L21) 循环调用 `is_feature_enabled()` 对每个开关单独发一条 `db.get`，应改为单次 `select(FeatureFlag)` + 短期缓存。
   - [main.py](file:///e:/projects2/SteamNest/backend/app/main.py#L45-L47) 在游戏功能关闭时依然常驻轮询 `friend_requests` 与 `game_orders` 两个维护任务，持续占用连接和 CPU。

---

### 2.3 前端核心执行效率瓶颈（5 项）

1. **首屏串行瀑布流 + 重复 API 请求（P1）**
   - [AppShell.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/layout/AppShell.vue#L57-L65) 等 `GET /auth/me` 返回后才调 `steamBinding.load()`；[useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts#L576-L590) 先调重复的 `GET /steam/binding`，返回后才发 `GET /steam/awards/offer`，最后又补拉 `/avatars/manifest.json`。完全可通过合并会话接口（或直接凭本地水合 Token 并行发 `/offer`）砍掉 2 个串行 RTT。
2. **静态引入游戏页面与未充分利用的重型依赖（P1）**
   - [router/index.ts](file:///e:/projects2/SteamNestFrontEnd/src/router/index.ts#L3-L5) 同步导入 `GameGiftingPage`；[AccountCenterPage.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/account/AccountCenterPage.vue#L7) 同步导入 `useGameOrders` 和 `GameOrdersSection`。
   - [App.vue](file:///e:/projects2/SteamNestFrontEnd/src/App.vue#L2) 全局引入 `element-plus` 中文语言包及 `el-config-provider`，但非游戏页面 100% 使用了自研 Graphite 组件，白白增加入口包体积。
3. **荣誉图标二次加载风险（P2）**
   - [AwardArt.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/AwardArt.vue#L32-L38) 在 `assets.iconVersion` 尚为空（`current.json` 未返回）时即渲染无版本号的 `<img :src>`，待 `current.json` 返回后 `:src` 附带 `?v=xxx` 变更，浏览器可能对同一批 12 张 PNG 发起两次请求。
4. **每次点选荣誉重建全量派生对象（P2）**
   - [useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts#L273-L297) 在 `selected` 变化时重建整张 `awardStates` 字典并反复 `Object.values` / `Object.entries` 遍历；可合并为单次遍历或在渲染层按需计算。
5. **弹窗 DOM 常驻与样式重复（P2）**
   - 4 个原生 `<dialog>` 组件各自定义了几乎完全一致的遮罩、按钮、错误提示 CSS 与 `lockScroll`/`unlockScroll` 逻辑，增加了包体积与维护成本。

---

## 三、可设计为通用框架的架构抽象

针对上述重复模式与性能痛点，下面提炼出 **后端 5 大通用框架** 与 **前端 5 大通用框架**。它们均以当前非游戏功能为直接切入点，同时天然兼容未来任何新业务（包括游戏赠送、新虚拟商品等）。

```mermaid
flowchart TD
    subgraph FE["前端框架层 (SteamNestFrontEnd)"]
        FE_HTTP["1. HttpClient + 统一拦截器 & ErrorCode 模板"]
        FE_RES["2. createAsyncResource / Query 缓存与去重"]
        FE_ORD["3. useOrderCollection 泛型订单与轮询引擎"]
        FE_UI["4. BaseDialog + useScrollLock + useToast + SmartImage"]
        FE_GATE["5. FeatureGate + IdentitySingleSource 路由守卫"]
    end

    subgraph EDGE["边缘/代理层"]
        NGINX["Nginx / CF Worker (静态长缓存 + Gzip/Brotli + SSE/API 反代)"]
    end

    subgraph BE["后端框架层 (SteamNest Backend)"]
        BE_CONTRACT["4. UnifiedContract: ErrorCode + TokenAuth + FeatureGuard + UtcModel"]
        BE_CACHE["2. TieredCache: L1 内存 + L2 Redis (TTL / Singleflight / SWR / 事件失效)"]
        BE_ORDER["3. OrderLifecycleEngine: 分段锁 + 状态机 + 统一回调验签"]
        BE_HTTP["1. SteamHttpGateway: httpx 连接池 + 凭证热重载 + JWT 单飞刷新"]
        BE_MEDIA["5. AsyncMediaPipeline: 内存镜像 + 防抖刷盘 + 异步下载"]
    end

    subgraph INFRA["基础设施层"]
        SQLITE["SQLite (WAL + 复合索引) / PostgreSQL"]
        REDIS["Redis (L2 缓存 + 分布式锁 + 失效通知)"]
        KAFKA["Kafka + Worker (真正承担异步履约与媒体同步)"]
    end

    FE_HTTP --> NGINX
    FE_RES --> FE_HTTP
    FE_ORD --> FE_RES
    FE_GATE --> FE_RES
    NGINX --> BE_CONTRACT
    BE_CONTRACT --> BE_CACHE
    BE_CONTRACT --> BE_ORDER
    BE_ORDER --> BE_HTTP
    BE_ORDER --> KAFKA
    BE_CACHE --> REDIS
    BE_ORDER --> SQLITE
    BE_MEDIA --> KAFKA
    KAFKA --> BE_HTTP
```

---

### 3.1 后端 5 大可框架化设计

#### 框架 1：统一外部传输与 Steam 会话网关（`SteamHttpGateway` + `AccountSessionPool`）
- **解决痛点**：替代分散在 `steam_service.py`（2139 行）、`award_service.py`、`avatar_store.py` 中的 `urllib` 短连接、手写重试和重复 Cookie 解析。
- **核心设计**：
  - **连接池传输层**：引入 `httpx`（提供同步 `Client` 与异步 `AsyncClient` 双模式，默认 `http2=True`、`max_keepalive_connections=32`），按主机（`api.steampowered.com`、`store.steampowered.com`、`steamcommunity.com`）复用长连接。
  - **凭证仓库（`ServiceAccountRegistry`）**：按文件 `st_mtime_ns + st_size` 做进程内缓存，仅在配置文件变更时重解析 JSON 与 Cookie；同时抽象统一的 `CookieScopeResolver`（消除 `award_service._cookie_domain_priority` 与 `service_accounts._STORE_DOMAIN_RANK` 两套重复域名排序逻辑）。
  - **Per-Account Singleflight 会话刷新**：为每个 `steam_id` 维护独立的 `SessionLock`，并发遇到 401/403 或 token 过期时，仅 1 个请求执行 `jwt/refresh`，其余请求复用刷新后的新 token。
  - **统一可观测性与重试中间件**：统一记录上游端点、耗时、状态码（敏感 Header/Query 自动脱敏），对 5xx / 超时执行带抖动的指数退避。

#### 框架 2：多级缓存与防惊群引擎（`TieredCache`）
- **解决痛点**：收编全项目 6 套各自手写的缓存（`_showcase_cache`、`_profile_cache`、`_reconcile_cache`、`_token_cache`、`_points_cache`、`_balance_cache`），并真正用起已部署的 Redis。
- **核心设计**：
  ```python
  class TieredCache:
      def get_or_load(
          self,
          key: str,
          loader: Callable[[], T],
          *,
          ttl: float,
          error_ttl: float = 0.0,       # 可选负缓存，防止上游故障雪崩
          swr_ttl: float = 0.0,         # Stale-While-Revalidate 宽限期，后台单飞刷新
          l1_ttl: float | None = None,  # 进程内 L1 短缓存，减少 Redis 序列化开销
          tags: tuple[str, ...] = (),   # 按标签批量失效（如 "award_pricing", "features"）
      ) -> CacheResult[T]: ...

      def invalidate(self, *keys: str, tags: tuple[str, ...] = ()) -> None: ...
  ```
- **直接落地收益**：
  - `GetReactionConfig`：`ttl=1800s, swr_ttl=86400s`（全站共享，彻底消除每次 `offer` 与下单的重复上游请求）。
  - `award_showcase`：`ttl=60s, swr_ttl=300s, tags=("award_pricing",)` —— 管理端改价调用 `cache.invalidate(tags=("award_pricing",))` 立即生效，不再有 5 分钟延迟。
  - `feature_flags`：`l1_ttl=3s, ttl=60s, tags=("features",)` —— 管理端修改立即失效并同步清除 Redis key，减少高频 `GET /features` 读库。
  - `player_summary:{steam_id}` & `provider_points:{steam_id}`：统一纳入多级缓存 + Singleflight，并支持 `ThreadPoolExecutor` / `asyncio.gather` 并发回源。

#### 框架 3：通用订单生命周期与异步履约框架（`OrderEngine` + `FulfillmentWorker`）
- **解决痛点**：解决 `award_orders.py` 全局 `_lock` 锁死全站、HTTP 同步长阻塞、支付回调验签代码在 `awards.py` 与 `steam.py` 重复编写的问题。
- **核心设计**：
  1. **分段资源锁（`StripedLock` / Redis 分布式锁）+ 两阶段锁规范**：
     - 锁粒度从“全局一把锁”降为 **`provider:{steam_id}` 资源锁** 与 **`order:{order_id}` 订单锁**。
     - **严禁在锁内做慢速网络 I/O**：下单拆分为「锁外校验目标资料与只刷新所选 1 个服务账号点数 → 锁内原子校验余额/并发未完成订单并落库占用点数 → 锁外触发履约」。
  2. **声明式状态机与统一回调验签依赖**：
     - 抽取 `verify_payment_callback_secret` 公共 FastAPI Dependency 供所有订单路由复用。
     - 增加 `DELIVERING`（交付中）中间态，防止同一订单并发重复重试交付。
  3. **复用现有 Kafka + `worker.py` 做异步履约**：
     - 免费订单下单、支付确认、手动重试在写库进入 `PAID` / `DELIVERING` 后**立即返回（< 300ms）**，同时发布 `award_order.delivery_requested` 事件（未启用 Kafka 时平滑降级到 `BackgroundTasks` / 有界 `ThreadPoolExecutor`）。
     - `worker.py` 消费该事件执行并发 `AddReaction` 与回查对账，并自动更新订单状态；彻底解放 API 进程的线程池。

#### 框架 4：统一契约、鉴权与路由守卫框架（`UnifiedContract`）
- **解决痛点**：消除 7 处重复的 `_assume_utc` 校验器、2 套重复的 `Token`/`AdminToken` 鉴权与登录 upsert 代码、脆弱的英文错误全等翻译以及漏挂功能开关的隐患。
- **核心设计**：
  - **结构化错误协议**：扩展 `SteamServiceError` 与全局 FastAPI Exception Handler，统一响应 `{ "detail": "...", "code": "award_partial_delivery", "params": { "failed": 2, "total": 10 } }`（保留 `detail` 向后兼容）。
  - **公共 `UtcDatetime` 类型别名**：`UtcDatetime = Annotated[datetime, BeforeValidator(ensure_utc)]`，替换 `schemas.py` 全部重复 `@field_validator`。
  - **泛型 `TokenAuthService[UserModel, TokenModel]`**：统一普通用户与管理员的登录、单活 Token upsert、登出与鉴权，并通过 `TieredCache` 短期缓存 `token_hash -> user_snapshot`（单次请求从 2 次 SQL 降至 0 次 SQL，登出/重登精准失效）。
  - **路由级强制开关注册**：例如 `APIRouter(..., dependencies=[Depends(require_feature("community_rewards"))])`（订单查询/支付/取消/重试可按需求单独挂在子路由，区分“新建/浏览”与“存量订单履约”）。

#### 框架 5：异步媒体与头像缓存管线（`AsyncMediaPipeline`）
- **解决痛点**：根治 `avatar_store.py` 同步下载阻塞请求、单次请求 3M～4M 次读盘与重复计算 SHA-256 的问题。
- **核心设计**：
  - **内存镜像 + 防抖刷盘**：启动时加载一次 `manifest.json` 到内存 dict，`cached_url()` / `cached_name()` 纯内存 O(1) 读取，零磁盘 I/O；写入只标脏并经后台防抖（如 500ms 合并一次）原子 `os.replace` 落盘。
  - **请求路径零下载**：`localize_url()` 命中内存本地路径直接返回本地 URL；未命中时立即返回 Steam 远端 URL，同时将 `(kind, steam_id, url, name)` 投递给后台去重下载队列，下载落盘后自动更新内存与 `manifest.json`。

---

### 3.2 前端 5 大可框架化设计

#### 框架 1：统一 HTTP 拦截器 + 声明式异步资源引擎（`HttpClient` + `createAsyncResource`）
- **解决痛点**：[steamBinding.ts](file:///e:/projects2/SteamNestFrontEnd/src/stores/steamBinding.ts)、[features.ts](file:///e:/projects2/SteamNestFrontEnd/src/stores/features.ts)、[useAwardOrders.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useAwardOrders.ts)、[useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts)、[awardAssets.ts](file:///e:/projects2/SteamNestFrontEnd/src/stores/awardAssets.ts) 五处重复手写 `loadPromise` 并发去重、`generation`/`sequence` 竞态丢弃、`disposed` 卸载判断与分散的 401 处理。
- **核心设计**：
  - **HTTP 层集中治理**（升级 [http.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/http.ts)）：
    - 自动读取 auth token 注入 `Authorization`（调用方不再层层透传 `token: string` props）；
    - 全局统一拦截 `401` 并广播 `auth:unauthorized`（由 `AppShell` 唯一响应，清理 5 处重复 401 分支）；
    - 按后端结构化 `code + params` 格式化中文错误（回退兼容现有 `BACKEND_MESSAGES`）。
  - **声明式资源原语 `useAsyncResource` / `@tanstack/vue-query`**：
    - 统一托管 `data / status / error / isFetching`，内置请求去重、自动 `AbortController` 取消过期请求、SWR 缓存（切回页面瞬时渲染旧数据并静默刷新）与错误重试。

#### 框架 2：泛型订单集合与异步轮询引擎（`useOrderCollection<TOrder, TAction>`）
- **解决痛点**：`useAwardOrders` 与账号中心订单处理存在大量重复状态机与错误恢复代码，且当前不支持后端异步履约后的自动状态刷新。
- **核心设计**：
  - 泛型化封装列表拉取、单动作互斥锁 `busy`、原地更新 `replace()`、失败后静默补拉、统一 Toast 反馈。
  - 内置 **活跃态退避轮询器**：当列表中存在 `status === 'paid' || status === 'delivering'` 的订单时，按 `1.5s -> 2s -> 3s -> 5s` 自动轻量刷新并在页面不可见（`document.hidden`）时暂停，终态即停，无缝承接后端异步交付。

#### 框架 3：基础模态框与全局反馈基础设施（`BaseDialog.vue` + `useScrollLock` + `useToast`）
- **解决痛点**：`LoginDialog`、`SteamBindDialog`、`UnbindSteamDialog`、`AwardConfirmDialog` 4 个组件复制粘贴了 4 份 `<dialog>` 控制、滚动锁和样式；多个页面各自实现悬浮 Toast/Notice；且非引用计数滚动锁存在多弹窗互踩风险。
- **核心设计**：
  - **`useScrollLock()`**：模块级引用计数（`lockCount`），仅 `0 -> 1` 时锁 `body`，`1 -> 0` 时恢复原始 `overflow`，彻底移除 [AppShell.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/layout/AppShell.vue#L199) 依赖 `nextTick` 规避锁冲突的脆弱写法。
  - **`BaseDialog.vue`**：统一封装 `showModal()` 降级、ESC/Backdrop 关闭、`busy` 锁定、关闭按钮、焦点接管与关闭后自动还原焦点，以及 Graphite 统一面板样式。
  - **`useToast()`**：应用级悬浮提示容器挂在 `AppShell`，支持 `success / info / error` 队列、定时自动关闭与操作按钮（如「重试」）。

#### 框架 4：路由级功能开关与单一身份事实源（`FeatureGate` + `IdentitySingleSource`）
- **解决痛点**：消除 `AwardsRoute` 漏接 `community_rewards` 开关以及 `useCommunityAwards` 与 `useSteamBindingStore` 双源请求 `/steam/binding` 的问题。
- **核心设计**：
  - 在 `router/index.ts` 为受控路由声明 `meta: { featureKey: 'community_rewards' }`，由 `AppShell` 统一包一层 `FeatureGate.vue`（处理开关加载中、未开放、加载失败重试）。
  - 彻底删除 `useCommunityAwards.ts` 内独立的 `boundState`、`bindingAccount` 与 `resolveBinding()`，直接响应式消费 `useSteamBindingStore`；同时优化认证初始化：后端扩展 `GET /auth/me` 可选返回 `steam_account`（或新增 `GET /auth/bootstrap` 聚合返回 `user + steam_binding + features`），将冷启动 3 次串行/并发请求收敛为 **1 次请求**。

#### 框架 5：统一多级回退媒体组件与清单预加载（`SmartImage.vue` + `useScrollCue` 修复）
- **解决痛点**：`AwardArt`、`AwardProviderRow`、`SteamUserAvatar` 各自实现本地→远端→首字母回退逻辑，且存在 `iconVersion` 晚到导致重复加载图片的风险。
- **核心设计**：
  - 抽象 `SmartImage.vue`，接收有序回退源 `sources: string[]` + `fallbackText: string` + `ready?: boolean`（清单未就绪前延迟赋值 `src`，杜绝无版本号图片发一次、带版本号再发一次的双重请求）。
  - 升级 [useScrollCue.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useScrollCue.ts) 为 `watch(target, ...)` 响应式绑定，修复条件渲染/骨架屏切换后滚动提示失效的 Bug，作为全局滚动面板基础设施复用。

---

## 四、分阶段实施路线图与收益评估

为确保改动风险可控、快速见效，建议按 **P0（联调止血 & 立竿见影提速）→ P1（核心框架落地与并发解放）→ P2（架构演进与瘦身）** 三个阶段推进：

### 阶段一（P0 — 1～2 天）：联调止血 + 零风险快赢优化

| 编号 | 改造项 | 涉及文件 | 预期效果 |
| --- | --- | --- | --- |
| P0-1 | **打通 `community_rewards` 开关**：后端 `awards.py`（目录/offer/下单）挂 `require_feature("community_rewards")`；前端 `AwardsRoute.vue` 传入 `features.enabled('community_rewards')`；`http.ts` 补齐 403 中文文案。 | [awards.py](file:///e:/projects2/SteamNest/backend/app/routers/awards.py)、[AwardsRoute.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/awards/AwardsRoute.vue)、[http.ts](file:///e:/projects2/SteamNestFrontEnd/src/api/http.ts) | 彻底修复死开关安全隐患。 |
| P0-2 | **修复数据一致性**：① `DELETE /steam/binding` 同步取消未支付奖励订单；② `update_pricing()` 立即失效 `_showcase_cache`；③ 账号中心解绑后仍允许查看历史奖励订单。 | [steam.py](file:///e:/projects2/SteamNest/backend/app/routers/steam.py)、[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py)、[AccountCenterPage.vue](file:///e:/projects2/SteamNestFrontEnd/src/components/account/AccountCenterPage.vue) | 消除点数锁定泄漏与价格闪变。 |
| P0-3 | **SQLite 开启 WAL + `busy_timeout` + 补齐 `award_orders` 复合索引**。 | [database.py](file:///e:/projects2/SteamNest/backend/app/database.py)、[models.py](file:///e:/projects2/SteamNest/backend/app/models.py) | 消除写锁冲突，订单聚合查询进入索引覆盖。 |
| P0-4 | **消除首屏重复请求与无效回源**：① 删除 `useCommunityAwards` 内重复的 `fetchSteamBinding`；② `fetch_awards()` 增加 30 分钟缓存；③ `list_provider_accounts()` 按文件 `mtime` 缓存；④ `reserved_points` 合并为单条 `GROUP BY` SQL；⑤ `create_order` 仅刷新用户所选 1 个服务账号点数。 | [useCommunityAwards.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useCommunityAwards.ts)、[award_service.py](file:///e:/projects2/SteamNest/backend/app/award_service.py)、[award_orders.py](file:///e:/projects2/SteamNest/backend/app/award_orders.py) | 首屏少 1 次 API 请求；`offer` 和下单前上游调用减少 **50%～70%**。 |
| P0-5 | **路由懒加载 & 修复 `useScrollCue`**（`() => import(...)` 拆分游戏页；`watch(target)` 修复滚动提示）。 | [router/index.ts](file:///e:/projects2/SteamNestFrontEnd/src/router/index.ts)、[useScrollCue.ts](file:///e:/projects2/SteamNestFrontEnd/src/composables/useScrollCue.ts) | 非游戏首屏不再加载游戏模块代码。 |

### 阶段二（P1 — 3～5 天）：核心性能与基础框架落地

| 编号 | 框架/改造项 | 核心机制 | 预期效果 |
| --- | --- | --- | --- |
| P1-1 | **后端 `SteamHttpGateway`（`httpx` 连接池）+ 并发拉取服务账号点数** | 替换 `urllib` 短连接；`build_offer` / `showcase` 使用并发拉取多账号点数 + per-account Singleflight 刷新 token。 | 消除重复 TLS 握手；多服务账号延迟从 $O(N)$ 降至 $O(1)$，典型耗时从 3～8s 降至 **< 800ms**。 |
| P1-2 | **后端 `TieredCache`（L1 内存 + L2 Redis）** | 收编 6 套进程内缓存与 `feature_flags` / `token` 短期缓存，支持 SWR 与标签失效。 | 多进程部署成为可能；高频读接口 DB 压力下降 **80%+**。 |
| P1-3 | **拆解全局 `_lock` + 异步履约（`OrderEngine` + Kafka/后台 Worker）** | 改为按 `provider_steam_id` / `order_id` 分段锁，锁外执行所有外部 HTTP；下单/支付立即返回，后台交付 + 前端 `useOrderCollection` 自动退避轮询。 | 下单/支付接口 RT 从 10～60s 降至 **< 300ms**；全站并发吞吐从 `1` 提升至 **10×+**；彻底消除线程池耗尽与网关超时风险。 |
| P1-4 | **后端 `AsyncMediaPipeline`（改造 `avatar_store.py`）** | 内存镜像 + 防抖刷盘 + 异步下载头像，移除请求关键路径的磁盘读写与图片拉取。 | `offer` / `showcase` 彻底零磁盘读与零图片下载阻塞。 |
| P1-5 | **前端 `HttpInterceptor` + `createAsyncResource` + `BaseDialog`/`useScrollLock`/`useToast`** | 集中 401 处理与 Token 注入；抽离弹窗与消息基础设施；新增 `GET /auth/me` 带绑定态或 `/auth/bootstrap` 合并冷启动请求。 | 削减前端 40%+ 样板代码；首屏串行瀑布减少 1～2 个 RTT。 |

### 阶段三（P2 — 按需演进）：契约标准化与长期扩展

1. **结构化错误码协议**：后端逐步输出 `code + params`，前端用模板渲染取代 200 行英文全句字典，让部分交付/失败重试原因清晰可读。
2. **精简 `element-plus` 依赖**：评估非游戏与全局入口是否可彻底移除 `element-plus`（或按需下沉到仅使用它的局部组件），进一步压缩首屏 Bundle。
3. **非游戏模式按需启停后台维护任务**：[main.py](file:///e:/projects2/SteamNest/backend/app/main.py) 根据配置/开关决定是否高频轮询游戏相关维护循环，降低空转开销；并将 `award_orders` 超时过期扫描纳入统一的定时任务调度器。
4. **可观测性补齐**：在 `SteamHttpGateway` 与 FastAPI 中间件记录每接口 P50/P95/P99 与上游 Steam 耗时占比，建立优化前后的量化基线。

---

## 五、已落地框架沉淀与改造索引（快速导览，减少代码读取）

> 后续开发与联调只需优先阅读 **后端 `app/framework/`** 与 **前端 `src/framework/`** 两个目录即可掌握核心基础设施，无需再逐个业务文件翻找重复样板。

### 5.1 后端框架层（`SteamNest/backend/app/framework/`）

| 模块 | 职责与核心原语 | 已接入的业务模块 |
| --- | --- | --- |
| [cache.py](file:///e:/projects2/SteamNest/backend/app/framework/cache.py) | `TieredCache`（L1 内存 + L2 Redis）、`Singleflight` 并发合并、SWR 后台单飞刷新、Tag 标签即时失效 | `features.py`、`award_service.py`（Token / 点数 / `GetReactionConfig`）、`award_orders.py`（公开目录 SWR / 资料 / 对账节流）、`framework/auth.py` |
| [locks.py](file:///e:/projects2/SteamNest/backend/app/framework/locks.py) | `StripedLock` 分段重入锁（支持无死锁多键有序加锁 `acquire_many`） | `award_orders.py`（替代全局大锁，按 `user`/`provider`/`order` 隔离，锁外执行全部 Steam HTTP） |
| [http_client.py](file:///e:/projects2/SteamNest/backend/app/framework/http_client.py) | `HttpGateway` 线程安全 Keep-Alive 长连接池（零外部依赖，兼容 gzip 与 `CookieJar` 重定向） | `steam_service.py`（全链路复用长连接池）、`framework/media.py`、`main.py` 退出清理 |
| [auth.py](file:///e:/projects2/SteamNest/backend/app/framework/auth.py) | 泛型 `TokenAuthService`（单活 Token upsert + 单条 `JOIN` + L1 缓存 + 登出/重登即时失效） | `dependencies.py`、`routers/auth.py`（`/auth/me` 顺带返回 `steam_account`）、`routers/admin_console.py` |
| [contracts.py](file:///e:/projects2/SteamNest/backend/app/framework/contracts.py) | `UtcDatetime`、`AppError`（结构化 `code` + `params`）、`register_exception_handlers`、`verify_payment_callback_secret` | `schemas.py`（消除 7 处重复 `_assume_utc`）、`steam_service.py`、`routers/awards.py`、`main.py` |
| [media.py](file:///e:/projects2/SteamNest/backend/app/framework/media.py) | `AsyncMediaPipeline`（内存镜像 O(1) 读 + 防抖原子刷盘 + 后台去重下载队列） | `avatar_store.py`（从 316 行精简至 82 行，主链路零磁盘读/零图片下载阻塞） |
| [metrics.py](file:///e:/projects2/SteamNest/backend/app/framework/metrics.py) | `MetricsRegistry` + `MetricsMiddleware`（按路由模板滑动窗口统计 P50/P95/P99、上游 Steam 耗时占比、注入 `Server-Timing` 与 `X-Process-Time-Ms`） | `main.py`、`framework/http_client.py`、`routers/system.py`（`GET /system/metrics`） |

**已同步完成的 P0/P1/P2 联调与性能修复**：
- `routers/awards.py` 接入 `require_feature("community_rewards")`（保护目录/报价/下单，保留历史订单查询与履约），新增轻量主键查询 `GET /steam/awards/orders/{order_id}`。
- `routers/steam.py` 解绑时调用 `award_orders.cancel_pending_orders_for_user()`，立即释放占用点数。
- `award_orders.py` + `worker.py`：`update_pricing()` 立即按标签失效公开目录；`reserved_points_map()` 合并为单条 `GROUP BY`；多服务账号点数并行拉取；`create_order` 仅刷新所选单账号点数；免费下单/支付/重试通过 `delivering` 跨进程原子领单 + Kafka `award_order.delivery_requested` / 本地有界线程池异步履约（下单 RT < 10ms，锁外执行全部 Steam HTTP），并由维护任务统一执行超时取消与滞留订单补偿。
- `friend_requests.py` + `game_orders.py`：非游戏模式（`game_shop` 关闭且无存量游戏订单）下跳过服务账号好友同步与游戏履约扫描，维护循环自动降频至 ≥300s。
- `database.py` + `models.py`：SQLite 开启 `WAL` + `synchronous=NORMAL` + `busy_timeout=5000`，补齐 `award_orders` 4 个高频复合索引。

### 5.2 前端框架层（`SteamNestFrontEnd/src/framework/`）

| 模块 | 职责与核心原语 | 已接入的业务模块 |
| --- | --- | --- |
| [useAsyncResource.ts](file:///e:/projects2/SteamNestFrontEnd/src/framework/useAsyncResource.ts) | 声明式异步资源原语（并发去重、世代号防竞态、`AbortController`、卸载保护） | `stores/features.ts` |
| [useOrderCollection.ts](file:///e:/projects2/SteamNestFrontEnd/src/framework/useOrderCollection.ts) | 泛型订单列表 + 单动作互斥 + 失败补拉 + 活跃态退避轮询 | `composables/useAwardOrders.ts`（163 行精简至 37 行） |
| [BaseDialog.vue](file:///e:/projects2/SteamNestFrontEnd/src/framework/BaseDialog.vue) + [useScrollLock.ts](file:///e:/projects2/SteamNestFrontEnd/src/framework/useScrollLock.ts) | 统一原生 `<dialog>` 外壳 + 引用计数页面滚动锁 | `LoginDialog.vue`、`SteamBindDialog.vue`、`UnbindSteamDialog.vue`、`AwardConfirmDialog.vue` |
| [SmartImage.vue](file:///e:/projects2/SteamNestFrontEnd/src/framework/SmartImage.vue) | 多级回退图片 + 清单就绪门控（消除双次图标请求）+ 首字母占位 | `SteamUserAvatar.vue`、`AwardArt.vue`、`AwardProviderRow.vue` |
| [FeatureGate.vue](file:///e:/projects2/SteamNestFrontEnd/src/framework/FeatureGate.vue) | 路由/页面级功能开关守卫（加载/关闭/失败重试） | `AwardsRoute.vue`（打通 `community_rewards` 开关） |
| [useToast.ts](file:///e:/projects2/SteamNestFrontEnd/src/framework/useToast.ts) + [ToastHost.vue](file:///e:/projects2/SteamNestFrontEnd/src/framework/ToastHost.vue) | 全局轻提示基础设施 | `AppShell.vue`、`AccountCenterPage.vue` |

**已同步完成的前端联调与性能修复**：
- `stores/auth.ts` 直接消费 `/auth/me` 返回的 `steam_account` 水合 `steamBinding`，消除冷启动串行 `GET /steam/binding`。
- `composables/useCommunityAwards.ts` 移除重复 `fetchSteamBinding`，统一复用 `useSteamBindingStore`；点选派生状态（`awardStates` / `selectableCount` / `addableCount` / `selectedSummary`）合并为单次遍历与 O(1) Map 查找；新增异步订单退避轮询并联动 `AwardConfirmDialog.vue` 实时状态展示；`stores/awardAssets.ts` 合并并发 `refreshAvatars()`。
- `composables/useAwardOrders.ts` + `AwardOrderItem.vue` + `AccountCenterPage.vue`：完整承接 `paid` / `delivering` 异步履约状态展示与退避轮询。
- `api/http.ts` 支持 `configureHttp` 自动注入 Token，补齐 `community_rewards` 403、`delivery_in_progress` 409 与动态交付失败中文解析。
- `App.vue` + `vite.config.ts` + `package.json` + `styles/index.css`：彻底移除全局未使用的 `element-plus`、`@element-plus/icons-vue` 与 `unplugin-auto-import` / `unplugin-vue-components`；构建模块数 **1735 → 161（-90.7%）**，构建耗时 **495ms → 313ms**，入口包 `index.js` **121.60 → 113.85 kB**、`index.css` **59.36 → 51.47 kB**。
- `router/index.ts` 与 `AccountCenterPage.vue` 路由/游戏订单面板按需懒加载；`AccountCenterPage.vue` 解绑后仍保留历史奖励订单查看；`useScrollCue.ts` 改为响应式 `watch(target)` 修复骨架屏切换漏绑监听。

### 5.3 待按需继续推进项（后续阶段）
- **结构化错误码全面切换**：后端已预置 `AppError(code, params)`，前端当前兼容静态字典与动态正则翻译；后续可逐步切换为纯结构化 `code + params` 模板渲染，彻底淘汰英文全句映射表。
