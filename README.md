# SteamNestFrontEnd

SteamNest 前端的 Vue 重构工程。当前页面与能力：

- **社区荣誉 `/rewards`**：公开目录浏览、点数选择、结算与确认；
- **游戏赠送 `/games`**：基于服务账号钱包余额的购买赠送工作台；
- **账号中心 `/account`**：账号卡、Steam 绑定、奖励订单与游戏订单；
- **可嵌入组件**：`LoginCard` / `LoginDialog`，以及全局 `AppShell`（导航、登录/绑定弹层、Toast）；
- **本地化媒体**：`/awards-media/` 荣誉图标、`/avatars/` 用户与服务账号头像。

技术栈：Vue 3（Composition API + `<script setup>`）、Vite 8、TypeScript（`strict`）、Vue Router 5、Pinia 4。版本与依赖以 `package.json` 为准。

## 路由与启动

- HTML5 History 路由：`/` 重定向 `/rewards`（兼容历史 `/?tab=games` → `/games`，并自动清理 `/#/...` 书签）；生产由 `SteamNest/deploy/nginx-allinone.conf` 的 `try_files $uri $uri/ /index.html` 保障刷新不 404。
- `App.vue` 挂载 `AppShell`；`AppShell` 负责顶部导航、唯一 `LoginDialog` / `SteamBindDialog` / `ToastHost`，并 `provideIdentityGate()`。
- 启动顺序：同步水合本地会话 → 公开开关 / 头像清单并行读取 → `GET /auth/me` 校验会话 → 校验通过后才拉取绑定状态与各页面自己的数据。页面框架先渲染，loading / error 属于具体面板；已有数据时刷新不阻塞输入。
- 全局 `storage` 事件同步跨标签登录 / 登出与账号切换；`sessionEpoch` / `sessionKey` 变化时，`AppShell` 清理 `steamBinding`、关闭绑定弹层并作废旧账号状态。

## 身份与登录

- Token 沿用旧 vanilla 前端的键名：勾选「记住我」写 `localStorage`，否则写 `sessionStorage`（关闭标签页失效）。
- 启动恢复顺序 `sessionStorage` → `localStorage`；有未过期 Token 时同步水合、按已登录渲染，随后由 `GET /auth/me` 校验，401 时原地降级为匿名。
- 会话状态分为 `anonymous | validating | authenticated`：只有 `validatedSession` 非空（登录成功或 `/auth/me` 校验通过）时，受保护接口（`http.ts` 默认 Token、绑定、订单、资格、公开库存、个人 offer）才携带 Token 或开始加载；`validating` 期间页面只拉公开数据，避免 tokenless 401 风暴。
- `GET /auth/me` 顺带返回绑定的 Steam 账号（含后端解析的 `personaname` / `avatar_url`），用于水合 `steamBinding`，避免冷启动再串行请求 `/steam/binding`；`login()` 也等待这次同步完成，避免与 `AppShell` 重复拉取竞态。
- 绑定用户资料统一由 `useBoundSteamProfile` 投影：`offer.target`（最新值）→ `steamBinding.account` 的 `personaname` / `avatar_url` → `/avatars/manifest.json` 回退 → SteamID；荣誉页、游戏页与账号中心共用同一优先级。
- 持久化写入是幂等的（值一致时不写、只清非目标存储域、附属字段先于 token 写入），跨标签事件不会回环触发 `/auth/me` 或重复写入。
- `LoginCard` 只负责卡片（props / emits / expose 见组件类型），不依赖路由或大厅；`LoginDialog` 是原生 `<dialog>` 薄封装。宿主只挂一个实例，登录成功后关闭遮罩并调用页面的 `resumeAfterAuth()`。

## 账号中心与 Steam 绑定

- 绑定状态以 `steamBinding` store 为唯一事实来源：`idle | loading | bound | unbound | error`。
- `error` 不得降级为 `unbound`；读取失败只显示错误 + 重试。`load()` 并发合并，`force` 忽略进行中的请求；`setBound()` / `setUnbound()` / `clear()` / `bind()` / `unbind()` 均以代次作废在途请求，旧响应与旧错误不得覆盖更新状态；409 先 `load(true)` 再抛错。
- 401 统一由 `src/api/http.ts` 的 `onUnauthorized` 钩子触发 `authStore.handleUnauthorizedSession()`，由 `AppShell` 清理状态并打开登录。
- `SteamBindFlow` 预览调 `api/steam.ts`，确认写入走 `useSteamBindingStore().bind()`；流程 `input → previewing → preview → binding`，确认时只提交预览返回的 `steam_id`，`binding` 中禁止关闭、连点只发一次 POST。
- `SteamBindDialog` 用 `v-if="props.open"` 挂载 `SteamBindFlow`，每次打开均自动重置为干净初始态。

## 社区荣誉页

`CommunityAwardsPage` 只做页面内容区，不引用路由、不做跳转；由 `AwardsRoute` 薄路由包装，`/games` 复用同一页面的游戏模式。

访问模型：

| 能力 | 未登录 | 已登录未绑定 | 已登录已绑定 |
| --- | --- | --- | --- |
| 目录 / 价格 / 服务账号 | 可见 | 可见 | 可见 |
| 本地选择荣誉 | 可以 | 可以 | 可以 |
| “已下单 / 已赠送”标记 | 不显示 | 不显示 | 显示 |
| 收礼账号 | 引导登录 | 引导绑定 | 显示 |
| 送出 / 提交 | 引导登录 | 引导绑定 | 可用 |

- 主按钮拆两层：数据无效用原生 `disabled`；身份缺失仍可点击，文案为“登录后送出”“绑定 Steam 后送出”，点击只记录 `pendingCheckout` 并触发登录/绑定。
- 登录/绑定成功后宿主调用 `resumeAfterAuth()`：重读绑定 → 拉个人化 offer → 若仍有下单意图且选择有效，打开确认弹层。
- 浏览中 401：清个人状态，保留公开目录与选择，显示“登录状态已失效”，不自动弹登录。
- 归属归一化：`providers = offer?.providers ?? showcase?.providers ?? []`；公开目录没有 `reserved_points` 与个人化赠送集合，个人化 `ordered_reactionids` / `giftable_reactionids` / `gifted_reactionids` 均按当前服务账号独立返回。
- 服务账号圆点：`pending` 橙色呼吸、`available` 绿色、`unavailable` 橙色静态、`all_ordered` 灰色（该账号已为当前目标下单全部奖励）、`unknown` 灰色；选中与键盘焦点共用同一套 2px 描边 + 2px 偏移几何：选中未聚焦为成功绿，`:focus-visible` 为余烬橙并覆盖选中绿，不叠加也不改变行几何。
- 服务账号行（荣誉 / 游戏）共用 `AwardProviderRow/ProviderRowContent.ts` 纯展示模型生成点数、余额、好友操作、圆点与 tooltip / aria 摘要；组件只渲染统一 `ProviderRowContent`，切换标签不重置列表滚动位置，共用同高工具栏轨道与固定行几何。
- 卡片状态优先级：`gifted`（后端权威 `gifted_reactionids`）→ `ordered`（当前服务账号的 `ordered_reactionids`）→ 已选（永远可取消）→ `blocked` → `insufficient` → `enabled`。全选从空预算起按目录顺序贪心装填，切换服务账号时重新剪枝并保留仍可负担的项。
- 奖励订单只在 `/account` 展示与操作；本页创建成功后静默刷新 offer。

## 游戏赠送

- 页面挂载、登录成功、路由进入都不自动打开登录或绑定遮罩；直达 `/games` 不预拉社区荣誉目录或个人 offer。
- 未登录与已登录未绑定均可浏览、搜索、查看价格与实时可用余额；点击「购买」才走 `gate.promptBind({ context: 'checkout' })`，取消后列表、筛选与滚动位置不变。
- 余额与赠送资格随增强后的 `/steam/gift-providers` 一次返回（含 `available_formatted`、`reserved_cents`、`friend_request`）；可购状态由后端 `purchasable` / `purchase_block_reason` 决定，前端只展示与禁用，不做余额算术。
- 实时试算与状态管理收敛在 `useGameOptionPicker`（按 `providerId:optionKey` 绑定），`GamePurchaseDialog` 保持纯展示，避免重复调用 `POST /steam/games/quote`。
- 目录请求带代次号，快速切换推荐 / 搜索只接受最后一次响应并复位滚动条；游戏与奖励订单均复用 `useOrderCollection` 实现退避轮询与单动作互斥。
- 订单统一放账号中心，用「游戏赠送 / 社区荣誉」切换复用两套订单组件；`/account?orders=game` 可直接打开游戏订单。奖励与游戏订单行/列表共享 `components/shared/` 外框与 `useOrderItemShell`；游戏工作台逻辑收敛在 `useGameWorkspace` / `useGameFriends`。
- 当前 `main` 分支为纯净线下人工审批版：提交订单后进入「待审批」（`pending_payment`），不提前锁定服务账号余额或点数、永不自动过期，用户可随时主动撤单；管理员在线下核款后按时间顺序审批并触发发货。（完整的支付宝全自动收付款版独立保留在 `alipay-auto` 分支。）

## 媒体资源

图标 release、头像清单、同步 / 校验 / 回滚脚本与 Nginx 缓存口径见 [`docs/media-ops.md`](docs/media-ops.md)。

## 后端契约

- 公开接口：`GET /steam/awards/catalog` 与 `GET /features` 无需登录；`GET /steam/gift-providers` 可匿名读取账号与余额（登录且绑定时附带好友资格）。其余接口要求登录，个人化与下单还要求已绑定 Steam。
- 公开目录响应带 `Cache-Control: public, max-age=30`，进程内保留 5 分钟快照；Steam 读取失败时回退最近一次成功快照并标记 `stale: true`，只有完全没有快照时才返回 503。
- 服务账号对象带 `balance_status` / `balance_cents` / `balance_currency` / `balance_formatted`；余额读取失败降级为 `unknown`，前端隐藏余额行。
- 订单的英文 `error` 与接口 `code` / `detail` 统一在 `src/api/http.ts` 归一化（结构化 `code` 优先，英文 `detail` 兜底），未收录英文不直接展示。
- 前端守卫只是体验层，服务端仍必须校验登录、绑定、点数、余额与订单状态。本工程不内置 mock，测试数据不得进入生产构建。

## 开发

环境要求：Node `^20.19` 或 `>=22.12`（Vite 8）；联调后端需要 Python 3.12 与 `../SteamNest/backend/.venv`。

```bash
npm install          # 首次拉取依赖
npm run dev          # 本地开发（6 条公开商店读接口代理到 127.0.0.1:9200，其余代理到 127.0.0.1:8000）
npm run build        # 类型检查 + 生产构建
npm run type-check   # 仅类型检查
npm run lint         # Biome 静态检查
npm run test         # Vitest 单元测试
npm run deadcode     # knip 未用导出 / 文件检查
npm run verify       # lint + deadcode + 文档一致性检查 + 单测 + 构建（提交前必过）
npm run preview      # 预览构建产物
npm run dev:joint    # 同时拉起 Python、Rust、用户端 Vite 与管理端 Vite；Ctrl+C 一并结束
```

- 本机覆盖：复制 `.env.example` 为 `.env.local`，设置 `STEAMNEST_BACKEND_URL` / `STEAMNEST_RUST_URL` / `STEAMNEST_FRONTEND_PORT`（进程环境变量优先；当 `STEAMNEST_BACKEND_URL` 指向统一网关如 Nginx `:8080` 且未设 `STEAMNEST_RUST_URL` 时，所有接口统一走该网关）。
- `dev:joint` 可用 `STEAMNEST_BACKEND_DIR` / `STEAMNEST_BACKEND_PORT` / `STEAMNEST_RUST_PORT` / `STEAMNEST_FRONTEND_PORT` / `STEAMNEST_ADMIN_DIR` / `STEAMNEST_ADMIN_PORT` / `STEAMNEST_PYTHON` 调整；默认同时启动用户端 `:5173` 与管理端 `:5174/admin.html`，端口占用时只跳过对应服务，`--skip-backend` / `--skip-rust` / `--skip-frontend` / `--skip-admin` 可只起部分服务。

## 视觉与实现约束

- 设计 token 只在 `src/styles/graphite.css`（`--sn-*`），仅在 `main.ts` 引入一次。主按钮纸白；选中态（卡片勾选、服务账号选中描边、复选框、Tab 激活、输入框聚焦）使用成功绿 `--sn-success`；键盘 `:focus-visible` 与小面积强调保留余烬橙 `--sn-accent`。
- 勾选/选中标记统一用全局 `.sn-tick`：组件只负责底色、尺寸与动效，勾号由 `::after` 自动居中，不要手写 `left/top` 偏移。
- 原生 `<dialog>` 必须写 `width: fit-content`（不能用 `width: auto`）：fixed 定位下 `auto` 会撑满视口，`margin: auto` 失效导致面板贴左。
- 渐进式可用：页面框架先渲染；loading / error 下沉到面板；已有数据时刷新不阻塞输入；图片先占位后替换。
- 共享样式（面板、滚动指示、订单、按钮、输入框等）集中在 `src/styles/shared.css` 与 `src/styles/orders.css`；组件 `.css` 只保留组件特有布局。
- `docs/` 只保留现行运维与规则文档。
