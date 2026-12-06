# 渐进式可用改造方案

> **Status: Archived（已实施留档，2026-11-29；部分路径与路由后续已演进为目录式组件与 `/rewards` + `/games`）**
>
> 范围：全站 —— AppShell 启动层、社区荣誉 `/`、游戏赠送 `/games`、账号中心 `/account`。
>
> 依据：功能优先、视觉非阻塞、资源异步化、局部加载、渐进呈现、失败隔离、布局稳定。

## 0. 结论先行

现状并非“没有做加载优化”，而是优化集中在小部件，系统层仍有三处“整块等待”：

1. **身份恢复是全局串行前置。** `auth.session` 启动时为 `null`，必须等 `GET /auth/me` 返回才认定登录；页面再等它完成才请求个人数据。登录用户的导航、账号卡、目录、订单因此一起等待一次网络往返。
2. **社区荣誉页初始化严格串行。** `loadShowcase()` → `resolveBinding()` → `refreshOffer()`。个人化 offer 只依赖登录 + 绑定，却被公开目录的返回时间卡住；同时整块工作台被一个全尺寸骨架屏替换。
3. **局部加载被做成整区替换。** 游戏页用整块“正在读取登录状态…”替换主内容；功能开关 pending 时整块目录占位；商店在翻页/刷新时禁用搜索框和模式切换。

改造目标一句话：**页面结构先到，数据后到；每个面板自己加载、自己失败；只有真正的前置条件未满足时，才禁用对应交互。**

## 1. 原则对照

| 原则 | 现状 | 主要缺口 | 改造方向 |
| --- | --- | --- | --- |
| 1 功能优先 | 部分达成 | 身份/目录串行；商店加载时禁用搜索 | 乐观身份 + 并行引导 + 按真实前提解锁 |
| 2 视觉非阻塞 | 部分达成 | 整页骨架、整区登录状态 | 保留页面框架，骨架下沉到面板，无整块变暗 |
| 3 资源异步化 | 较好 | 图标清单未就绪时 `AwardArt` 是空白方块 | 图片/头像先占位后替换；清单只做版本增强 |
| 4 局部加载 | 部分达成 | workspace 级骨架、shop pending 级占位 | loading / error 状态下沉到面板 |
| 5 渐进呈现 | 部分达成 | showcase 先于 offer、feature 先于目录 | 谁先就绪谁先呈现，后到数据原地升级 |
| 6 失败隔离 | 较好 | offer 加载时整块 dim；图标清单失败无占位 | 面板级错误；媒体失败保留占位 |
| 7 布局稳定 | 较好 | 骨架固定条目数与真实数量不一致；pending 块高度过小 | 骨架复刻最终盒模型，pending 用同尺寸网格 |

## 2. 现状审计

### 2.1 启动层：身份恢复

- `src/stores/auth.ts`：`session` 初始为 `null`；`runRestore()` 读取 storage 后仍要 `await meRequest()` 才写入 `session`；只有无 token 时才同步 `restored = true`。
- `src/components/layout/AppShell.vue`：`onMounted` 中 `await auth.restore()` 之后才 `steamBinding.load()`；`features.load()` 与 `assets.ensureLoaded()` 已并行（这部分保留）。
- 结果：本地有 token 的访客，导航、用户徽章、页面数据全部等一次 `/auth/me`。网络慢时，页面可交互时间被整体推后。
- `restored` 被三个页面当作“能否下未登录结论”的门闩：`GameGiftingPage` 的 `!auth.restored` 整块占位、`AccountCenterPage` 的骨架与 `v-if="auth.restored"` 订单区。

### 2.2 社区荣誉 `/`

- `src/composables/useCommunityAwards.ts` 的 `initialize()`：顺序 `await loadShowcase()` → `await resolveBinding()` → `await refreshOffer()`。
  - offer 只依赖 token + bound，不依赖 showcase；现在被公开目录阻塞。
  - `accessState` 由 token + `boundState` 决定；绑定未回来前只能显示 loading，不能提前请求 offer。
- `src/components/awards/CommunityAwardsPage.vue`：
  - `workspaceLoading` 时整块 `.sn-skeleton` 替换工作台；标题和刷新按钮可见，但选择、结算、收礼账号全部不可用。
  - `targetLoading` 的第一项条件让匿名用户也要等 showcase 才显示“登录后查看收礼账号”。
  - `offerLoading` 时整个工作台 `.is-dimmed` + `aria-busy`；选择面板虽然仍可点，但视觉上已经在表达“整页不可用”。
  - 桌面端骨架已按 5:3 复刻，列数与卡片高度（84px）都与最终网格一致，方向正确；但骨架固定 6 张卡、5 个结算行，真实目录或服务账号数量不同时，页面高度仍会变化。
- 已有的优点（保留）：
  - `catalog` / `providers` / `pricing` 都是“offer 优先，showcase 兜底”。
  - `seedSelection` 在已初始化且用户未操作时不会重置选择。
  - `syncProviderSelection` 会保留仍然可用的当前服务账号。
  - 并行化不会破坏以上两条合并规则（详细推演见 3.2）。

### 2.3 游戏赠送 `/games`

- `GameGiftingPage`：
  - `!auth.restored` 时整块 `sn-state-card` “正在读取登录状态…”，Tab、目录、订单都不出现。
  - `loadSignedIn()` 中 `void loadOrders()`、`void loadHistory()`、`void features.load()` 已并行；随后 `await binding.load()` 才继续。资格检查依赖绑定是真实前提，但目录推荐也被排在其后。
  - `showShopPending` 时用两行文字块替换目录区，高度与最终网格不一致。
- `GameShopPanel`：
  - `loading` 被用于禁用搜索输入、搜索按钮、推荐/全部切换、分页按钮；翻页或刷新时用户无法继续输入下一次搜索。
  - `initialLoading` 才显示骨架（正确）；有数据时列表保留（正确）。
  - `GameCard` 图片懒加载、固定 16:9、失败回落首字母（保留）。

### 2.4 账号中心 `/account`

- `AccountCenterPage`：`!auth.restored` 时只渲染账号卡骨架；`AwardOrdersSection` 用 `v-if="auth.restored"` 整块隐藏。订单区在身份校验完成前不占位，完成后突然出现。
- 绑定读取与订单加载的依赖关系正确（绑定后才拉订单）；`ordersLocked` 在 `idle/loading` 时为 false，靠 `statusLine` 显示“正在读取绑定状态…”，行为合理，但缺少占位高度。

### 2.5 资源与全局

- 图片：`AwardArt`、`GameCard`、`SteamUserAvatar`、`AwardProviderRow` 均已 `loading="lazy"` + `decoding="async"` + 固定盒子/比例，失败有回退链（保留）。
- `AwardArt` 要先等 `assets.loaded`（媒体清单，3s 超时）才渲染 `<img>`；等待期间连首字母占位都没有，只剩底色方块。这是“装饰资源阻塞视觉呈现”的唯一明显残留。
- 字体使用系统栈，无外部字体阻塞（保留）。
- 没有全局全屏 loading（保留）。

## 3. 目标设计

### 3.1 启动时序

```text
同步（首帧前）
  readStoredSession()
  ├─ 有未过期 token：session 乐观水合，导航/账号卡/目录框架按“已登录”渲染
  └─ 无 token：按“匿名”渲染登录引导

并行请求（互不 await）
  GET /auth/me        → 校验身份；401 时清 session，界面降级为匿名
  GET /features       → 功能开关；只影响对应面板
  GET /steam/binding  → 绑定状态；只影响收礼账号 / 资格 / 订单
  页面数据            → 目录、offer、订单、记录各自独立
  媒体清单            → 图标/头像；只做增强，不参与首屏判定

各请求返回后原地更新对应面板；任何一个失败只降级自己。
```

身份展示分四态：

| 状态 | 判定 | 页面表现 |
| --- | --- | --- |
| 匿名已确认 | 无 storage token，或 `/me` 401 后 | 登录引导；公开内容可浏览 |
| 乐观已登录（校验中） | 有未过期 storage token，`/me` 未返回 | 直接展示登录态结构；不提示“登录状态已失效” |
| 已登录 | `/me` 成功 | 正常登录态 |
| 已失效 | `/me` 401 | 原地降级为匿名；由现有 notice 机制提示一次 |

关键点：`restored` 保留原语义（是否完成校验），但页面不再用它阻塞渲染。“是否登录”看 `session`，“能否下未登录结论”才看 `restored`。

### 3.2 社区荣誉页

**引导并行化**

```text
restorePendingCheckout()
showcaseTask = loadShowcase()
if (token) {
  bindingTask = resolveBinding()
  [, bound] = await Promise.all([showcaseTask, bindingTask])
  if (bound) await refreshOffer({ silent: true })
  // 继续处理 pendingCheckout / 绑定引导
}
```

- 个人化链路只等绑定，不等公开目录。
- **offer 先到**：`catalog / providers / pricing` 直接使用 offer，页面一次到位；showcase 后到只更新公开兜底数据。现有 `loadShowcase` 中的 `if (!offer.value)` 已保证不会重新 seed。
- **showcase 先到**：先呈现公开视图；offer 后到原地升级（获得状态、点数、价格）。`seedSelection` 与 `syncProviderSelection` 的合并规则保证用户已选项目与当前服务账号不被覆盖。
- **showcase 失败但 offer 成功**：仍然完整可用（现有 `workspaceError` 已要求两者皆空）。

**面板状态模型**

| 区域 | 首次数据 | loading 表现 | 失败表现 | 立即可交互 |
| --- | --- | --- | --- | --- |
| 页面框架（标题/刷新） | 立即可见 | 刷新按钮自身显示“刷新中…” | — | 是 |
| 选择面板 | showcase 或 offer 的目录 | 面板内 6 格骨架，尺寸同卡片 | 面板内一行错误 + 重试 | 目录到达即可选择/全选/清空 |
| 结算面板·服务账号 | offer 或 showcase 的 providers | 面板内 5 行骨架 | 面板内错误 + 重试 | 列表到达即可切换 |
| 收礼账号 | binding + offer | 账户行内占位；匿名不等 showcase | 行内错误 + 重试/去绑定 | 登录入口立即出现 |
| 购买按钮 | 选择 + 价格 + 身份 | 仅在真实前提缺失时 disabled | 原因写入 title | 前提齐备即可点 |

- 取消整块 `.sn-skeleton`；工作台外框（5:3 面板、栅格位置）首帧即存在。
- `targetLoading` 移除“等 showcase”分支：匿名用户立即看到登录入口。
- `offerLoading` 不再 dim 整个工作台；只在收礼账号/价格区域显示一行“正在更新个人数据…”。建议延迟 300ms 再出现，避免快速返回时闪动。
- `refresh` 仍只禁用自身，不阻塞内容。

**文案与可达性**

- 骨架屏 `aria-hidden`，每个区域最多一个 `role="status"`。
- 有数据时不用“正在加载…”覆盖，不重复描述绑定/登录状态。
- 失败文案沿用现有变体（读取失败 + 重试）。

### 3.3 游戏赠送页

**首屏结构**

- 删除 `!auth.restored` 整块状态卡。标题、Tab、订单区首帧即渲染。
- `authenticated` 直接由乐观 session 决定：
  - 已登录：显示两个 Tab，目录与订单立即开始。
  - 匿名：显示登录引导 + 订单区锁定态。订单区保留标题与说明，不整块消失。

**登录后并行引导**

```text
loadSignedIn():
  void loadOrders()
  void loadHistory()
  void features.load()                 // 只影响商店面板
  if (binding.status === 'idle') void binding.load()
  if (binding.status === 'bound') void loadEligibility(false)
  if (features.status === 'ready' && enabled) void loadFeatured()
  // binding.status watcher：bound 后补资格
  // features.status watcher：开关就绪后拉目录
```

- 不再 `await binding.load()` 阻塞后续；绑定只作为资格检查的真实前提。
- 目录只等功能开关。功能开关 pending 时，商店面板内部显示“工具条 + 骨架网格”，订单区仍然可见。

**刷新/翻页时不阻塞输入**

- 工具条只在“首次加载（无数据）”时禁用；有数据时 `aria-busy` 只挂在网格上。
- 搜索、推荐/全部切换始终可操作；靠现有 `sequence` 丢弃过期响应，最后一次生效。
- 分页按钮在请求中保持可点，同样由 `sequence` 决定最终页。若担心连点跳跃，可在实现时对同方向连点做 120ms 合并，但不要用 disabled。
- 状态行在有数据且加载中时追加“更新中…”，单行显示，不改变高度。

**功能开关 pending**

- 保留“读取服务状态”这个真实前提，但渲染为商店面板内的工具条 + 骨架网格（与最终 4/2/1 列一致）。

### 3.4 账号中心

- 账号卡使用乐观 session 立即显示用户名/首字母；`/me` 校验失败再原地换成登录卡。
- `AwardOrdersSection` 始终渲染：
  - 匿名：锁定按钮“登录后查看订单”。
  - 已登录但绑定 `idle/loading`：标题 + 一行“正在读取绑定状态…”，保留高度。
  - `unbound / error`：锁定或错误 + 操作入口（现有逻辑）。
  - `bound`：加载订单，局部骨架。
- 删除 `!auth.restored` 的账号卡骨架分支。同步水合后该分支不会可见；保留反而增加一条死路径。

### 3.5 资源与全局

- `AwardArt`：首帧即渲染首字母占位；图标 URL 使用当前已知版本（env 兜底或空版本）直接请求，清单返回后只换版本；失败按现有链回落。媒体清单 3 秒超时不再造成空白方块。
- `SteamUserAvatar` / `GameCard` / `AwardProviderRow` 已符合，保持。
- 所有骨架尺寸与最终盒模型一致：选择卡 84px（桌面）、结算行 58px、商店封面 16:9、账号行同高。
- 不新增全屏 loading、遮罩或阻塞动画。

## 4. 改动清单

| 文件 | 改动 | 备注 |
| --- | --- | --- |
| `src/stores/auth.ts` | 同步水合 `session`；`restored` 只表示校验完成；可加只读 `validating` 标记 | 保留现有 storage 键名与过期清理 |
| `src/components/layout/AppShell.vue` | 乐观 session + 并行校验；`isAuthenticated` 为 true 时立即 `steamBinding.load()` | 保留 401 / 退出清理 |
| `src/composables/useCommunityAwards.ts` | `initialize()` 并行化；面板消费各自的 loading / error | 不改选中项与服务账号合并规则 |
| `src/components/awards/CommunityAwardsPage.vue` | 删除整块骨架；首帧渲染工作台框；`targetLoading` 去掉 showcase 依赖；缩小 dim 范围 | 桌面 12 栏布局不变 |
| `src/components/awards/AwardsSelectionPanel.vue` | 新增 `loading` / `error` props，内部骨架与错误行 | 骨架尺寸对齐 `AwardCard` |
| `src/components/awards/AwardsSettlePanel.vue` | 新增 `loading` / `error` props，服务账号骨架 | 骨架行高对齐 `AwardProviderRow` |
| `src/components/awards/AwardArt.vue` | 首帧占位字母，图片不再依赖 `assets.loaded` | 版本号到达后换 URL |
| `src/components/games/GameGiftingPage.vue` | 删除 restore 整块；`loadSignedIn` 并行化；pending 态交给面板 | 保持未登录不请求游戏接口 |
| `src/components/games/GameShopPanel.vue` | 工具条不在 reload 时禁用；骨架仅首次；网格级 `aria-busy`；状态行追加“更新中…” | 复用现有 `sequence` |
| `src/components/account/AccountCenterPage.vue` | 订单区常驻；账号卡使用乐观 session | 保留绑定后拉订单的依赖 |
| `README.md` | 实现后补一节“渐进式可用”启动时序与面板状态 | 与现有架构说明衔接 |

## 5. 风险与取舍

- **乐观身份**：失效 token 会短暂显示登录态。任何接口 401 都会清 session 并降级，现有 `handleUnauthorized` 已覆盖；不增加数据暴露，请求仍由后端校验。可接受，且是避免“登录用户先看到登录按钮”闪烁的关键。
- **请求提前**：总请求数不变，只是并发提前；绑定未成功时不会请求 offer / 资格，真实前提仍在。
- **搜索中加载**：`sequence` 已保证最后一次生效；需避免同一查询重复提交，保留 loading 期间的相同请求合并。
- **布局稳定**：必须同步调整骨架尺寸，以最终卡片实际高度为准，而不是近似值。
- **无障碍**：多个面板同时 `role="status"` 会让读屏重复播报；每个区域只保留一个，骨架本身 `aria-hidden`。
- **嵌入场景不变**：`CommunityAwardsPage` 的 props / expose 不变，`AwardsRoute` 不需要改。

## 6. 验收清单

按原则对应：

**功能优先**

- [ ] 目录返回前，标题、刷新、工作台外框可见；匿名收礼账号显示登录入口，而不是“正在读取…”。
- [ ] offer 比 showcase 先到：选择、结算、收礼账号完整可用；showcase 后到不重排、不清空选择。
- [ ] 游戏页登录后，绑定未返回时仍可搜索、切换推荐/全部、翻页；资格条局部 loading。
- [ ] 商店刷新/翻页时搜索框可输入并提交，最终显示最后一次查询结果。

**视觉非阻塞**

- [ ] 全站无全屏 loading 或阻塞遮罩；任意单个请求未完成时，页面可滚动，已就绪区域可操作。
- [ ] 身份校验期间不出现“正在读取登录状态…”整块占位。

**资源异步化**

- [ ] 图标清单超时/失败时，卡片显示首字母而非空白；清单到达后自动换图。
- [ ] 头像、封面缺失或失败时均有稳定占位。

**局部加载**

- [ ] 选择、结算、收礼账号、商店网格、订单区各自独立 loading / error；一个失败不影响另一个。

**渐进呈现**

- [ ] 公共目录与个人状态分别出现；个人数据到达后原地升级，不重新布局。
- [ ] 功能开关 pending 时，账号中心订单区可正常操作。

**失败隔离**

- [ ] showcase 失败但 offer 成功：页面完整可用，仅公开兜底区域降级。
- [ ] `features` 失败：商店显示关闭态 + 重试，订单仍可支付/取消/重试。
- [ ] `binding` 失败：局部错误 + 重试，不影响目录浏览。

**布局稳定**

- [ ] 骨架到内容切换无可见跳动（选择卡、结算行、商店卡、账号行）。
- [ ] `npm run type-check` / `npm run build` 通过；`prefers-reduced-motion` 下无骨架动画。

## 7. 实施顺序

1. 启动层（`auth` + `AppShell`）。所有页面受益，风险最高，先做并回归登录、401、退出。
2. 社区荣誉页（并行引导 + 面板骨架）。视觉收益最大。
3. 游戏赠送页（删除 restore 阻塞 + 工具条可操作 + pending 面板）。
4. 账号中心 + `AwardArt` 收尾。
5. 类型检查、构建，按第 6 节矩阵手动验收。

## 8. 待确认

- 乐观身份是否接受短暂登录态外观？推荐接受，仅限本地有未过期 token。
- 商店刷新时是否允许继续输入新搜索？推荐允许，最后一次生效。
- 个人数据更新提示是否延迟 300ms 出现？推荐是，避免快速返回时闪动。

## 9. 实施记录

已按第 7 节顺序落地，并在实现中做了三处收敛：

- **面板只保留 loading，不单独保留 error。** 公开目录与个人 offer 共用同一份目录数据，首次失败没有可独立降级的局部内容；继续使用页面级错误面板，避免选择/结算两处重复同一条错误文案。已有数据时的个人化失败仍由底部状态条就地提示。
- **`AppShell` 的绑定加载仍在 `/me` 校验回调之后。** 绑定只影响顶部 Steam 名称，页面各自会并行读取；把它后置可避免失效 Token 在冷启动阶段触发登录弹窗。`handleUnauthorized` 同时增加了“校验未完成不主动弹登录”的保护。
- **账号中心订单区在绑定 `idle/loading` 时进入锁定态**，点击锁定条会强制重读绑定，避免出现看得见但点不动的刷新按钮。
- 另外顺带清理了各页面已不再使用的整块骨架样式（社区荣誉、账号卡）与 `AwardArt` 对媒体清单的渲染门闩。
