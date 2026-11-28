# SteamNest 设计源文件

> 定位：用户端设计稿与可复用视觉基准。实现代码在 `src/`，规格在 `docs/`。
> 视觉体系：graphite × ember（石墨 × 余烬橙）。
> 范围：只覆盖用户端；不含管理后台。

## 文件

| 文件 | 用途 |
| --- | --- |
| `account-center-color.html` | 账号中心主视觉稿（先看这份）。白底评审板 + 深色产品面，含状态控制台与主题色板。 |
| `account-center-wireframe.html` | 账号中心无色结构稿。用于信息架构、状态矩阵与文案密度评审。 |
| `game-gifting-wireframe.html` | 游戏赠送无色结构稿。购买赠送 / 库存礼物两个 Tab，含资格六态、订单四态与不依赖路由的服务账号好友悬浮窗。 |

两份都是单文件 HTML，无外部依赖，直接双击打开。宽屏时控制台在右侧，窄屏时排在图纸下方。

## 覆盖状态

账号中心（`account-center-wireframe.html`）：

- 页面：未登录 / 读取中 / 未绑定 / 已绑定 / 读取失败
- 流程：关闭 / 输入 / 查询中 / 预览 / 绑定中 / 错误展示
- 弹层：支付绑定遮罩 / 解绑确认
- 注记：编号 1–7，可在控制台开关

游戏赠送（`game-gifting-wireframe.html`）：

- 分区：购买赠送 / 库存礼物
- 身份与开关：未登录 / 读取中 / 未绑定 / 已绑定；`game_shop` 开 / 关
- 资格：可赠送 / 好友不足 / 未添加好友 / 无法确认（允许 / 拒绝）/ 检查失败 / 检查关闭
- 弹层：确认下单（含实时价格读取与库存冲突）/ 添加服务账号好友（内嵌绑定）/ 绑定 Steam / 登录
- 订单：待支付 / 已支付待赠送 / 已赠送 / 已取消
- 库存礼物：已加载 / 库存为空 / 读取失败 / 好友为空
- 注记：编号 1–9，可在控制台开关

## 主题 token

生产值的唯一来源是 [`src/styles/graphite.css`](../src/styles/graphite.css)。下表用于设计复用与评审对照。

| Token | 值 | 用途 |
| --- | --- | --- |
| `--sn-bg` | `#141415` | 页面底色 |
| `--sn-band` | `#171718` | 顶栏 / 下沉带 |
| `--sn-surface` | `#19191b` | 卡面 |
| `--sn-surface-top` | `#1c1c1e` | 卡面渐变顶部、浮层 |
| `--sn-step-1` | `#0f0f10` | 输入槽、下沉控件 |
| `--sn-step-2` | `#232325` | 次级按钮、选中底 |
| `--sn-step-3` | `#2a2a2d` | 头像底、控件 |
| `--sn-step-4` | `#333336` | 悬停 |
| `--sn-text` | `#ededed` | 正文 / 纸白 |
| `--sn-text-2` | `#a1a1a6` | 次级正文 |
| `--sn-text-3` | `#85858b` | 元信息 |
| `--sn-paper` | `#ededed` | 主按钮底 |
| `--sn-paper-ink` | `#101011` | 主按钮字 |
| `--sn-accent` | `#e2603c` | 余烬橙：焦点、状态点、当前步骤 |
| `--sn-accent-soft` | `rgba(226, 96, 60, 0.14)` | 橙色浅底 |
| `--sn-danger` | `#e5484d` | 危险语义 |
| `--sn-danger-text` | `#f0a3a6` | 危险文字 |
| `--sn-danger-soft` | `rgba(229, 72, 77, 0.14)` | 危险浅底 |
| `--sn-success` | `#4cc38a` | 成功 / 已绑定 |
| `--sn-success-soft` | `rgba(76, 195, 138, 0.12)` | 成功浅底 |
| `--sn-kraft` | `#f1f1ef` | 评审板牛皮纸 |

配色规则：主按钮用纸白，不铺橙色；橙色只做焦点、状态点、当前导航与当前步骤；大面积保持石墨与纸白。卡面不画 1px 描边，层次靠明度差与渐变。

## 复用约定

1. 新页面先复制 `account-center-color.html`，保留外层评审板、状态控制台和注记机制，只替换 `.artboard` 内的产品面。
2. 结构或文案评审先用 `account-center-wireframe.html`，确认后再转有色稿。
3. 生产组件只引用 `--sn-*` token，不要把设计稿里的十六进制值直接抄进组件。
4. 形状：卡片 `14px`、控件 `8–9px`、弹层 `14px`；主按钮高 `38px`，输入框高 `44px`，弹层宽 `460px`（小屏取 `calc(100vw - 24px)`）。
5. 字体：沿用 `--sn-font` / `--sn-mono`；正文 380，标题与按钮 460，品牌 520。
6. 文案密度遵循 [`docs/design-rules-copy-density.md`](../docs/design-rules-copy-density.md)：一处一事实，状态用视觉，错误就近只出现一次。
7. 评审板的编号圆点、色板和状态控制台属于设计工具，不要搬进产品页面。

## 与实现对应

| 设计区域 | 实现 |
| --- | --- |
| 顶部导航 / 登录与绑定遮罩 / 路由出口 | `src/components/layout/AppShell.vue` |
| 账号卡、Steam 卡、解绑、退出 | `src/components/account/AccountCenterPage.vue` |
| Steam 绑定四态卡 | `src/components/steam/SteamAccountCard.vue` |
| 输入 → 预览 → 确认绑定 | `src/components/steam/SteamBindFlow.vue` |
| 预览卡 | `src/components/steam/SteamBindPreview.vue` |
| 支付绑定遮罩 | `src/components/steam/SteamBindDialog.vue` |
| 解绑确认 | `src/components/steam/UnbindSteamDialog.vue` |
| 绑定状态单一来源 | `src/stores/steamBinding.ts` |

## 相关文档

- [账号中心与 Steam 绑定实现清单](../docs/account-center-and-steam-binding-plan.md)
- [文案密度与信息去重](../docs/design-rules-copy-density.md)
- [Steam 绑定测试交接](../docs/steam-binding-test-handoff.md)
- [主题 token 源文件](../src/styles/graphite.css)

## 维护

- token 变更时同步三处：`src/styles/graphite.css`、本页 token 表、`account-center-color.html` 内的主题覆盖层。
- 无色稿保持灰阶，不随主题色更新；它只负责结构与状态。
- 设计稿不参与构建，不会被 Vite 打包。
