# 游戏赠送：服务账号余额化与社区荣誉工作台改造（工作文档）

> **Status: Archived（已实施留档，2026-11-29；原独立 `GameGiftingPage` 与旧 `/pay` 契约后续已合并/移除，现行结构见 `README.md`）**
>
> 范围：`/games` 购买赠送页的数据模型与版式；订单移到 `/account`。无关的「库存礼物」Tab 及对应前后端接口已于 2026-12-01 清理移除。
>
> 前提：服务以服务账号钱包余额为基础，不存在“库存份数”或“库存礼物”业务；余额由后端用服务账号 Cookie 读取 Steam 钱包，不依赖外部脚本。

## 0. 结论先行

1. **删除所有“库存份数”与“库存礼物”相关内容。** `GameSummary.available_gifts`、`gameStockText`、卡片库存行、购买弹窗库存行、“暂时无库存”、“锁定/释放礼物”文案以及原有的「库存礼物」Tab 及其后端 `/steam/gifts*` 接口均已移除。
2. **可用性改由服务账号余额与游戏价格决定。** 前端不做余额算术、不伪造可购状态：余额由后端返回则展示，不返回就不显示；能否下单以接口结果为准。
3. **购买赠送 Tab 套用社区荣誉 v3 的 12×12 工作台。** 左侧“选择游戏”，右侧“结算”（服务账号 / 收礼账号 / 应付与购买）；桌面整页不滚动，滚动发生在面板内部。
4. **订单统一放账号中心。** `/account` 增加“游戏赠送 / 社区荣誉”切换，复用两套现有订单组件；`/account?orders=game` 作为深链。游戏页不再显示订单，只保留“我的订单”入口。
5. 本文记录前端方案与后端已落地的字段契约；Steam 实际购买/赠送履约（含预扣与回滚）按用户要求下一阶段接入。

## 1. 现状审计

### 1.1 数据与文案

| 位置 | 现状 | 本次处理 |
| --- | --- | --- |
| `src/types/games.ts` | `GameSummary.available_gifts: number` | 删除字段；后端多返回时前端忽略 |
| `src/utils/games.ts` | `gameStockText()` 生成“服务账号库存 N 份 / 暂时无库存” | 删除 |
| `src/components/games/GameCard.vue` | 每张卡一行库存；`hasStock` 同时禁用购买按钮 | 库存行删除；卡片改为“可选中”，不再自带购买按钮 |
| `src/components/games/GamePurchaseDialog.vue` | 弹窗顶部显示库存；`stock > 0` 才允许确认 | 库存行与条件删除；确认只依赖实时详情、价格与提交状态 |
| `src/components/games/GameGiftingPage.vue` | 下单成功“已锁定一份…”、取消“锁定的礼物已释放” | 改为“已下单…”“已释放预扣余额” |
| `src/api/http.ts` | 映射后端“服务账号库存中没有该游戏的礼物副本…” | 改为余额口径；保留 `code`/`detail` 兜底 |
| `src/composables/useGameShop.ts` | 注释与刷新语义都按“库存”描述 | 改为“价格/可购状态”，静默刷新保留 |
| `README.md` | 多处“库存”、契约里 `available_gifts` | 随实现同步更新 |

### 1.2 当前版式

购买赠送是一条普通文档流：页头（30px 标题 + 副标题）→ Tab（购买赠送 / 库存礼物）→ 工具栏（搜索 + 推荐/全部）→ 资格条 / 服务账号选择 → 4 列游戏卡（每卡带购买按钮）→ 分页 → 订单区。页面整体滚动，`max-width: 1216px`。

### 1.3 与社区荣誉页的差异

社区荣誉 v3 是顶栏以下整块视口：12×12 无间隙栅格，内容占第 3–10 列、第 2–10 行；工作台内部 5:3，左侧选择、右侧结算；服务账号列表内部滚动，收礼账号与价格固定底部；桌面端页面不滚动。游戏页目前没有这些结构，且每张卡各自承担一次购买动作。

## 2. 目标状态

### 2.1 数据模型与接口契约（建议）

前端只需要三样东西：游戏价格、服务账号余额、后端给出的可购结论。建议契约如下，字段名可与后端再定。

```json
// GET /steam/gift-providers → providers[]
{
  "steam_id": "7656119...",
  "nickname": "服务账号 A",
  "avatar_url": "…",
  "eligible": true,
  "reason": "eligible",
  "balance_cents": 12800,
  "balance_currency": "CNY",
  "balance_formatted": "¥128.00",
  "balance_status": "ready"   // ready | syncing | unknown
}
```

```json
// GET /steam/games* → games[]（采用“后端判可购”时）
{
  "app_id": 123,
  "name": "…",
  "image_url": "…",
  "price": { "final_cents": 9900, "currency": "CNY", "…": "…" },
  "purchasable": true,
  "purchase_block_reason": null
}
```

已确认的实现方式：

- **余额由后端读取，不依赖外部脚本。** Steam 没有钱包余额 API，后端用服务账号商店 Cookie 请求 `store.steampowered.com/account/?l=english`，解析 `#header_wallet_balance`；结果按服务账号缓存 60 秒（`STEAM_SERVICE_BALANCE_CACHE_TTL_SECONDS`），失败缓存 15 秒并降级为 `unknown`。
- **余额放在服务账号信息里。** `GET /steam/gift-providers` 与 `GET /steam/gift-eligibility` 的账号对象返回 `balance_cents` / `balance_currency` / `balance_formatted` / `balance_status` / `balance_error`。
- **前后端协同。** 游戏列表/详情接受 `provider_steam_id`，后端按余额比较返回 `purchasable` 与 `purchase_block_reason`；前端展示余额、按结论禁用卡片，同时保留下单错误映射作为兜底。
- **履约已接。** 订单创建按服务账号钱包余额预扣，取消 / 超时 / 解绑 / 赠送成功释放；
  支付后先匹配库存副本；没有副本时自动用服务账号 Steam 钱包购买（可配置单笔/日限额
  与 dry-run），扣款成功后匹配副本赠送；失败时订单保持 `paid` 并可重试，细节见后端
  `design/game-gifting-balance-fulfillment.md` 第 10 节。

| 接口 | 已落地变化 |
| --- | --- |
| `GET /steam/games/featured`、`/steam/games`、`/steam/games/{app_id}` | 移除 `available_gifts`；新增可选 `provider_steam_id`；返回 `purchasable` / `purchase_block_reason` |
| `GET /steam/gift-providers` | 返回 `balance_cents` / `balance_currency` / `balance_formatted` / `balance_status` / `balance_error` |
| `GET /steam/gift-eligibility` | 同上，切换服务账号后余额同步 |
| `POST /steam/orders` | 本轮保持原库存校验；下一阶段改为按余额预扣 |
| `POST /steam/orders/{id}/pay` | 本轮保持原赠送流程；下一阶段改为服务账号购买并赠送 |

### 2.2 页面骨架（对齐社区荣誉 v3）

- ≥1200px：顶栏以下 `height: 100%`；12×12 栅格；页头 `grid-row: 2 / 3; grid-column: 3 / 11`，工作台 `grid-row: 3 / 11; grid-column: 3 / 11`（即内容第 3–10 列、第 2–10 行，与荣誉页同一骨架）。
- 工作台内部 `grid-template-columns: 5fr 3fr`，一整块面板渐变底色，分隔线落在栅格线上。
- 页头内容：左侧标题“游戏赠送”（40px，与荣誉页同字号）；右侧动作“我的订单”“服务账号好友”。
- 桌面端不出现页面滚动条；游戏列表、服务账号列表各自内部滚动，使用 `useScrollCue` 的渐隐 + 3px 指示条，不显示原生滚动条。订单不在本页，放在账号中心。
- <1200px：退回单列文档流，顺序为 页头 → 选择面板 → 结算面板；保留既有移动端内边距与字号规则。

### 2.3 左：选择游戏

- 面板标题“选择游戏”，右侧元信息“共 N 个”；工具栏放搜索框与“推荐 / 全部游戏”分段按钮。
- 卡片网格：≥1200 两列，≥1600 三列，<1200 按现有两列/一列规则。封面 16:9、名称两行截断、价格（原价划线 + 现价 + 折扣标记）。
- 交互：整卡可点，单选（`role="option"` + `aria-selected`），选中用全局 `.sn-tick` 与 `--sn-step-2` 底色；勾选位放在封面右上角，勾号本身沿用荣誉卡片，不另写偏移；再次点击同一张卡可取消选择。
- 禁用只来自后端结论（A 方案的 `purchasable=false`），卡片下方或角标给 12px 原因；不因前端猜测而禁用。
- 分页固定在面板底部，不随列表滚动；骨架 4 项复刻最终盒模型；已有数据时刷新不阻塞搜索输入。
- 选中游戏后右侧结算区更新价格；切换目录/搜索不清空选中，除非该游戏已不在列表（此时清空并提示一次）。

### 2.4 右：结算

- 服务账号：列表内部滚动，行样式对齐 `AwardProviderRow`（头像、昵称、状态点、选中光圈）。第二行展示“余额 {balance_formatted}”；字段缺失时整行不显示，不显示占位数字。
- 收礼账号：对齐 `AwardsTargetBar` 的四种状态（加载 / 未登录 / 未绑定 / 就绪）；未登录点“登录”、未绑定点“去绑定”，就绪显示头像、昵称、SteamID。
- 应付：选中游戏后显示实时价格（下单前仍以 `GET /steam/games/{app_id}` 校验一次）；无选中显示“—”。
- 购买按钮：复用荣誉页结算按钮（`sn-target-buy`，成功绿，高 32px）；未选中游戏、资格未就绪、提交中时禁用。余额不足若后端给了原因，在价格旁用危险色小字提示并禁用；没给原因则允许点击，由下单返回错误。
- 面板自上而下：服务账号（可伸缩、内滚）→ 分隔线 → 收礼账号 → 价格与购买。收礼账号与价格固定底部，不随账号列表滚动。

### 2.5 订单入口：账号中心

- 游戏页页头保留“我的订单”入口，跳转 `/account?orders=game`；本页不再渲染订单列表。
- `/account` 在账号卡下方增加“游戏赠送 / 社区荣誉”切换，分别复用 `GameOrdersSection` 与 `AwardOrdersSection`；切换写入 `?orders=game`，深链可直接打开游戏订单。
- 游戏订单只依赖登录；奖励订单仍依赖绑定。两者各自保留原有的刷新、支付、取消、重试动作与忙碌态。
- 下单成功后只提示“已下单「X」，请在 15 分钟内完成支付。”，不跳转，避免打断连续购买；用户可从页头入口查看。
- 这样订单面板不必挤进 5+3 工作台，游戏页继续保持桌面整页不滚动。

### 2.6 文案对照

| 场景 | 旧 | 新 |
| --- | --- | --- |
| 卡片库存 | 服务账号库存 N 份 / 暂时无库存 | 删除 |
| 购买弹窗 | 服务账号库存 N 份 | 删除 |
| 下单成功 | 已锁定一份「X」，请在 15 分钟内完成支付。 | 已下单「X」，请在 15 分钟内完成支付。 |
| 取消订单 | 订单已取消，锁定的礼物已释放。 | 订单已取消，已释放预扣余额。 |
| 弹窗提示 | 下单后 15 分钟内完成支付，超时释放库存。 | 下单后 15 分钟内完成支付，超时释放预扣余额。 |
| 后端库存错误 | 服务账号库存中没有该游戏的礼物副本，暂时无法下单。 | 当前服务账号暂时无法完成下单，请切换服务账号或稍后再试。 |
| 刷新语义 | 静默刷新当前列表库存 | 静默刷新当前列表价格与可购状态 |

## 3. 改动清单

| 文件 | 改动 |
| --- | --- |
| `src/types/games.ts` | 删除 `available_gifts`；增加 `purchasable` / `purchase_block_reason` |
| `src/types/gifts.ts` | `GiftProvider` / `GiftEligibility` 增加余额字段 |
| `src/api/games.ts` | 推荐 / 列表 / 详情接受并透传 `provider_steam_id` |
| `src/composables/useGameShop.ts` | 增加 `providerId` getter，请求带服务账号；刷新语义改为价格与可购状态 |
| `src/utils/games.ts` | 删除 `gameStockText` |
| `src/components/games/GameCard.vue` | 改为可选中的游戏卡：去掉库存行与购买按钮，增加选中态、勾选位与不可购原因 |
| `src/components/games/GameSelectionPanel.vue`（新增） | 搜索、推荐/全部、可选网格、分页、内部滚动与骨架 |
| `src/components/games/GameSettlePanel.vue`（新增） | 服务账号、收礼账号、应付价格与购买 |
| `src/components/games/GameTargetBar.vue`（新增） | 收礼账号条，视觉与状态对齐 `AwardsTargetBar` |
| `src/components/games/GameServiceAccountPicker.vue` | 增加余额行与结算栏内部滚动 |
| `src/components/games/GameGiftingPage.vue` | 12×12 骨架、页头 Tab 与动作为一体；移除页面订单区与旧商店面板 |
| `src/components/games/GameShopPanel.vue` | 删除，由选择 / 结算两个面板取代 |
| `src/components/account/AccountCenterPage.vue` | 增加游戏/荣誉订单切换与 `?orders=game` 深链 |
| `src/components/games/GamePurchaseDialog.vue` | 删除库存行与库存判断；详情请求带服务账号 |
| `src/api/http.ts` | 库存错误改为中性的“当前服务账号暂时无法完成下单” |
| `backend/app/steam_service.py` | 新增 `fetch_wallet_balance` 与金额解析 |
| `backend/app/service_accounts.py` | 新增带 TTL 的 `cached_wallet_balance` |
| `backend/app/schemas.py` | 服务账号增加余额字段；游戏移除 `available_gifts`，增加 `purchasable` |
| `backend/app/routers/steam.py` | 余额下发、`provider_steam_id` 可购判定、移除列表库存刷新 |
| `backend/app/config.py` | `STEAM_SERVICE_BALANCE_CACHE_TTL_SECONDS`（默认 60） |
| `README.md` | 游戏赠送章节、契约、库存表述同步 |

组件复用原则：awards 组件绑定的是荣誉类型与点数语义，不直接跨域复用；本次在 games 下按同一视觉规格新建，等三条线稳定后再考虑抽到 `components/steam/`。

## 4. 状态矩阵

| 状态 | 选择面板 | 结算面板 | 购买按钮 |
| --- | --- | --- | --- |
| 未登录 | 不请求目录，显示登录引导（沿用现状） | 收礼账号显示“登录后查看” | 禁用 |
| 已登录未绑定 | 可浏览、搜索、看价格 | 收礼账号显示“尚未绑定 / 去绑定” | 点击时先 `promptBind` |
| 绑定但无资格 | 照常浏览 | 资格原因显示在结算区 | 禁用，原因来自资格结构 |
| 有资格、余额未知 | 照常浏览 | 不显示余额行 | 后端 `purchasable=null`，保持可点 |
| 有资格、余额不足 | 卡片显示“余额不足”并禁用 | 价格旁提示余额不足 | 禁用 |
| 目录加载 / 出错 | 面板内骨架 / 面板内错误 + 重试 | 保持框架 | — |
| 服务账号加载 / 出错 | 不受影响 | 账号列表骨架 / 错误 + 重试 | 保持原状态 |
| 下单提交中 | 保持选中 | 按钮“处理中…” | 禁用 |

## 5. 验收清单

- `npm run type-check`、`npm run build` 通过。
- 购买赠送路径内不再出现“库存 / 份数 / 锁定礼物”字样；无关的库存礼物 Tab 已移除。
- 卡片无库存行；无库存导致的禁用消失；禁用只来自资格或后端可购结论。
- 余额字段缺失时 UI 正常工作，不出现 “0” 或 “—” 式伪造余额。
- 1440×900、1920×1080 下桌面无页面滚动；工作台分栏与荣誉页一致（5:3，内部滚动，收礼账号与价格固定底部）。
- 1200px 起切换为整屏栅格，<1200px 单列堆叠，无横向溢出。
- 搜索、推荐/全部、分页、切换服务账号、取消绑定后的状态清理均保持现有行为。
- 下单 → 支付 / 取消 / 重试动作在账号中心可用；`?orders=game` 可直接打开游戏订单。
- 键盘可操作：卡片单选组、服务账号单选组；`prefers-reduced-motion` 下无过渡与呼吸动画。

## 6. 实施顺序

1. 后端：钱包余额读取、缓存与金额解析。
2. 后端：服务账号余额字段、游戏可购状态、移除 `available_gifts` 与列表库存刷新。
3. 前端：类型与 API 层透传 `provider_steam_id`。
4. 前端：可选卡片、选择面板、结算面板与 12×12 骨架。
5. 前端：账号中心订单切换与深链。
6. 清理库存文案与错误映射，更新 README 与本文。
7. 回归：类型检查、生产构建、后端导入与解析自测。

## 7. 风险与取舍

- **履约仍走旧库存流程。** 本轮只做“字段与界面”，下单接口仍按原有礼物副本锁定；余额可购但无副本时，前端显示中性错误“当前服务账号暂时无法完成下单”。下一阶段再切换预扣与购买赠送。
- **不做前端余额算术。** 币种、折扣、服务账号钱包币种可能不一致，前端比较容易出错；可购结论由后端给出，前端只展示与映射。
- **余额来自账户页解析。** Steam 没有钱包余额 API，账户页结构变化会导致读取失败；失败按 `unknown` 降级并隐藏余额行，不影响其它账号与浏览。
- **订单入口移到账号中心。** 游戏页少一处订单区，换来工作台高度与单屏稳定；从游戏页跳转多一步。
- **公开目录仍待定。** 购买赠送目录目前要求登录；是否像荣誉页一样匿名可浏览，需要后端权限改造，不纳入本轮。

## 8. 已确认与后续

已确认：

1. 余额放在服务账号信息里，由 `gift-providers` / `gift-eligibility` 返回，带币种与格式化字符串。
2. 前后端协同：后端按余额返回 `purchasable`，前端展示余额并按结论禁用；下单错误仍由前端映射兜底。
3. 订单放账号中心，复用现有订单组件，用“游戏赠送 / 社区荣誉”切换并支持 `?orders=game`。
4. 本轮只做字段与界面，履约后接。

后续（下一阶段）：

1. 已接入：创建订单按服务账号余额预扣，取消 / 超时 / 解绑释放。
2. 已接入：支付后匹配库存副本赠送；没有副本时自动用服务账号钱包购买，失败保持
   `paid` 并可重试。
3. 购买赠送目录是否匿名可浏览。

## 9. 实施记录

2026-11-29 已落地：

- 后端新增 `steam_service.fetch_wallet_balance()`：服务账号商店会话请求账户页，解析 `header_wallet_balance`；金额拆分为最小货币单位与币种。`service_accounts.cached_wallet_balance()` 提供 60 秒缓存，失败降级为 `unknown` 并短缓存，避免反复回源。
- `GiftProviderOut` / `GiftEligibilityOut` 增加 `balance_status`、`balance_cents`、`balance_currency`、`balance_formatted`、`balance_error`。
- 游戏列表 / 推荐 / 详情接受 `provider_steam_id`，移除 `available_gifts`，改为 `purchasable` / `purchase_block_reason`；列表不再刷新服务账号礼物库存。
- 前端游戏页改为 12×12 工作台：可选游戏卡 + 右侧服务账号 / 收礼账号 / 应付与购买；库存与锁定礼物文案清除；订单区移到账号中心。
- 账号中心新增“游戏赠送 / 社区荣誉”订单切换与 `?orders=game` 深链。
- 验证：`npm run type-check`、`npm run build` 通过；后端 `py_compile`、`app.main` 导入、余额解析与可购状态单测通过。
