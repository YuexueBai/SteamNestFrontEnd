# 游戏卡片加载态蒙板与动效

> 状态：已实施（2026-12-05），采用 **方案 A（8 点环状波浪 + 整卡半透明磨砂蒙板）**。
>
> 范围：`src/framework/RingDotLoader/`、`src/components/games/GameCard/`。
>
> 预览：`design/game-card-loading-overlay.html`，可实时对比 3 套业界点阵加载动效，并切换「蒙板范围 / 圆点配色 / 短文案 / 加载态开关 / 减弱动态效果」。

## 0. 结论

原实现在 `GameCard` 进入 `loading` 时，通过 `blockReasonText` 往 `.game-card__body` 底部动态追加一行 `'正在加载版本与 DLC…'`。正常卡片原本没有这一行，加载瞬间卡片整体增高约 22px，会直接把网格中同列下方的卡片向下顶开，形成明显的视觉抖动（layout shift）。

解决方案由两部分组成：

1. **几何锁定**：`loading` 状态不再向文档流追加文本行，改由卡片内部 `position: absolute; inset: 0` 的半透明磨砂蒙板承载加载反馈，卡片高度在点击前后保持 0px 位移。
2. **动效选型**：沿用项目零第三方 UI 库、纯 CSS 的「石墨 × 回执」体系，参考业界经典的 **SpinKit**（Tobias Ahlin）与 **SVG Spinners**（n3r4zzurr0）点阵加载规范，最终选定 **8 点环状波浪** 并沉淀为可复用组件 `RingDotLoader`。

## 1. 现状诊断

- **成因位置**：`GameCard.ts` 中 `blockReasonText` 对 `props.loading` 返回提示文案，触发 `GameCard.vue` 中 `<span v-if="blockReasonText" class="game-card__block-reason">` 条件挂载。
- **叠加问题**：`GameCard.css` 原先对 `.game-card.is-loading` 设置 `opacity: 0.78`，在卡片暗灰底色上视觉反馈偏弱，且如果未来在卡片上叠加加载器也会一并被拉暗。

## 2. 候选动效对比

| 方案 | 业界参考 | 形态与节奏 | 结论 |
| --- | --- | --- | --- |
| **A · 8 点环状波浪** | SpinKit Circle / `svg-spinners:8-dots-scale-rotate` | 8 个 5px 圆点围成 28px 圆环，按 `1.04s` 周期、`-0.13s` 相位差依次缩放高亮（`scale 0.72 → 1.15`，`opacity 0.22 → 1`） | **已选定**。居中重心最稳，与卡片 16:9 封面 + 底部信息区形成的矩形比例最协调 |
| B · 横向三点轻弹 | SpinKit Three Bounce / Linear | 3 个 6px 圆点水平排列，错峰 `0.14s` 上下轻弹 `-6px` | 备选，轻盈有节奏感，更适合行内或按钮内加载 |
| C · 横向四点原地呼吸 | Vercel / Radix 极简点阵 | 4 个 6px 圆点原地缩放与透明度波浪、零位移 | 备选，克制沉稳但辨识度略低于环状聚焦 |

## 3. 蒙板与视觉规范

- **覆盖范围**：整卡覆盖（`.game-card` 设 `position: relative`，`.game-card__loading-overlay` 设 `position: absolute; inset: 0; border-radius: inherit; z-index: 2`）。
- **材质**：`background: rgba(15, 15, 16, 0.72)` + `backdrop-filter: blur(3px)`，既压低底层信息干扰，又保留隐约的封面与选中态上下文。
- **配色**：圆点采用纸白 `var(--sn-paper, #ededed)`，辅助文案采用次级灰 `var(--sn-text-2, #a1a1a6)`（12px），避免把余烬橙 `--sn-accent` 滥用到非操作确认区域。
- **过渡**：通过 Vue `<Transition name="game-card-loading">` 控制 `opacity` 在 `180ms var(--sn-ease)` 内淡入淡出，且非加载卡片不常驻多余 DOM 与动画开销。
- **交互光标**：`.game-card.is-loading` 去掉整卡 `opacity: 0.78`，改为 `cursor: progress`。

## 4. 无障碍与语义约束

- **HTML5 合法性**：`GameCard` 根元素为 `<button>`，`RingDotLoader` 与蒙板层全部使用 `<span>`（短语内容），不引入块级 `<div>`。
- **读屏反馈**：卡片保留 `:aria-busy="loading || undefined"`，并在 `cardAriaLabel` 中拼接 `正在加载版本与 DLC`；视觉蒙板与点阵设 `aria-hidden="true"` 避免重复播报。
- **减弱动态效果**：在 `@media (prefers-reduced-motion: reduce)` 下，停止圆点脉冲动画并保留阶梯透明度静态圆环，同时取消蒙板淡入淡出过渡。

## 5. 落盘文件

- 可复用加载器：`src/framework/RingDotLoader/RingDotLoader.{vue,ts,css}`，并由 `src/framework/index.ts` 导出。
- 卡片集成：`src/components/games/GameCard/GameCard.{vue,ts,css}`。
