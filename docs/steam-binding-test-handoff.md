# Steam 绑定与好友请求：测试上下文交接

> 用途：交给空上下文测试 agent 使用。
> 关联：`docs/account-center-and-steam-binding-plan.md`、`design/account-center-wireframe.html`。
> 数据核验日期：2026-11-26（Steam 资料可见性可能随用户设置变化）。
> 范围：用户端 `/account` 与支付时的绑定守卫；不含管理后台。

## 0. 先读这三条

1. **这些 SteamID 只用于只读预览查询（`GET /steam/binding/preview`）。**
   不要对它们调用 `POST /steam/binding`。绑定成功后后端会用服务账号向该
   Steam 用户发起好友请求，等于给真实用户发骚扰请求。
2. 需要测试写操作（绑定、409、解绑）时，只能使用**团队自己控制的测试 Steam 账号**，
   不要使用下面名单里的 Valve 员工、主播或任何真实用户。
3. 当前前端**尚未实现**账号中心与绑定流程：没有 `src/api/steam.ts`、
   `src/stores/steamBinding.ts`、`SteamBindFlow.vue`、`AccountCenterPage.vue` 和路由。
   现有 `fetchSteamBinding` 仍在 `src/api/awards.ts`，`App.vue` 是临时宿主。
   因此本轮能测的是「线框稿状态机 + 计划可测性」，不是真实接口端到端。

## 1. 可用的 10 个 SteamID64

全部已通过 `https://steamcommunity.com/profiles/<id>?xml=1` 验证存在。
可见性为 XML 中的 `privacyState`。

| # | SteamID64 | 角色 / 昵称 | 可见性 | 建议用途 |
| --- | --- | --- | --- | --- |
| 1 | `76561197960287930` | Rabscuttle（Gabe Newell） | friendsonly | 最常用的规范样例；测好友列表受限、私密资料 |
| 2 | `76561197960301489` | Maniac | public | 标准成功预览；公开资料 |
| 3 | `76561198009246617` | sean-o（Sean Vanaman） | friendsonly | 仅好友可见；验证预览是否仍返回基础资料 |
| 4 | `76561198041710321` | J Bot（Jeremy Selan） | public | 标准成功预览；公开资料 |
| 5 | `76561197994871291` | T_Vidotto | public | 同时有自定义 URL `/id/tvidotto`，测链接输入 |
| 6 | `76561198036913483` | shirafaye | public | 公开资料；头像/昵称渲染 |
| 7 | `76561197974593417` | Mr. Hoten | public | 公开资料；较长昵称与空 realname |
| 8 | `76561197991751968` | pcoradio（philco） | private | 完全私密资料；关键边界样本 |
| 9 | `76561198012148855` | Vatyx | friendsonly | 仅好友可见；另一个私密边界样本 |
| 10 | `76561197970565175` | Alden | public | 公开资料；官方页面可交叉核对 |

辅助样本（不计入 10 个）：

- 不存在 / 拉取失败：`76561199999999999` → 期望 `404 Steam profile was not found`。
- 位数不足的非法输入：`7656119801234567`（16 位）→ 期望 `400 Invalid SteamID64`。
- 限制账号：`76561198000000000`（jolyne cujoh，limited account）→ 测限制账号是否被拒绝。
- 线框稿的示例 ID 已改为不存在的 `76561190000000000`，避免把真实账号当成已验证样例。

## 2. 同一账号的其它输入格式

用 #1 Gabe 做归一化对照（只读）：

```text
76561197960287930
https://steamcommunity.com/profiles/76561197960287930
https://steamcommunity.com/profiles/76561197960287930/
STEAM_1:0:11101
STEAM_0:0:11101
[U:1:22202]
```

用 #5 测自定义 URL：

```text
https://steamcommunity.com/id/tvidotto
```

注意：计划里明确支持 17 位 SteamID64、`profiles/<id>` 链接、`STEAM_0/1`、`[U:1:]`；
**自定义 `/id/<vanity>` 不在承诺范围内**，如果后端接受，应记录为额外能力，不要当成验收项。

## 3. 功能上下文摘要

### 3.1 接口

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/steam/binding` | 读取当前站点账号的绑定状态 |
| GET | `/steam/binding/preview?steam_id=` | 只读预览，不写库 |
| POST | `/steam/binding` | 写入绑定；只提交预览返回的 `steam_id` |
| DELETE | `/steam/binding` | 解绑；未绑定时也返回 204 |

### 3.2 前端状态

- 页面：`idle / loading / bound / unbound / error`；`error` 不得当成 `unbound`。
- 流程：`input / previewing / preview / binding` 四步；错误是内联展示态，不是独立 `BindStep`。
- `binding` 期间禁止关闭：X、Esc、遮罩点击都不响应；连点只发一次 POST。
- 成功后立即关闭流程并 toast，不做成功页。
- 支付遮罩与账号卡内嵌共用同一个 `SteamBindFlow` 实例。
- 支付弹层取消：不创建订单、不发请求、不弹错误 toast、保留选择与滚动位置。
- 解绑只在账号中心；二次确认并列出后果。

### 3.3 关键文案

- 未绑定标题：`尚未绑定 Steam 账号`
- 未绑定说明：`绑定后可接收好友请求、社区荣誉与游戏礼物。浏览和挑选不需要绑定。`
- 流程标题：`绑定 Steam 账号`
- 支付上下文：`绑定后才能继续送出/下单。`
- 预览标题：`确认要绑定的 Steam 账号`
- 预览提示：`请确认昵称与头像属于你的 Steam 账号；确认后才会写入绑定。`
- 400：`SteamID64 格式不正确，请检查输入。`
- 404：`未找到该 Steam 资料，请检查账号或链接。`
- 409 已绑定当前站点账号：`当前账号已绑定 Steam，请先在账号中心解绑。`
- 409 Steam 已绑定他人：`该 Steam 账号已绑定到其他站点账号。`
- 409 绑定冲突：`绑定冲突，请刷新绑定状态后重试。`
- 503：`服务器未配置 Steam Web API，暂时无法校验账号。`
- 502 API Key：`Steam Web API 拒绝了查询，请联系管理员检查 API Key。`
- 502/504：`暂时无法向 Steam 校验账号，请稍后重试。`
- 401：`登录状态已失效，请重新登录。`
- 网络：`无法连接到服务器，请确认后端服务已启动。`

### 3.4 已知实现不一致

`src/api/http.ts` 现有映射把 `Steam profile was not found` 译成「请检查绑定账号是否正确」，
与本清单的「请检查账号或链接」不同。该 key 同时被荣誉页使用，不要全局覆盖；
实现时应按场景选择文案，或在绑定流程内自行覆盖展示。

## 4. 建议测试矩阵

### A. 只读预览（10 个 ID 可直接用）

| 用例 | 输入 | 期望 |
| --- | --- | --- |
| A1 公开资料 | #2 / #4 / #5 / #6 / #7 / #10 | 200，返回 persona、avatar、profile_url、steam_id |
| A2 仅好友可见 | #1 / #3 / #9 | 若后端只调 `GetPlayerSummaries`，应返回基础资料；若被拒，记录为产品决策 |
| A3 私密资料 | #8 | 同上；重点确认不会误判为 404 |
| A4 资料链接 | `https://steamcommunity.com/profiles/76561197960287930` | 归一到同一 steam_id |
| A5 STEAM_0 / STEAM_1 | `STEAM_1:0:11101`、`STEAM_0:0:11101` | 均归一到 #1 |
| A6 `[U:1:22202]` | `[U:1:22202]` | 归一到 #1 |
| A7 不存在 | `76561199999999999` | 404 → 内联「未找到该 Steam 资料」 |
| A8 格式错误 | `7656119801234567` | 400 → 内联「SteamID64 格式不正确」 |
| A9 限制账号 | `76561198000000000` | 记录后端行为；若允许绑定，确认是否应允许 |

### B. 写操作（仅限自有测试账号）

| 用例 | 前置 | 期望 |
| --- | --- | --- |
| B1 首次绑定 | 站点账号 A 未绑定，预览自有 Steam 账号 S | 201；GET 变 bound；服务账号异步发好友请求 |
| B2 重复绑定 | A 已绑定 S | 409 已绑定；流程关闭并刷新状态 |
| B3 Steam 已绑他人 | 站点账号 B 绑定 S | 409；输入框内联「已绑定到其他站点账号」 |
| B4 并发 / 连点 | 绑定请求进行中 | 只发一次 POST；关闭与 Esc 失效 |
| B5 解绑 | A 已绑定 | DELETE 204；页面回到未绑定；好友请求撤回、未支付订单取消 |
| B6 重复解绑 | A 未绑定 | DELETE 仍 204；前端按成功处理 |
| B7 401 | Token 过期 | 清会话、关闭绑定弹层、打开登录；不把 Token/SteamID 写进 URL |
| B8 503 / 502 | 后端缺 API Key / Steam 拒绝 | 流程内联对应文案，可重试 |

### C. 线框稿状态机（当前可执行）

打开 `design/account-center-wireframe.html`，或在 DOM 环境里加载：

1. 页面五态：未登录 / 读取中 / 未绑定 / 已绑定 / 读取失败。
2. 流程四步：输入 / 查询中 / 预览 / 绑定中；错误为内联展示态（线框固定显示 404）。
3. 弹层：绑定遮罩 / 解绑确认；确认一次只出现一个。
4. 输入 → 查询账号 → 预览 → 确认绑定 → 已绑定 + toast。
5. 绑定中点 X / Esc / 遮罩：不应关闭；连点确认只发一次。
6. 解绑确认 → 解绑中禁用按钮 → 未绑定 + toast。
7. 注记开关：编号 1–7 与右侧/下方注记一一对应。
8. 窄屏 375：弹层不横向溢出，预览卡与按钮可操作。

## 5. 空上下文 agent 的任务

请按顺序执行：

1. 读 `docs/account-center-and-steam-binding-plan.md`、`design/account-center-wireframe.html`、
   本文件，以及 `src/api/awards.ts`、`src/App.vue` 了解现状。
2. 判断哪些测试现在能跑、哪些依赖后端或尚未实现；不要假装跑过真实接口。
3. 尽量用 DOM 环境实际驱动线框稿（jsdom 可装在临时目录），验证第 4C 节；
   无法安装时改为静态审查，并明确标注「未执行」。
4. 不要修改仓库文件；脚本与临时产物放 `outputs/` 或 `/tmp`。
5. 不要对这 10 个真实 SteamID 发起 POST 绑定。
6. 输出测试报告：环境、执行过的用例、通过/失败、缺陷（含文件与行号/选择器）、
   未覆盖项、下一步建议。控制在 900 字以内。

## 6. 来源

- Valve 官方人员页（公开 Steam 资料链接）：https://www.valvesoftware.com/en/people
- Steam 公开资料 XML：`https://steamcommunity.com/profiles/<steamid64>?xml=1`
- Gabe Newell 的 SteamID64 与格式对照：Wikidata P6945 / SteamDB 文档示例
- 线框稿：`design/account-center-wireframe.html`
- 实现清单：`docs/account-center-and-steam-binding-plan.md`
