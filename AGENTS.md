# SteamNestFrontEnd — Agent Notes

## 形态

- Vue 3 SPA（Composition API + `<script setup>`）、Vite 8、TypeScript `strict`、Vue Router 5、Pinia 4。
- 后端为同级仓库 `../SteamNest`（FastAPI）。生产同源部署：前端只发 `/auth`、`/steam`、`/features` 同源请求；`VITE_API_BASE` 仅用于跨域场景。当前 `main` 分支为纯净线下人工审批版，支付宝全自动支付版独立保留在 `alipay-auto` 分支。
- 门禁：`npm run build`（`vue-tsc --noEmit && vite build`）必须通过。

## 命令

- `npm run dev`：本地开发；`npm run dev:joint`：同时拉起后端 uvicorn、Rust 商店读核心、用户端 Vite 与独立管理端 Vite（默认 5174）。
- `npm run verify`：`biome check` + `knip` + 文档一致性检查 + Vitest + 构建，提交前必过。
- `npm run deadcode`：单独运行 `knip`，查未用导出 / 文件。
- `STEAMNEST_BACKEND_URL` / `STEAMNEST_RUST_URL` / `STEAMNEST_FRONTEND_PORT` / `STEAMNEST_ADMIN_PORT` 等可覆盖；进程环境变量优先于 `.env.local`。
- `npm run awards:sync|verify|rollback`：同步、校验、回滚 `/awards-media` 与 `/avatars`（细节见 `docs/media-ops.md`）。

## 分层

- `src/framework/` 是底座：`BaseDialog`、`RingDotLoader`、`SmartImage`、`ToastHost`、`useAsyncResource`、`useBackoffPolling`、`useOrderCollection`、`useScrollLock`、`useToast`。新业务先复用，不要手写弹窗、轮询、图片回退或滚动锁。
- `src/composables/` 放业务复用逻辑（如 `useOrderItemShell`、`useGameWorkspace`、`useGameFriends`）；`src/stores/` 放唯一状态源；`src/utils/` 放纯函数。
- 组件按「同名目录 + `.vue` / `.ts` / `.css`」组织，逻辑放 `.ts`，模板只做绑定；订单列表/订单行共享外框放 `src/components/shared/`（`OrdersSectionShell`、`OrderItemShell`）；跨组件共享样式放 `src/styles/shared.css` 与 `src/styles/orders.css`，组件 `.css` 只留特有布局。
- 服务账号行展示模型集中在 `AwardProviderRow/ProviderRowContent.ts`（`PointsContent` / `BalanceContent` / `FriendshipContent` / `ProviderRowContent`），不依赖 Vue 或 DOM；`AwardsSettlePanel` 只接收统一的 `rowContents`，`AwardProviderRow` 只做渲染。

## 不可破坏的契约

- Token 存储键名与旧 vanilla 前端兼容；恢复顺序 `sessionStorage` → `localStorage`，再由 `GET /auth/me` 校验。
- 绑定状态以 `useSteamBindingStore` 为唯一事实来源；`error` 不得降级为 `unbound`。绑定用户资料统一经 `useBoundSteamProfile` 投影（`offer.target` → 绑定账号字段 → 头像清单 → SteamID），顶栏、目标栏与账号中心不得各自复制优先级。
- 受保护请求与账号级数据只使用 `authStore.validatedSession` / `sessionKey`：`sessionStatus === 'validating'` 时不得携带 token 或拉取个人化接口；账号切换 / 登出以 `sessionEpoch` / `sessionKey` 变化为边界先清空旧状态再加载新状态。
- 后端错误一律经 `src/api/http.ts` 归一化；不要直接展示英文 `detail`。
- 媒资：`/awards-media/` 为 release + `?v=`，`/avatars/` 为内容寻址 + `manifest.json`；用户条目需同时具备 `name` 与 `path` 才视为完整并触发 `AppShell` 补拉。Nginx 规则以后端仓库 `deploy/nginx-allinone.conf` 为准，本仓库 `deploy/` 不维护。
- 前端守卫只是体验层，鉴权、绑定、点数与余额必须由后端校验；不得内置 mock 数据进入构建。

## 视觉约束

- 设计 token 只在 `src/styles/graphite.css`（`--sn-*`）；主按钮纸白，选中态成功绿，`:focus-visible` 与小面积强调用余烬橙。
- 勾选标记统一 `.sn-tick`，组件只负责底色与尺寸，不要手写勾号偏移。
- 原生 `<dialog>` 必须 `width: fit-content`：fixed 定位下 `width: auto` 会撑满视口，`margin: auto` 失效。
- 渐进式可用：页面框架先渲染，loading / error 下沉到面板；未登录不请求个人化接口；图片先占位后替换。

## 文档纪律

- Code over prose：能用类型、Lint 或测试约束的规则不要写进文档。
- 注释只写 Why（业务边界、浏览器 / Steam 怪癖、时序前提、性能权衡），不写 What；禁止注释掉的代码。
- 改架构、命令或契约时同步 `README.md` 与 `AGENTS.md`。
