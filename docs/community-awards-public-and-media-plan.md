# 社区荣誉：公开浏览与图标本地化方案

> 状态：设计稿，暂不实现。
> 关联：`docs/design-rules-copy-density.md`。
> 目标：未登录也能看懂“有什么、多少钱、谁提供服务”；提交时才引导登录/绑定；荣誉图标改为本地托管，不再依赖 Steam CDN。

## 0. 结论摘要

1. **访问模型**：社区荣誉页从“登录 + 绑定后才能看”改为“公开目录 + 结算守卫”。目录、点数价格、服务账号默认展示；只有创建订单、支付这两个动作需要登录 + 绑定 Steam。
2. **交互原则**：不在页面加载时弹登录。用户点击“送出/支付”时才判断身份：未登录 → 登录；已登录未绑定 → 绑定；已绑定 → 继续。登录用遮罩 + 居中卡片，不替换原页面；登录/绑定成功后恢复刚才的意图。
3. **数据契约**：建议后端新增公开目录接口 `GET /steam/awards/catalog`，个人化接口 `/steam/awards/offer` 保持登录态。前端用“公开展示层 + 个人化覆盖层”组合渲染。
4. **媒体托管**：新增独立静态目录，按 `still/`、`animated/`、`avatars/providers/` 存放；同步脚本从 Steam CDN 拉取荣誉图标和服务账号头像，用 ETag/Last-Modified 做 304 跳过、用 `sha256` 决定是否替换；Nginx 用 `/awards-media/` 映射该目录；用内容哈希版本和 `current.json` 管理浏览器缓存与回滚。

## 1. 现状与问题

当前实现的关键路径：

- `CommunityAwardsPage.vue` 挂载后调用 `initialize()`。
- `useCommunityAwards.initialize()` 在无 Token 时直接 `emit('require-auth')`；`App.vue` 因此用 `LoginCard` 替换整页。
- 有 Token 时先 `GET /steam/binding`；未绑定则整页显示“绑定后才能接收社区荣誉”，不展示目录。
- `canQuery` 要求 `enabled && boundState === true && token`。
- `refreshOffer()` 调用 `GET /steam/awards/offer`，该接口当前需要登录且需要绑定。
- `utils/awards.ts` 的 `AWARD_IMAGE_BASE` 指向 `store.steampowered.com`。

结果：

- 未登录、未绑定用户看不到荣誉目录、价格和服务账号，无法判断这个功能值不值得登录。
- 页面把“浏览”和“交易”绑在同一道门槛上，登录成本前置。
- 荣誉图标每次从外部 CDN 加载，受网络、缓存、可用性影响；也无法统一做本地缓存和版本管理。

## 2. 访问模型重构

### 2.1 目标状态

| 能力 | 未登录 | 已登录未绑定 | 已登录已绑定 |
| --- | --- | --- | --- |
| 查看荣誉目录 | 可见 | 可见 | 可见 |
| 查看点数价格 / 费率 | 可见 | 可见 | 可见 |
| 查看服务账号列表 | 可见 | 可见 | 可见 |
| 本地选择荣誉 | 可以 | 可以 | 可以 |
| 查看“已获得”标记 | 不显示 | 不显示 | 显示 |
| 查看收礼账号 | 不显示（引导登录） | 不显示（引导绑定） | 显示 |
| 创建订单 / 送出 | 禁用，点击登录 | 禁用，点击绑定 | 可用 |
| 支付订单 | 不显示 / 点击登录 | 不显示 / 点击绑定 | 可用 |
| 查看我的订单 | 锁定条 | 锁定条 | 正常加载 |

“禁用”指视觉上锁定、不发起业务请求；点击仍然有反馈，引导到登录或绑定。不要使用原生 `disabled`，否则点击事件不会触发。

### 2.2 页面状态矩阵

| 页面状态 | 目录 / 价格 / 服务账号 | 选择 | 主按钮 | 订单区 | 目标条 |
| --- | --- | --- | --- | --- | --- |
| 公开数据加载中 | 骨架屏 | 不可用 | 隐藏或置灰 | 隐藏 | 占位 |
| 公开数据失败 | 错误 + 重试 | 不可用 | 隐藏 | 隐藏 | 占位 |
| 未登录 | 可见 | 可选 | “登录后送出” → `require-auth` | “登录后查看订单” | 匿名提示 + 登录 |
| 已登录未绑定 | 可见（无已获得） | 可选 | “绑定 Steam 后送出” → `bind-steam` | “绑定后查看订单” | 未绑定提示 + 去绑定 |
| 已登录已绑定 | 可见（含已获得） | 可选 | 按选择/点数/服务账号启用 | 正常加载 | 当前收礼账号 |
| 功能关闭 | “社区荣誉暂未开放” | — | — | — | — |

### 2.3 交互细节

**不在挂载时弹登录。** 页面先加载公开目录；登录卡只在用户点击受保护动作时出现。这样未登录用户可以先浏览、比较价格、选择荣誉。

**登录用遮罩 + 居中卡片，不替换页面。**

- 页面始终挂载：登录时不销毁目录、不清空已选荣誉、不改变滚动位置。
- 用原生 `<dialog>` + `showModal()` 承载登录卡，复用 `AwardConfirmDialog` 的焦点管理方式：打开时聚焦用户名，`Esc` 关闭，关闭后焦点回到触发按钮。
- `<dialog>` 本身透明、无边框，只负责顶层渲染和焦点陷阱；`::backdrop` 提供遮罩（沿用 `rgba(0, 0, 0, 0.62)`），`LoginCard` 保持默认的浮起卡片样式并居中。
- 遮罩点击、`Esc`、右上角关闭按钮都可以关闭；关闭只代表放弃本次登录，用户仍可继续浏览。
- 打开时锁定 `body` 滚动，关闭时恢复；移动端宽度 `min(440px, calc(100vw - 32px))`，高度超出时卡片内部滚动。
- 登录失败留在遮罩内显示错误；登录成功由宿主关闭遮罩，再调用页面的 `resumeAfterAuth()`。
- 注册仍复用 `LoginCard` 的 Tab，不另开一个弹层；注册成功后的行为沿用 `LoginCard` 现有契约。
- 绑定 Steam 如果走外部跳转，跳转前把 `pendingCheckout` 和已选 `reactionid` 写入 `sessionStorage`，回站后恢复，避免遮罩关闭后意图丢失。

**主按钮分两层判断。**

- 数据有效性：是否选了荣誉、是否选了服务账号、服务账号是否可用、点数是否足够。无效时使用原生 `disabled`，文案说明原因（“请选择荣誉”“点数不足”）。
- 身份有效性：是否登录、是否绑定 Steam。缺失时按钮保持可点击，使用锁定态样式，文案直接写后果：“登录后送出”“绑定 Steam 后送出”。

这里不要用 `aria-disabled="true"` 加点击拦截。按钮实际会执行“去登录”这个动作，它不是一个禁用按钮。对读屏用户，直接读“登录后送出”比读“禁用按钮”更准确。

**登录 / 绑定成功后恢复意图。**

- 点击“登录后送出”时记录 `pendingCheckout = true`，并 emit `require-auth`。
- 宿主完成登录后调用页面的 `resumeAfterAuth()`：
  1. 重新读取绑定状态；
  2. 已绑定则拉取个人化 offer；
  3. 若 `pendingCheckout` 且当前选择仍有效，打开确认弹层；
  4. 未绑定则 emit `bind-steam`，保留 `pendingCheckout`。
- 绑定成功后宿主再次调用 `resumeAfterAuth()`，走第 3 步。
- 用户只是登录、没有点过送出，则停留在页面，不自动弹确认。

**登出或 401 时降级，不整页清空。**

- 清空 `target`、`orders`、`obtained`，保留公开目录和当前选择。
- 页面回到“未登录”状态，显示一条轻量提示“登录状态已失效”。
- 不立即弹登录；用户再次点击送出/支付时再引导。
- 这比当前 `handleUnauthorized()` 直接 `emit('require-auth')` 更平滑，也避免目录闪空。

**订单区按身份锁定。**

- 未登录：显示“登录后查看订单”，不请求 `/steam/awards/orders`。
- 已登录未绑定：显示“绑定 Steam 后查看订单”，不请求。
- 已绑定：正常加载。
- 支付按钮同样走身份守卫；订单列表本身不包含敏感数据时也可以继续展示，但当前接口需要登录，按锁定处理更简单。

**公开视图不伪造个人化信息。**

- “已获得”一律不显示，不用假数据占位。
- 收礼账号不显示，用“登录后查看收礼账号”的引导条代替。
- 服务账号的 `target_is_provider` 依赖收礼账号，公开视图无法判断；公开接口返回服务端全局可用性，绑定后由个人化 offer 覆盖。
- `reserved_points` 不在公开接口返回；公开视图只显示 `available_points`。

### 2.4 前端改动点

**类型层 `src/types/awards.ts`。**

新增公开展示类型，避免把公开数据硬塞进 `AwardOffer`：

```ts
export interface PublicAwardProvider {
  steam_id: string
  nickname: string | null
  avatar_url: string | null
  points: number | null
  available_points: number | null
  selectable: boolean
  reason: ProviderReason
  // 不包含 reserved_points
}

export interface AwardShowcase {
  product_key: string
  pricing: AwardPricing
  award_catalog: Award[]
  providers: PublicAwardProvider[]
  updated_at: string
}

export type AwardAccessState = 'anonymous' | 'unbound' | 'ready'
```

**API 层 `src/api/awards.ts`。**

```ts
export function fetchAwardShowcase(): Promise<AwardShowcase> {
  return apiRequest<AwardShowcase>('/steam/awards/catalog')
}
```

现有 `fetchAwardOffer`、`fetchAwardOrders`、订单动作保持需要 Token。

**组合层 `useCommunityAwards.ts`。**

- 新增 `showcase`、`showcaseLoading`、`showcaseError`。
- `initialize()` 改为：先 `loadShowcase()`，不因无 Token 退出；有 Token 时并行 `resolveBinding()`，绑定成功后再拉 offer。
- 新增 `accessState`：`anonymous` / `unbound` / `ready`。
- `canQuery` 拆成 `showcaseReady` 与 `personalReady`；公开视图不再依赖绑定。
- 新增 `pendingCheckout`、`guardCheckout()`、`resumeAfterAuth()`。
- `canContinue` 拆成 `selectionValid`（数据）与 `identityReady`（身份）；主按钮状态由两者组合。
- `handleUnauthorized()` 改为 `degradeToAnonymous()`：清个人状态、保留公开目录、显示提示。
- 选择集在公开目录与个人 offer 之间做交集映射：公开时全选可用项；登录后剔除 `obtained`；登出后回到公开可用项。

**页面层 `CommunityAwardsPage.vue`。**

- 删除“未登录整页”“未绑定整页”两个分支。
- 始终渲染目录与结算栏；目标条根据 `accessState` 切换三态。
- 主按钮传入身份状态，文案由页面计算。
- 订单区增加锁定态。
- 保留 `@require-auth`、`@bind-steam`、`rebind` 事件契约；新增 `resumeAfterAuth()` 到 `defineExpose`。

**子组件契约调整。**

公开模式没有 `AwardOffer`，需要把“价格”和“服务账号”从 offer 里解耦：

- 抽 `AwardPricingView`（`free_mode`、`currency`、`price_cents_per_1000_points`），由页面从 `showcase` 或 `offer` 归一化后传给 `AwardsSettlePanel`。
- `AwardProviderRow` 的 `reserved_points` 改为可选；tooltip 只在个人化模式展示“已占用点数”。
- `AwardsTargetBar` 增加 `mode: 'anonymous' | 'unbound' | 'ready'`；匿名/未绑定不渲染头像、Steam ID 和剩余数量。
- `AwardCard` 的 `obtained` 在公开模式恒为 `false`，不显示“已获得”徽标。
- 页面统一计算 `providers = offer?.providers ?? showcase?.providers ?? []`，避免两套列表分别渲染。

**登录遮罩组件 `src/components/auth/LoginDialog.vue`。**

新增一个薄封装，不把登录逻辑塞进社区荣誉页：

- Props：`open`、`initialTab`、`allowRegister`。
- Emits：`close`、`success(session)`、`registered(username)`。
- 内部：原生 `<dialog>` + `showModal()`，透明外壳，内容为 `<LoginCard />`；`::backdrop` 作为遮罩。
- 负责：打开时聚焦用户名、关闭时归还焦点、`Esc` / 遮罩点击关闭、`body` 滚动锁定、移动端宽度与内部滚动。
- 不负责：登录请求、Token 持久化。这些仍由 `LoginCard` + `auth` store 完成。
- 宿主（预览用 `App.vue`，真实大厅同理）只挂一个 `LoginDialog` 实例，`require-auth` 时设 `open = true`。

**宿主 `App.vue`（预览宿主）。**

- 不再用 `v-if` 把页面替换成 `LoginCard`；页面始终渲染。
- 保留一个 `LoginDialog`，`require-auth` 时打开；关闭时把焦点还给触发“登录后送出”的按钮。
- 登录成功后关闭 `LoginDialog`，调用页面 `resumeAfterAuth()`。
- 绑定流程由宿主负责；绑定成功后更新 `bound` / `steamAccount`，调用 `resumeAfterAuth()`。
- 这只是预览宿主，真实大厅按同样契约接入；社区荣誉组件本身不依赖登录 UI 的呈现方式。

**工具层 `utils/awards.ts`。**

- 价格、点数、日期格式化保留。
- 新增 `checkoutLabel(access, selection)` 之类的纯函数，集中管理按钮文案，避免模板里散落判断。
- 图片地址改造见第 3 节。

### 2.5 后端契约

#### 方案 A（推荐）：新增公开目录接口

```http
GET /steam/awards/catalog
```

响应只包含公开信息：

```json
{
  "product_key": "community_awards",
  "pricing": {
    "product_key": "community_awards",
    "free_mode": false,
    "currency": "CNY",
    "price_cents_per_1000_points": 100,
    "updated_at": "2026-11-25T00:00:00Z"
  },
  "award_catalog": [
    { "reactionid": "123", "title": "某荣誉", "points_cost": 500 }
  ],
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
  "updated_at": "2026-11-25T00:00:00Z"
}
```

约束：

- 不返回 `target`、`obtained_reactionids`、`orders`、`reserved_points`。
- 服务账号的 `reason` 只表达服务端全局状态（`ok`、`cookie_expired`、`points_unavailable`）；`target_is_provider` 在绑定后由 offer 返回。
- **目录要有服务端快照兜底**：服务账号 Cookie 失效或 Steam 点数商店不可用时，返回最近一次成功读取的目录（带 `updated_at`，可选 `stale: true`），而不是让公开页整页 503。否则未登录用户看到的不是“暂不可用”，而是空白页。
- `Cache-Control: public, max-age=30` 或 `60`；带 `ETag`。服务账号点数变化频繁时取 30 秒。
- 按 IP 限流，避免被用来批量抓取服务账号库存。
- 公开接口不依赖登录态，方便 Nginx/CDN 缓存。

个人化接口保持不变：

```http
GET  /steam/awards/offer     # 需要登录 + 绑定
GET  /steam/awards/orders    # 需要登录 + 绑定
POST /steam/awards/orders    # 需要登录 + 绑定
POST /steam/awards/orders/{id}/pay
POST /steam/awards/orders/{id}/cancel
POST /steam/awards/orders/{id}/retry
```

前端守卫只是体验层，**服务端仍必须校验登录、绑定、点数、订单状态**。不能因为前端允许匿名浏览就放宽下单接口。

#### 方案 B（最小改动，未采用）

无 Token 时返回公开结构，`target` 为 `null`、`obtained_reactionids` 为空；有 Token 时返回完整结构。

优点：后端只改一个接口的依赖注入。缺点：公开数据与个人数据混在同一响应，缓存策略复杂，容易误把个人字段缓存出去。已确认采用方案 A；B 仅作为后端排期紧张时的备选记录。

#### 服务账号点数的公开程度（已确认）

已确认公开 `available_points` 的精确值，因为用户需要它判断能否下单；不公开 `reserved_points`。如果以后运营认为库存敏感，再改为公开区间：

```json
{ "points_bucket": "充足" }  // 或 "不足"
```

但区间会让用户无法计算差额，结算体验变差；当前按精确值设计。

### 2.6 异常与边界

| 场景 | 行为 |
| --- | --- |
| 公开目录 5xx / 超时 | 目录区显示错误 + 重试；不弹登录；目标条占位 |
| 公开目录成功、个人 offer 失败 | 继续展示公开目录；隐藏“已获得”；目标条显示已绑定；个人化区域给一次重试 |
| 绑定状态查询失败（网络） | 保留公开目录；访问态暂按 `unbound` 处理；主按钮“重试绑定状态”或“绑定 Steam 后送出” |
| 浏览中 Token 过期（401） | 降级为匿名；保留目录与选择；轻提示；不自动弹登录 |
| 登录成功但绑定失败 | 回到 `unbound`；保留 `pendingCheckout`；提示绑定失败原因 |
| 绑定成功但 offer 拉取失败 | 保持 `ready` 但 offer 为空；显示重试；不自动打开确认 |
| 公开接口返回空服务账号 | 结算栏显示“暂无可用服务账号”；主按钮禁用；不引导登录（登录也解决不了） |
| 功能开关关闭 | 整页“暂未开放”；不请求公开接口 |

## 3. 荣誉图标与服务头像本地化

### 3.1 范围

**纳入本地化：**

- 社区荣誉图标：`reactionid` 对应的 `still` 与 `animated` 两张 PNG。
- 服务账号头像：`providers[].avatar_url` 对应的头像，按 `steam_id` 缓存。服务账号数量少、列表稳定，适合预同步。

**不纳入：** 收礼账号头像。它是当前登录用户自己的 Steam 资料图，按用户变化，无法在构建/定时任务里预同步。暂时继续使用 Steam CDN + 首字母占位；若以后要求完全去外部依赖，再做按需代理缓存。

源地址：

```text
https://store.steampowered.com/public/images/loyalty/reactions/still/{reactionid}.png
https://store.steampowered.com/public/images/loyalty/reactions/animated/{reactionid}.png
服务账号头像：以公开目录接口返回的 avatar_url 为准（通常是 avatars.steamstatic.com）
```

服务账号头像不硬编码域名，直接从 `/steam/awards/catalog` 的 `avatar_url` 拉取，避免 Steam 换域名后同步脚本失效。

### 3.2 目录与 URL

服务器目录：

```text
/srv/steamnest/awards-media/
  releases/
    2026-11-25T02-00-00Z/
      manifest.json
      still/
        123.png
        ...
      animated/
        123.png
        ...
      avatars/
        providers/
          7656119...-ab12cd34.jpg
          ...
  current -> releases/2026-11-25T02-00-00Z
  current.json
```

对外 URL：

```text
https://<host>/awards-media/still/{reactionid}.png?v={icon_version}
https://<host>/awards-media/animated/{reactionid}.png?v={icon_version}
https://<host>/awards-media/avatars/providers/{steam_id}-{hash}.{ext}
https://<host>/awards-media/current.json
```

服务账号头像用内容哈希命名，文件内容变了文件名就变，因此不需要再带 `?v=`，可以直接长缓存。荣誉图标保留稳定文件名 + `?v=icon_version`，避免每次同步都改文件名导致引用方需要重新映射。

`current.json` 同时提供图标版本和服务头像映射：

```json
{
  "icon_version": "a1b2c3d4e5f6",
  "avatar_version": "9f8e7d6c5b4a",
  "generated_at": "2026-11-25T02:00:00Z",
  "count": 42,
  "providers": {
    "7656119...": "avatars/providers/7656119...-ab12cd34.jpg"
  }
}
```

图标版本和头像版本分开，原因是两者更新频率不同：换一张服务账号头像不应该让所有荣誉图标的 URL 变化、把用户缓存全部作废。

release 目录名可以用时间戳保证唯一（例如 `2026-11-25T02-00-00Z/`），但它不是对外版本号；对外版本号是 manifest 里的内容哈希 `icon_version` / `avatar_version`。

选择 `/awards-media/` 而不是 `/awards/`，避免与后端 API `/steam/awards/*` 在日志、代理规则和排查时混淆。

### 3.3 同步脚本

建议新增 `scripts/awards/sync-images.mjs`，Node 运行，不引入重型依赖。

输入：

- `--catalog-url http://127.0.0.1:8000/steam/awards/catalog`：从公开目录接口取 `reactionid` 列表和服务账号 `avatar_url`，作为唯一事实来源。
- 或 `--catalog-file ./tmp/catalog.json`：离线导出，适合后端未就绪或 CI。
- `--out /srv/steamnest/awards-media`：媒体根目录。
- `--concurrency 4`、`--timeout 15000`、`--retries 3`。
- `--force`：忽略本地 HTTP 元数据做全量校验/下载；哈希相同仍然不替换。
- `--skip-avatars`：只同步荣誉图标，服务头像沿用上一版。
- `--prune`：清理目录里已不存在的 `reactionid` 和过期头像；默认 dry-run。
- `--keep 3`：保留最近 3 个 release。
- `--dry-run`：只打印差异，不写文件。

流程：

1. 获取目录，校验 `reactionid` / `steam_id` 只含 `[A-Za-z0-9_-]`，拒绝路径分隔符。
2. 读取 `state.json`（上次保存的 HTTP 元数据）和 `current/manifest.json`（上次发布的内容事实），分别对图标和服务头像做 diff。
3. 对每个资源发条件请求，按“元数据 + 内容哈希”决定是否替换，见下表。
4. 只有需要替换时才下载完整内容，并校验：
   - 荣誉图标：PNG 签名 `89 50 4E 47 0D 0A 1A 0A`，`Content-Type: image/png`，1 KB–2 MB，宽高 16–512 px；
   - 服务头像：只接受 JPEG / PNG / WebP，拒绝 SVG、HTML、压缩包；1 KB–2 MB，宽高 16–512 px；
   - 两类都拒绝空文件和异常尺寸。
5. 计算 `sha256`、字节数、宽高、内容类型，写入新 manifest；把最新的 ETag / Last-Modified 写入 `state.json`。
6. 由内容哈希推导 `icon_version` / `avatar_version`。内容没变则版本不变。
7. 内容没有任何变化 → 不生成新 release，不切换 `current`，只更新 `state.json`，退出 0。
8. 有变化 → 生成新 release 目录；未变化的图标用硬链接或复制复用；服务头像用 `{steam_id}-{hash}.{ext}` 内容寻址，新头像写新文件；原子切换 `current`，再更新 `current.json`。
9. 失败处理：
   - `still` 是必需资源。任一 `still` 失败且没有旧版本可复用 → 中止发布，保留 `current`，退出码非 0。
   - `animated` 是增强资源。失败时保留 `still`，manifest 标记 `animated_missing: true`，前端回退到静态图。
   - 服务头像失败不阻断图标发布；前端回退到 `provider.avatar_url`（远端）再回退到首字母。同步报告记录失败项。
   - 网络错误按 `--retries` 退避重试；重试仍失败则保留旧文件，不替换。
   - 任何失败都写入 `sync-report-<timestamp>.json`，不静默。
10. 清理：`--prune` 时把移除的 `reactionid` 移到 `trash/<date>/`；同一 `steam_id` 只保留当前和上一版头像；旧 release 保留 `--keep` 个。

#### 增量判断：元数据负责“跳过”，哈希负责“是否替换”

| 本地状态 | 请求 | 远端结果 | 处理 | 是否替换文件 |
| --- | --- | --- | --- | --- |
| 没有记录或文件缺失 | GET | 200 | 校验、保存 | 是 |
| 本地文件在，但哈希与 manifest 不一致 | GET | 200 | 视为损坏，强制下载 | 是 |
| 有 ETag / Last-Modified 且本地文件校验通过 | 条件 GET | 304 | 只更新 `checked_at` | 否 |
| 有记录，但服务器忽略条件请求 | GET | 200，哈希相同 | 丢弃临时文件，更新元数据 | 否 |
| 条件 GET 返回 200，哈希不同 | GET | 200，校验通过 | 写入新文件 | 是 |
| 远端 404 | GET | 404 | 图标 `still` 失败；头像标记缺失 | 否，保留旧文件 |
| 网络错误 / 超时 | 重试 | 仍失败 | 保留旧文件，报告 | 否 |

关键点：

- **HTTP 元数据只是快速跳过信号，内容哈希才是事实来源。** ETag / Last-Modified 不变时可以直接 304，省掉下载；元数据变了不代表内容一定变了，仍然要下载后比对 `sha256`。只有哈希不同才替换文件。
- 信任 304 之前，先确认本地文件存在且与当前 manifest 的 `sha256` 一致。文件被误删、被截断或 release 回滚过，都强制重新下载，不能因为元数据没变就跳过。
- 这样 CDN 仅仅换了 ETag、改了 `Last-Modified`、或者换了图片托管域名，都不会造成本地文件无意义替换、版本号抖动和浏览器缓存失效。
- 请求头带 `Accept-Encoding: identity`，避免 CDN 因压缩编码不同导致同一张图哈希不同。
- 请求头带 `Cache-Control: no-cache`，保证中间缓存不会直接返回旧响应而跳过 revalidate。
- 跟随重定向，把最终 URL 记到 `state.json.final_url`；条件请求发到最终 URL。重定向本身不触发替换。
- 优先用条件 GET，不先发 HEAD。304 通常没有响应体，成本和 HEAD 接近，还能直接拿到完整验证器；部分 CDN 的 HEAD 不返回 ETag，反而多一次请求。
- 弱 ETag（`W/"..."`）可以正常使用；`Last-Modified` 精度只到秒，不作为唯一依据。
- 如果 CDN 完全不支持条件请求、总是返回 200，方案仍然正确，只是每次都要下载并算哈希；图片体积小，成本可接受。
- 建议每月跑一次 `--force` 全量校验，防止 CDN 错误返回 304 或本地文件悄悄损坏；`--force` 仍然会在哈希相同时跳过替换。
- `state.json` 是缓存，不是事实来源。回滚或状态丢失时，以 `current/manifest.json` + 本地文件哈希为准，不要盲信 state。
- 同步脚本用 `.sync.lock` 防止并发运行；`state.json` 先写临时文件再原子重命名，避免半写状态。

#### 状态文件与发布清单

`state.json` 放在 release 之外，可覆盖写入，保存“上次见到的 HTTP 元数据”：

```json
{
  "schema": 1,
  "assets": {
    "icon:123:still": {
      "url": "https://store.steampowered.com/.../still/123.png",
      "final_url": "https://...",
      "etag": "\"...\"",
      "last_modified": "Tue, 25 Nov 2026 02:00:00 GMT",
      "content_length": 4821,
      "sha256": "...",
      "checked_at": "2026-11-25T02:00:00Z",
      "fetched_at": "2026-11-25T02:00:00Z",
      "status": "not_modified"
    },
    "provider:7656119...": {
      "url": "https://avatars.steamstatic.com/...jpg",
      "sha256": "...",
      "checked_at": "2026-11-25T02:00:00Z",
      "status": "replaced"
    }
  }
}
```

`manifest.json` 放在 release 内，只记录内容事实，保持不可变：

```json
{
  "schema": 1,
  "icon_version": "a1b2c3d4e5f6",
  "avatar_version": "9f8e7d6c5b4a",
  "generated_at": "2026-11-25T02:00:00Z",
  "source": "steam-store",
  "count": 42,
  "items": {
    "123": {
      "still": {
        "path": "still/123.png",
        "sha256": "...",
        "bytes": 4821,
        "width": 64,
        "height": 64,
        "source_url": "https://store.steampowered.com/.../still/123.png",
        "fetched_at": "2026-11-25T02:00:00Z"
      },
      "animated": {
        "path": "animated/123.png",
        "sha256": "...",
        "bytes": 18240,
        "width": 64,
        "height": 64,
        "source_url": "https://store.steampowered.com/.../animated/123.png",
        "fetched_at": "2026-11-25T02:00:00Z"
      }
    }
  },
  "providers": {
    "7656119...": {
      "path": "avatars/providers/7656119...-ab12cd34.jpg",
      "sha256": "...",
      "bytes": 12034,
      "content_type": "image/jpeg",
      "source_url": "https://avatars.steamstatic.com/...jpg",
      "fetched_at": "2026-11-25T02:00:00Z"
    }
  },
  "failures": []
}
```

版本怎么算：

```text
icon_version   = sha256(排序后的 [reactionid, still.sha256, animated.sha256] 列表)[:12]
avatar_version = sha256(排序后的 [steam_id, provider.sha256] 列表)[:12]
```

只用内容哈希，不用时间戳。这样一次同步如果什么都没变，版本号不变，`current` 不切换，前端缓存全部保留。

安全注意：下载内容是外部不可信数据。只做静态展示，不执行、不解析为代码；文件名只由本地 `reactionid` / `steam_id` + 哈希生成，不使用远端返回的文件名；限制大小与类型；写入代码目录之外。

### 3.4 版本与缓存

- `icon_version` / `avatar_version` 都由内容哈希推导（见 3.3），不是时间戳。内容没变时版本不变，避免无意义的缓存失效。
- 荣誉图标 URL 带 `?v={icon_version}`；Nginx 对带版本的图片返回长缓存：

```http
Cache-Control: public, max-age=2592000, immutable
```

- 服务账号头像用内容寻址文件名 `{steam_id}-{hash}.{ext}`，内容变即文件名变，因此不需要查询参数，同样可以返回长缓存。
- `current.json` 同时包含 `icon_version`、`avatar_version` 和 `providers` 映射，返回短缓存或不缓存：

```http
Cache-Control: no-cache
```

- 前端获取版本的顺序：
  1. 会话内请求一次 `/awards-media/current.json`，存入轻量 store；
  2. 失败时图标用构建期 `VITE_AWARD_IMAGE_VERSION`；服务头像没有构建期映射，直接回退到 `provider.avatar_url`；
  3. 再失败则图标不带 `?v=`，Nginx 退化为 7 天缓存（不能返回 `immutable`）。
- 已确认采用**运行时读取**：`current.json` 为主，构建期值只做兜底。同步图片后运营不需要重新构建前端。
- 如果没有版本号却返回 `immutable`，图片更新后用户会长期看到旧图，这是必须避免的组合。

前端改造：

```ts
const AWARD_IMAGE_BASE = (import.meta.env.VITE_AWARD_IMAGE_BASE ?? '/awards-media')
  .replace(/\/+$/, '')
const AWARD_IMAGE_VERSION = import.meta.env.VITE_AWARD_IMAGE_VERSION ?? ''

export function awardImageUrl(
  reactionid: string,
  animated: boolean,
  version = '',
): string {
  const query = version ? `?v=${encodeURIComponent(version)}` : ''
  return `${AWARD_IMAGE_BASE}/${animated ? 'animated' : 'still'}/${reactionid}.png${query}`
}

export function providerAvatarUrl(
  steamId: string,
  remoteUrl: string | null,
  providers: Record<string, string> = {},
): string {
  const local = providers[steamId]
  if (local) return `${AWARD_IMAGE_BASE}/${local.replace(/^\/+/, '')}`
  return remoteUrl ?? ''
}
```

`AwardArt.vue`：

- 保留 `loading="lazy"`，增加 `decoding="async"`。
- `@error` 先尝试“静态图回退”（动画图）再落到字母占位；生产默认不回落 Steam 远端，避免又变回外部依赖。
- 悬停才加载动画图会造成延迟。可在卡片 `pointerenter` / `focus` 后预取动画图，或对首屏可见卡片预取；这是体验优化，不改变存储方案。

`AwardProviderRow.vue`：

- 头像地址优先用 `current.json.providers[steam_id]` 的本地路径；
- 本地缺失（同步失败或新服务账号尚未同步）时回退到 `provider.avatar_url`；
- 远端也失败时回退到首字母，不出现破图。
- 本地命中时不请求 Steam 头像域名；本地未命中的回退行为在同步告警里可见。

### 3.5 Nginx 映射

```nginx
# 静态媒体：放在 SPA fallback 之前，用 ^~ 防止被 /index.html 吞掉
location ^~ /awards-media/ {
    alias /srv/steamnest/awards-media/current/;

    # 不写 try_files：alias 与 try_files 组合会把 location 前缀重复拼进路径。
    # 文件不存在时 Nginx 会自然返回 404。
    autoindex off;
    limit_except GET HEAD { deny all; }

    # 同一前缀同时服务图标和头像：
    # 图标文件名稳定 + ?v=icon_version；头像文件名自带内容哈希。
    add_header Cache-Control "public, max-age=2592000, immutable";
    add_header X-Content-Type-Options "nosniff";
    add_header Cross-Origin-Resource-Policy "same-site";

    access_log off;
}

# 版本清单必须短缓存
location = /awards-media/current.json {
    alias /srv/steamnest/awards-media/current.json;
    add_header Cache-Control "no-cache";
    add_header X-Content-Type-Options "nosniff";
    access_log off;
}
```

要点：

- `^~` 前缀匹配优先于正则和 SPA fallback，避免 `/awards-media/...` 返回 `index.html`。
- `alias` 指向 `current` 符号链接；Nginx 默认跟随符号链接。
- `autoindex off`，不暴露目录列表。
- 只允许 GET/HEAD，静态资源不需要其他方法。
- 如果前面还有 CDN，CDN 回源到 Nginx 即可；图片本身已经带长缓存头。
- `Cross-Origin-Resource-Policy` 按同站部署设置；如果图片改用独立域名，改成 `cross-origin` 或移除该头，避免图片被浏览器拦截。
- 确保 Nginx 运行用户对 `/srv/steamnest/awards-media` 有读权限；SELinux 环境需补 context。

### 3.6 开发环境

开发时也要走 `/awards-media/`，避免生产/开发的 URL 分叉。

方案一（推荐，零外部依赖）：Vite 插件中间件

- 在 `vite.config.ts` 增加一个 `configureServer` 插件，把 `/awards-media` 映射到仓库根目录的 `.awards-media/current/`。
- `.awards-media/` 加入 `.gitignore`，由 `npm run awards:sync` 生成。
- 行为与 Nginx 的 `alias` 一致，前端代码不需要判断环境。

方案二（需要本地 Nginx）：Vite 代理

```ts
server: {
  proxy: {
    '/awards-media': { target: 'http://127.0.0.1:8080', changeOrigin: true },
  },
}
```

适合需要验证 Nginx 配置、缓存头、404 行为的场景。

没有本地图片时：

- `AwardArt` 落到字母占位，页面不崩。
- `AwardProviderRow` 回退到 `provider.avatar_url`，再回退到首字母。
- 开发环境可选 `VITE_AWARD_IMAGE_REMOTE_FALLBACK=1`，本地 404 时临时回源 Steam CDN；生产不开启。

### 3.7 发布、回滚与监控

**触发时机：**

- 后端目录新增/下架荣誉、调整服务账号后，部署钩子执行同步。
- 每周定时同步一次，捕获 Steam 侧图标更新和服务账号头像变化。
- 运营手动执行 `npm run awards:sync`。

**发布顺序：**

1. 同步脚本逐个资源做条件请求；内容没有变化时，更新 `state.json` 后直接结束，不生成 release、不切换 `current`。
2. 有内容变化时，生成新 release，校验通过后原子切换 `current`。
3. 更新 `current.json`（新的 `icon_version` / `avatar_version` / 头像映射）。
4. 前端运行时读取 `current.json`，不需要重新构建即可拿到新版本号。
5. 构建期 `VITE_AWARD_IMAGE_VERSION` 只作为 `current.json` 读取失败时的兜底，不作为主流程。

**回滚：**

```bash
npm run awards:rollback -- --version 2026-11-20T02-00-00Z-9f8e7d
```

把 `current` 指回上一个 release，并更新 `current.json`。保留最近 3 个 release，足够覆盖一次发布事故。

注意：`--prune` 会从旧 release 中移走已下架资源，导致这些 release 无法再完整回滚。需要保留回滚能力时不要开启 `--prune`，用 `--keep` 轮转旧 release 即可。

**校验（CI 必跑）：**

- `manifest.json` 中的每个条目都存在对应文件（图标 + 服务头像）；
- `sha256` 与文件一致；
- 目录中没有 manifest 之外的孤儿文件；
- 后端目录中的每个 `reactionid` 都有 `still`；
- 每个带 `avatar_url` 的服务账号都有本地头像映射；
- `animated` 或服务头像缺失只告警，不阻断发布。

**监控：**

- `current.json` 的 `generated_at` 超过 14 天告警；
- Nginx `/awards-media/` 的 404 率；
- `sync-report` 中 `failures` 非空告警；
- 条件请求的 304 比例；比例长期偏低说明 CDN 不支持验证器或验证器不稳定；
- 服务账号头像本地命中率；未命中会回退到 Steam 域名，命中率下降说明同步漏了；
- 前端 `AwardArt` / `AwardProviderRow` 回退占位的次数（可选埋点）；
- 磁盘占用与 release 数量。

**多实例：**

- 多台 Nginx 共享同一媒体目录（NFS/对象存储挂载），或只保留一个静态源站，其余节点反代/走 CDN。
- 不要在每台机器上各自跑同步，避免版本不一致。

### 3.8 合规与安全

- 图标是 Valve/Steam 的社区奖励素材，服务账号头像是公开的 Steam 资料图；本地缓存仅用于展示，不修改、不再分发、不用于其他用途。
- manifest 记录 `source_url` 与抓取时间，便于追溯。
- 只读静态目录，关闭目录列表，限制方法。
- 下载内容按不可信输入处理：校验类型与大小、拒绝 SVG/HTML、使用本地生成的文件名。
- 如果 Steam 更换 URL 或开始拒绝抓取，同步应显性失败并告警，而不是静默保留旧图；同时保留手动投放目录的兜底流程。

### 3.9 管理界面（可选）

第一阶段不做后台 UI，管理入口就是 CLI + CI + 服务器定时任务。这样责任清晰，也不会为了几张图片引入一套上传/编辑系统。

如果运营需要自助，最多做一个只读运维页：

- 展示 `current.json` 的 `icon_version`、`avatar_version`、生成时间、图标数量、服务头像数量；
- 展示 manifest 中的缺失项、失败项、最近一次同步报告；
- 提供两个受管理员权限保护的动作：“触发同步”“回滚到上一个版本”；
- 不做图片上传、裁剪、替换编辑器。素材来源是 Steam，手工替换只作为故障兜底：把文件放进目录，重新生成 manifest。

角色分工建议：

| 角色 | 职责 |
| --- | --- |
| 前端 | 图片 URL、版本号获取、加载失败占位 |
| 后端 | 公开目录接口、目录快照兜底 |
| 运维 | Nginx 映射、目录权限、定时同步、监控告警 |
| 运营 | 触发同步、查看同步报告、确认新增/下架素材 |

## 4. 分阶段实施建议

| 阶段 | 内容 | 依赖 |
| --- | --- | --- |
| 0 | 确认设计规则与公开接口契约 | 本文 + 设计规则 |
| 1 | 后端新增 `/steam/awards/catalog`；前端公开渲染目录、价格、服务账号 | 后端排期 |
| 2 | 结算守卫、登录/绑定恢复、401 降级、宿主登录浮层 | 阶段 1 |
| 3 | 图标同步脚本、manifest、Nginx 映射、开发中间件 | 可与阶段 1 并行 |
| 4 | 按设计规则清理重复小字、空状态、确认弹层文案 | 阶段 1–2 |
| 5 | 校验、监控、回滚演练 | 阶段 3 |

## 5. 决策记录

### 已确认

| # | 决策 | 结论 |
| --- | --- | --- |
| 1 | 公开接口用新增 `/catalog` 还是让 `/offer` 支持可选登录 | **新增** `GET /steam/awards/catalog`，公开与个人数据分离 |
| 2 | 未登录是否显示服务账号的精确可用点数 | **显示** `available_points`，不显示 `reserved_points` |
| 3 | 服务账号头像是否也本地化 | **也本地化**：按 `steam_id` 内容寻址缓存；收礼账号头像暂不本地化 |
| 4 | 图片发布用扁平目录还是 release + 符号链接 | **release + `current` 符号链接**，原子发布、可回滚 |
| 5 | 登录卡呈现方式 | **遮罩 + 居中卡片**，不替换页面；原生 `<dialog>` 顶层渲染，复用 `LoginCard` |
| 6 | 图片版本号怎么来 | **运行时读取** `current.json` 为主，构建期 `VITE_AWARD_IMAGE_VERSION` 兜底 |
| 7 | 增量同步判断 | **元数据不变就跳过；元数据变了先下载比对哈希，哈希不同才替换** |

### 说明：版本号怎么来（已确认运行时）

这里只影响“图片更新后，用户多久能看到新图”，不影响功能。

**为什么需要版本号。** 图片文件名是稳定的（`123.png`），浏览器会缓存。如果内容换了但 URL 没变，用户可能继续看旧图。给 URL 加 `?v=版本号`，版本号一变，浏览器就会重新下载。

**构建期注入。** 版本号写在前端代码里，跟 `dist` 一起构建发布。

- 优点：页面少一个请求，部署简单。
- 缺点：换一张图也要重新构建、发布前端；如果只同步了图片没发前端，用户看不到更新。

**运行时读取。** 页面打开时先读一个很小的 `/awards-media/current.json`，拿到当前版本号，再拼图片 URL。

- 优点：运营同步图片后立即生效，不用重新发前端。
- 缺点：多一个很小的请求（可缓存，失败有兜底）。

**已确认采用运行时读取**，构建期 `VITE_AWARD_IMAGE_VERSION` 只作为读不到时的兜底。版本号本身由内容哈希推导，内容没变时不会因为一次同步而改变。

## 6. 验收标准

- 未登录打开页面，能看到荣誉目录、点数价格、服务账号及精确可用点数；可以本地选择；不会自动弹登录。
- 未登录点击“登录后送出”，原页面保持可见并被遮罩压暗，登录卡居中显示；关闭后选择与滚动位置不变。
- 登录成功后遮罩关闭、焦点回到触发按钮；若之前点过送出，继续打开确认弹层。
- 未登录点击“登录后送出”，只打开登录，不调用创建订单/支付接口。
- 已登录未绑定点击“绑定 Steam 后送出”，只触发绑定，不调用订单接口。
- 已登录已绑定，下单、支付、取消、重试流程与现在一致。
- 浏览中 Token 失效，页面不空白；目录和选择保留；再次操作时才提示登录。
- 页面上同一事实不同时出现在页头、目标条、结算栏；小字符合设计规则的准入条件。
- 生产环境荣誉图标请求指向 `/awards-media/`，不再请求 `store.steampowered.com`。
- 服务账号头像本地命中时不请求 Steam 头像域名；未命中才回退到 `avatar_url`，再失败回退首字母。
- 荣誉图标 URL 带 `icon_version`，服务头像 URL 自带内容哈希；Nginx 均返回长缓存，`current.json` 不被长缓存。
- 条件请求返回 304 时，不下载、不替换文件，只更新检查时间。
- 远端元数据变化但内容哈希相同，不替换文件；只有哈希不同才替换。
- 一次同步没有任何内容变化时，`icon_version` / `avatar_version` 不变，不生成新 release、不切换 `current`。
- 同步失败时 `current` 不被破坏，有报告、有告警、可回滚。
