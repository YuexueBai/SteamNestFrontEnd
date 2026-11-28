# 账号中心与 Steam 绑定流程：实现细节清单

> 状态：已实现（2026-11-26）。实现落点与偏差见 README「账号中心与 Steam 绑定」。
> 设计源文件：`design/account-center-color.html`、`design/account-center-wireframe.html`。
> 关联：`docs/community-awards-public-and-media-plan.md`、`docs/design-rules-copy-density.md`。
> 范围：账号中心页面、可复用的 Steam 绑定流程、解绑、支付时的绑定触发。
> 不在范围：管理后台（`admin.html`）、荣誉定价管理、好友/游戏页面的具体业务实现。

## 0. 核心诉求与结论

1. **绑定流程是一个独立组件**，不依赖账号中心、路由或支付页面。
2. **两个触发点共用同一份流程实现**：
   - 账号中心：显式点击「绑定 Steam 账号」，在页面内展开绑定流程；
   - 支付/送出时：已登录但未绑定，用户点击支付才弹出绑定遮罩，绑定成功后继续原操作。
3. **浏览与选择不设门槛**：页面加载、登录成功都不自动弹绑定；未绑定用户可以先看目录、选商品、选荣誉。
4. **解绑只出现在账号中心**，并且必须二次确认；支付弹层、荣誉页都不提供解绑入口。
5. **绑定状态单一事实来源**：新增 `steamBinding` store，账号中心、绑定弹层、荣誉页、后续游戏/好友页都读它。

## 1. 用户流程

### 1.1 账号中心主动绑定

```text
账号中心（已登录）
  └─ Steam 账号卡：未绑定
       └─ 点击「绑定 Steam 账号」
            └─ 展开 SteamBindFlow（输入 → 预览 → 确认绑定）
                 └─ 成功：卡片切到已绑定，toast「Steam 账号绑定成功。」
```

- 输入支持：17 位 SteamID64、`steamcommunity.com/profiles/<id>` 链接、`STEAM_0:1:...`、`[U:1:...]`。
- 只有预览确认后才调用 `POST /steam/binding`，确认前不写库。
- 绑定成功后，后端会异步让服务账号发起好友请求；账号中心只显示一句提示，不轮询好友请求。

### 1.2 支付时触发绑定（不阻塞体验）

```text
未绑定用户浏览 / 选择（正常）
  └─ 点击「送出」「购买并赠送」等最终动作
       ├─ 未登录：先登录遮罩
       │    └─ 登录成功 → 回到原步骤 → 仍未绑定 → 打开绑定遮罩
       └─ 已登录未绑定：打开绑定遮罩
            ├─ 绑定成功：关闭遮罩 → 继续原动作（荣誉页重新拉 offer → 打开确认弹层）
            └─ 用户取消：关闭遮罩 → 不创建订单、不发请求，保留选择与滚动位置
```

- 账号中心不是支付时的必经中转，支付弹层直接完成绑定。
- 荣誉页可额外提供「去账号中心绑定」次链接，但不是默认路径；跳转后待处理意图由现有 `sessionStorage` 保留。
- 绑定弹层关闭后不显示错误 toast；只清掉本次支付意图（荣誉页调用 `cancelPendingCheckout()`）。

### 1.3 解绑

```text
账号中心 → 已绑定卡片 → 点击「解绑 Steam 账号」
  └─ 解绑确认弹层（列出后果）
       └─ 确认 → DELETE /steam/binding → 本页卡片切回未绑定，全局绑定状态广播
```

## 2. 状态模型

### 2.1 全局绑定状态

```ts
type SteamBindingStatus = 'idle' | 'loading' | 'bound' | 'unbound' | 'error'

interface SteamBindingState {
  status: SteamBindingStatus
  account: SteamAccount | null   // { steam_id, bound_at }
  error: string                  // 仅 status === 'error' 时有值
}
```

约束：

- `error` 不能被当成 `unbound`：读取绑定失败时，支付入口应显示错误与重试，不能直接打开绑定流程，避免重复绑定触发 409。
- 登录态恢复后调用一次 `load()`；`load()` 并发合并，只发一个 `GET /steam/binding`。
- 退出登录、任何接口返回 401 时调用 `clear()`，并关闭所有绑定/登录弹层。

### 2.2 展示矩阵

| 绑定状态 | 账号中心 | 支付入口 | 荣誉页目标条 |
| --- | --- | --- | --- |
| `idle` / `loading` | 骨架 | 先 `load()`，期间禁用按钮 | 加载中 |
| `unbound` | 未绑定卡 + 「绑定 Steam 账号」 | 打开绑定遮罩 | 「未绑定」+ 去绑定 |
| `bound` | SteamID64、绑定时间、资料链接、解绑 | 直接继续结算 | 显示收礼账号 + 管理绑定 |
| `error` | 错误文案 + 重试 | 错误文案 + 重试，不打开绑定 | 错误 + 重试 |

### 2.3 绑定流程内部状态

```ts
type BindStep = 'input' | 'previewing' | 'preview' | 'binding'
```

| 状态 | 主按钮 | 可关闭 | 说明 |
| --- | --- | --- | --- |
| `input` | 查询账号 | 是 | 输入为空时禁用 |
| `previewing` | 查询中… | 是（请求可被忽略） | 只读预览，不写库 |
| `preview` | 确认绑定 | 是 | 展示头像/昵称/SteamID64/资料链接 |
| `binding` | 绑定中… | 否 | 已发出的写请求，忽略 Esc/遮罩/关闭按钮 |

- 从 `preview` 返回 `input` 时保留原输入，允许改错重查。
- 每次打开流程重置：输入、预览、错误、busy。
- 绑定成功后立即关闭流程并 toast，不额外做「成功页」；交互更短，也避免和支付成功弹层叠加。

## 3. 组件与文件结构

```text
src/
  api/
    steam.ts                     # 绑定相关请求（从 awards.ts 迁出 fetchSteamBinding）
  types/
    steam.ts                     # SteamAccount / SteamBindPreview / SteamBinding
  stores/
    steamBinding.ts              # 全局绑定状态与动作
  composables/
    useIdentityGate.ts           # 登录 + 绑定守卫，供支付类动作复用
  components/
    steam/
      SteamBindFlow.vue          # 独立流程：输入 → 预览 → 确认绑定
      SteamBindPreview.vue       # 预览卡片（头像/昵称/资料链接）
      SteamBindDialog.vue        # 原生 <dialog> 薄封装，内嵌 SteamBindFlow
      SteamAccountCard.vue       # 账号中心的绑定状态卡
      UnbindSteamDialog.vue      # 解绑确认弹层
    account/
      AccountCenterPage.vue      # 账号中心页面
    layout/
      AppShell.vue               # 全局宿主：登录遮罩 + 绑定遮罩 + 页面出口
  router/
    index.ts                     # /account 路由（依赖应用骨架模块）
```

职责边界：

- `SteamBindFlow.vue`：只负责输入、预览、确认、错误展示；不读路由、不读 Pinia、不发 toast；成功后 `emit('bound', account)`。
- `SteamBindDialog.vue`：只负责 `<dialog>`、滚动锁定、Esc/遮罩关闭、焦点还原；不做请求。
- `AccountCenterPage.vue`：展示账号与绑定卡；未绑定时内嵌 `SteamBindFlow`；解绑与退出登录。
- `AppShell.vue`：唯一挂载 `SteamBindDialog` 和 `LoginDialog` 的地方；提供 `promptBind()` 给支付页。
- `steamBinding` store：唯一调用绑定接口、唯一持有绑定状态的地方；流程组件不直接改 store，由宿主在 `bound` 事件里写。

## 4. 后端契约

| 方法 | 路径 | 请求 | 响应 | 前端用途 |
| --- | --- | --- | --- | --- |
| GET | `/steam/binding` | Bearer | `{ bound, steam_account: { steam_id, bound_at } \| null }` | 启动/账号中心/支付守卫 |
| GET | `/steam/binding/preview?steam_id=` | Bearer | `{ steam_id, personaname, avatar_url, profile_url }` | 绑定前确认，不写库 |
| POST | `/steam/binding` | `{ steam_id }` | `201 { steam_id, bound_at }` | 确认绑定 |
| DELETE | `/steam/binding` | Bearer | `204` | 解绑（幂等） |

重要事实：

- `SteamAccountOut` **只有 `steam_id` 与 `bound_at`**，没有昵称和头像。账号中心已绑定卡只展示 SteamID64、绑定时间、资料链接；预览页才展示昵称/头像。
- 绑定成功响应同样不带昵称/头像。不要用预览数据伪造持久化展示；如后续需要，另开后端字段扩展（见第 12 节）。
- 预览接口在已绑定时返回 `409`，不会返回当前绑定账号的资料。
- `DELETE /steam/binding` 即使未绑定也返回 204，前端按成功处理。
- 解绑后服务端会：撤回待处理好友请求、取消未支付游戏订单并释放库存、清除 Steam 好友缓存；赠送记录与已支付订单保留。

### 4.1 错误文案映射（补进 `api/http.ts`）

| 后端 detail / 状态 | 前端文案 | 处理 |
| --- | --- | --- |
| `Invalid SteamID64`（400） | SteamID64 格式不正确，请检查输入。 | 输入框内联 |
| `Steam profile was not found`（404） | 未找到该 Steam 资料，请检查账号或链接。 | 输入框内联 |
| `This account already has a bound Steam account`（409） | 当前账号已绑定 Steam，请先在账号中心解绑。 | 刷新绑定状态并关闭流程 |
| `This Steam account is already bound to another account`（409） | 该 Steam 账号已绑定到其他站点账号。 | 输入框内联 |
| `Steam account binding conflict`（409） | 绑定冲突，请刷新绑定状态后重试。 | 刷新绑定状态 |
| `Steam Web API is not configured; cannot verify the Steam account`（503） | 服务器未配置 Steam Web API，暂时无法校验账号。 | 流程内联 |
| `Steam Web API rejected the account lookup; check STEAM_API_KEY`（502） | Steam Web API 拒绝了查询，请联系管理员检查 API Key。 | 流程内联 |
| `Unable to verify the Steam account with Steam right now; try again later`（502/504） | 暂时无法向 Steam 校验账号，请稍后重试。 | 流程内联 |
| 401 | 登录状态已失效，请重新登录。 | 清会话 → 关闭流程 → 打开登录 |
| 网络错误 | 无法连接到服务器，请确认后端服务已启动。 | 流程内联 |

## 5. API 与类型

### 5.1 `src/types/steam.ts`

```ts
export interface SteamAccount {
  steam_id: string
  bound_at: string
}

export interface SteamBindingResponse {
  bound: boolean
  steam_account: SteamAccount | null
}

export interface SteamBindPreview {
  steam_id: string
  personaname: string | null
  avatar_url: string | null
  profile_url: string | null
}

export type SteamBindingStatus = 'idle' | 'loading' | 'bound' | 'unbound' | 'error'
```

- `SteamAccount` 目前定义在 `types/awards.ts`，迁移到 `types/steam.ts` 后从 `awards.ts` 重导出，避免破坏现有导入。
- `fetchSteamBinding` 从 `api/awards.ts` 移到 `api/steam.ts`；`api/awards.ts` 重导出或改引用，二者只留一处实现。

### 5.2 `src/api/steam.ts`

```ts
fetchSteamBinding(token): Promise<SteamBindingResponse>
previewSteamBinding(token, steamId): Promise<SteamBindPreview>
bindSteamAccount(token, steamId): Promise<SteamAccount>
unbindSteamAccount(token): Promise<void>
```

要求：

- 所有请求走现有 `apiRequest`，Token 放 `Authorization` 头，不拼 URL。
- `steamId` 原样提交（`encodeURIComponent` 由 `apiRequest` 调用方处理），支持链接与 STEAM_0 格式；归一化以预览响应为准。
- `POST` 只提交 `preview.steam_id`，不提交用户原始输入，保证展示与写库是同一个账号。

## 6. `stores/steamBinding.ts`

```ts
status: Ref<SteamBindingStatus>
account: Ref<SteamAccount | null>
error: Ref<string>

load(force?: boolean): Promise<void>       // 并发合并；force 忽略现有加载
bind(steamId: string): Promise<SteamAccount>
unbind(): Promise<void>
setBound(account: SteamAccount): void      // 弹层/内嵌流程成功后统一写
setUnbound(): void
clear(): void                              // 退出登录、401
```

实现要求：

- `load()`：
  - 未登录：`clear()` 后返回；
  - 已有 `loading` Promise：复用；
  - 成功：`bound ? 'bound' : 'unbound'`，写 `account`；
  - 401：清 auth 会话与自身状态，交给宿主打开登录；
  - 其他错误：`status='error'`，保留旧 `account`（若有）但不当作未绑定。
- `bind()`：调用接口成功后 `setBound()`；409「已绑定」时先 `load(true)` 再抛错给流程。
- `unbind()`：204 后 `setUnbound()`；失败保留已绑定状态并抛错。
- 退出登录 watch（放在 `AppShell`）：`auth.isAuthenticated` 变 false → `steamBinding.clear()`。
- 解绑成功后的派生状态清理：由各业务 store 监听 `status` 从 `bound` 变为 `unbound` 时清空（荣誉页已有 `bound` prop watch；后续好友/游戏/订单 store 照此实现）。账号中心不直接清别人的缓存。

## 7. `SteamBindFlow.vue` 细节

### 7.1 Props / Emits

```ts
props:
  context?: 'account' | 'checkout'   // 只影响副标题文案
  initialSteamId?: string
  autofocus?: boolean = true
emits:
  bound: [account: SteamAccount]
  cancel: []
  previewed: [preview: SteamBindPreview]   // 可选，宿主调试/埋点用
```

- 不接收 `open`；由宿主决定显示/隐藏。
- 不调用 toast；错误在组件内 `aria-live` 区域展示。
- 成功时先 `emit('bound', account)`，由宿主决定关闭并提示。

### 7.2 交互细则

- 输入：`trim()` 后非空才允许提交；`maxlength=256`；Enter 提交；不做 17 位数字的硬校验（链接/STEAM_0 是合法输入）。
- 预览：请求期间禁用输入与提交；成功后进入 `preview`，主按钮聚焦。
- 预览卡：头像加载失败回退首字母；昵称/ID 用文本插值；只接受 `http(s)` 的资料链接，外部链接 `target="_blank" rel="noopener noreferrer"`。
- 确认：只提交预览返回的 `steam_id`；绑定期间禁用关闭、Esc、遮罩点击。
- 返回：`preview` → `input`，保留输入，清空预览与错误。
- 打开/每次重开：重置所有本地状态。
- 文案：
  - 标题「绑定 Steam 账号」
  - 说明「站点账号负责登录，Steam 账号负责好友与赠礼。一个站点账号只能绑定一个 Steam 账号。」
  - `context='checkout'` 副标题「绑定后才能继续送出/下单。」
  - 预览标题「确认要绑定的 Steam 账号」
  - 预览提示「请确认昵称与头像属于你的 Steam 账号；确认后才会写入绑定。」

### 7.3 可访问性

- 原生 `<dialog>` + `showModal()`，`aria-labelledby` 指向标题，滚动锁定与焦点还原复用 `LoginDialog` 的模式。
- 错误区 `role="alert"`；按钮 busy 时 `aria-busy`。
- 关闭按钮 `aria-label="关闭绑定"`；Esc 在 `binding` 状态下被吞掉。

## 8. `AccountCenterPage.vue` 细节

### 8.1 页面结构

```text
账号中心
├─ 账号卡：用户名、登录有效期、退出登录
├─ Steam 账号卡（SteamAccountCard）
│   ├─ loading：骨架
│   ├─ unbound：说明 + 「绑定 Steam 账号」按钮 → 展开 SteamBindFlow
│   ├─ bound：SteamID64、绑定时间、Steam 资料链接、解绑按钮
│   └─ error：错误文案 + 重试
└─ 绑定流程成功后的提示：服务账号会自动发起好友请求，可在「好友」页查看
```

- 页面不包含荣誉定价管理（`/admin/awards/pricing` 不迁入用户端）。
- 页面不请求好友请求状态；只给一句说明与「去好友」链接，避免账号中心耦合好友模块。
- 退出登录复用 auth store；成功后清空绑定 store，页面回到未登录提示。
- 未登录访问 `/account`：页面显示「登录后管理账号」+ 登录按钮，不硬跳转；登录成功后就地加载绑定状态。

### 8.2 未绑定卡文案

- 标题「尚未绑定 Steam 账号」
- 说明「绑定后可接收好友请求、社区荣誉与游戏礼物。浏览和挑选不需要绑定。」
- 主按钮「绑定 Steam 账号」

### 8.3 已绑定卡文案

- 状态「已绑定」
- `SteamID64：<code>`
- `绑定时间：<本地化时间>`
- 链接「在 Steam 中查看资料」→ `https://steamcommunity.com/profiles/{steam_id}`
- 次按钮「解绑 Steam 账号」（危险样式）

### 8.4 解绑确认

`UnbindSteamDialog.vue`：

- 标题「解绑 Steam 账号」
- 正文「解绑后，社区荣誉、游戏赠送等依赖 Steam 账号的功能将不可用，直到重新绑定。」
- 后果列表（与后端行为一致）：
  - 服务账号尚未处理的好友请求会被撤回；
  - 未支付的游戏订单会被取消，锁定的礼物库存会释放；
  - 已同步的 Steam 好友缓存会被清除；
  - 赠送记录与已支付订单会保留。
- 主按钮「确认解绑」（危险），次按钮「取消」；请求中「解绑中…」并禁止关闭。
- 成功后：关闭弹层、`steamBinding.setUnbound()`、toast「已解绑 Steam 账号。」、停留在账号中心。
- 失败：弹层内联错误，保持已绑定状态。
- 解绑入口只在这里；荣誉页的「换绑/管理绑定」跳转到 `/account`，不直接调用解绑。

## 9. 支付时的绑定守卫

### 9.1 宿主接口

`AppShell.vue` 挂载唯一的 `SteamBindDialog`，并提供：

```ts
interface SteamBindPrompt {
  /** 已绑定直接返回账号；未绑定打开遮罩；用户取消返回 null。 */
  promptBind(options?: { context?: 'checkout' }): Promise<SteamAccount | null>
}
```

- 并发调用复用同一个 Promise，避免重复弹层。
- 未登录时先打开登录遮罩；登录成功后再打开绑定遮罩；登录取消返回 `null`。
- 绑定成功写 `steamBinding.setBound(account)` 并返回账号。
- 关闭遮罩返回 `null`，不写任何业务状态。

### 9.2 荣誉页对接（现有契约）

保持 `CommunityAwardsPage` 现有事件：

```text
未绑定点击「送出」
  → guardCheckout() 持久化 pendingCheckout
  → emit('bind-steam')
  → AppShell: promptBind({ context: 'checkout' })
       ├─ 成功 → pageRef.resumeAfterAuth()
       └─ 取消 → pageRef.cancelPendingCheckout()
```

- `AppShell` 从 store 计算 `:bound` 与 `:steam-account` 传给荣誉页：
  - `status === 'bound'` → `true`
  - `status === 'unbound'` → `false`
  - `idle/loading/error` → `null`（页面自行查询或显示加载/错误）
- 绑定成功后 store 先更新，再调用 `resumeAfterAuth()`；页面会重新拉 offer 并恢复确认弹层。
- 荣誉页 `rebind` 事件改为路由跳转 `/account`，不再实现换绑弹层。

### 9.3 后续页面约定

游戏商店、好友/赠送等需要绑定的动作统一使用：

```ts
const account = await gate.promptBind({ context: 'checkout' })
if (!account) return            // 保留当前页面与已填内容
// 继续下单/赠送
```

禁止在页面挂载、登录成功、路由进入时自动调用 `promptBind()`。

## 10. 应用骨架接入

账号中心依赖应用骨架，但可以先独立开发：

- 路由（建议先 `createWebHashHistory`，兼容现有静态托管与 `#/account`）：`/account` → `AccountCenterPage`。
- 导航增加「账号」；未登录也显示导航，账号页内处理登录提示。
- `AppShell` 持有 `LoginDialog`、`SteamBindDialog` 与 `promptBind()`；`App.vue` 只保留临时宿主直至骨架完成。
- 启动顺序：`auth.restore()` → 若已登录 `steamBinding.load()`；页面不得自行重复请求绑定（荣誉页通过 props 接收）。
- 全局 401：`auth.clearSession()` + `steamBinding.clear()` + 关闭两个弹层；业务页各自重置。

## 11. 边界与异常

| 场景 | 期望行为 |
| --- | --- |
| 用户连点「确认绑定」 | 请求中禁用按钮，只发一次 POST |
| 预览后另一标签页完成绑定 | POST 409 → 刷新绑定状态、关闭流程、提示已绑定 |
| 输入另一个账号已绑定的 SteamID | 409 → 输入框内联「已绑定到其他站点账号」，不写库 |
| 绑定过程中网络中断 | 流程内联错误，保持输入/预览，可重试；先 `load(true)` 确认是否已写入 |
| 读取绑定失败（非 401） | 账号中心显示错误+重试；支付入口不打开绑定流程 |
| 用户在支付弹层取消 | 不创建订单、不发请求、保留选择；不弹错误 toast |
| 绑定成功后页面刷新 | 绑定状态从 `GET /steam/binding` 恢复；待处理荣誉订单从 sessionStorage 恢复 |
| 解绑时有未支付游戏订单 | 后端取消并释放库存；前端刷新绑定状态并清派生缓存 |
| 登录过期时正在绑定 | 401 → 清会话、关闭流程、打开登录；不把 Token 或 SteamID 写进 URL |
| 重复解绑 | 后端 204 幂等，前端按成功处理 |
| Steam 资料昵称为空 | 预览显示 SteamID64；头像回退首字母 |
| 恶意昵称/链接 | 只用文本插值；资料链接仅允许 `http(s)`；外链加 `noopener noreferrer` |

## 12. 明确不做 / 待定

- **不迁入**：荣誉定价管理（`X-Admin-Token`，属于管理能力，建议迁到 `admin.html`）。
- **不做换绑弹层**：解绑→重新绑定都在账号中心完成。
- **不展示已绑定昵称/头像**：当前 `SteamAccountOut` 没有这两个字段。要展示需后端扩展（新增列或在绑定时缓存资料），本期先用 SteamID64 + 绑定时间 + 资料链接。
- **不自动轮询好友请求**：绑定后只提示「服务账号会自动发起好友请求」。
- **路由模式待定**：hash 兼容性最好；若应用骨架统一用 history，则本页跟随。
- **账号中心内嵌 vs 弹层**：推荐未绑定卡内嵌 `SteamBindFlow`，支付时用 `SteamBindDialog` 包裹同一个流程；若想减少布局工作，也可两处都用弹层，但组件结构不变。

## 13. 实现顺序（勾选清单）

### 阶段 0：类型与 API 归位

- [ ] 新建 `src/types/steam.ts`，迁移 `SteamAccount`，`types/awards.ts` 重导出。
- [ ] 新建 `src/api/steam.ts`：`fetchSteamBinding`、`previewSteamBinding`、`bindSteamAccount`、`unbindSteamAccount`。
- [ ] `src/api/awards.ts` 改引用，避免重复定义。
- [ ] `src/api/http.ts` 补齐第 4.1 节错误文案。
- [ ] `npm run type-check` 通过。

### 阶段 1：全局绑定状态

- [ ] 新建 `src/stores/steamBinding.ts`，实现 `load / bind / unbind / setBound / setUnbound / clear`。
- [ ] 并发 `load()` 合并；`error` 不降级为 `unbound`；401 清会话。
- [ ] `AppShell`（或临时 `App.vue`）在登录恢复后调用 `load()`，退出登录时 `clear()`。

### 阶段 2：独立绑定流程

- [ ] 新建 `SteamBindFlow.vue`：四态、预览、错误、返回、busy 禁用。
- [ ] 新建 `SteamBindPreview.vue`：头像回退、文本插值、外链安全。
- [ ] 新建 `SteamBindDialog.vue`：原生 dialog、Esc/遮罩、滚动锁、焦点还原；`binding` 中禁止关闭。
- [ ] 在临时宿主验证两种挂载：账号页内嵌 + 支付弹层。

### 阶段 3：账号中心

- [ ] 新建 `SteamAccountCard.vue`：loading / unbound / bound / error 四态。
- [ ] 新建 `UnbindSteamDialog.vue`：后果列表、危险按钮、busy、错误内联。
- [ ] 新建 `AccountCenterPage.vue`：账号卡、Steam 卡、退出登录、未登录提示。
- [ ] 绑定/解绑成功后 store 与页面状态同步；解绑只保留在账号中心。
- [ ] `SteamID64` 用等宽字体；时间本地化；资料链接新窗口打开。

### 阶段 4：支付触发与荣誉页对接

- [ ] `AppShell` 提供 `promptBind()`，并发合并、登录链、取消返回 `null`。
- [ ] 荣誉页 `bind-steam` → `promptBind` → 成功 `resumeAfterAuth()` / 取消 `cancelPendingCheckout()`。
- [ ] 荣誉页 `rebind` → `/account`；删除「换绑」占位提示。
- [ ] 从 store 传 `:bound` / `:steam-account` 给荣誉页，减少重复请求。
- [ ] 验证未登录→登录→绑定→确认弹层的完整链，无循环弹层。
- [ ] 为后续游戏/好友页导出 `useIdentityGate` 的使用约定（文档即可，不提前实现业务）。

### 阶段 5：收口

- [ ] 检查所有绑定请求都走 `apiRequest`，无 Token/SteamID 进入 URL 或日志。
- [ ] 检查绑定弹层与登录弹层不会同时打开（打开一个前关闭另一个）。
- [ ] README 增加账号中心与绑定流程说明，并链接本文件。
- [ ] `npm run build`（含 `vue-tsc`）通过。

## 14. 验收场景

1. 未登录浏览荣誉目录，点击「送出」→ 登录 → 未绑定 → 绑定弹层 → 绑定成功 → 自动重新拉 offer 并打开确认弹层。
2. 已登录未绑定，在支付弹层点取消 → 无订单、无错误 toast、选择仍在。
3. 账号中心未绑定卡展开流程，输入个人资料链接 → 预览显示昵称/头像 → 确认 → 卡片切到已绑定。
4. 输入格式错误、资料不存在、Steam 已绑定他人、服务端未配置 API Key，四种错误都在流程内可读且可重试。
5. 账号中心解绑 → 确认弹层列出后果 → 成功后卡片回到未绑定；再进荣誉页目标条显示未绑定、订单区锁定。
6. 绑定/解绑/退出后刷新页面，账号中心状态与服务端一致。
7. 键盘：输入框自动聚焦、Enter 查询、Esc 关闭可关闭步骤、焦点在关闭后回到触发按钮。
8. 绑定中禁止关闭；连点只发一次 POST。
9. 移动端 375px 宽度下弹层不溢出，预览卡与按钮可操作。
10. `npm run type-check` 与 `npm run build` 通过。
