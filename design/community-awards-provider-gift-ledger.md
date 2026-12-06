# 社区荣誉：服务账号「可赠送快照」后端交接

> **Status: Archived（历史交接稿；后端权威集合已按 `giftable_reactionids` / `gifted_reactionids` 落地，文内 `gift_status` 建议未采用）**

## 一句话

每个服务账号用自己的 Cookie 查一次「当前还能送哪些荣誉」，后端把结果随 offer 返回；前端不再靠收礼人账号的 `obtained` 推断，也不依赖本地历史。

## 为什么这样更合适

- 公开目录不知道收礼人是谁，个人化 offer 现在用 `obtained_reactionids` 判断，等于在查收礼人账号；而且 offer 没加载时前端只能显示灰色 `unknown`。
- 服务账号侧本来就能看到点数余额和可赠送的荣誉，直接返回这个集合最接近真实能力。
- 本地 `localStorage` 历史只是换设备就丢的兜底，不应该作为权威。

## 建议字段

在 `GET /steam/awards/offer` 的 `providers[]` 中增加：

```json
{
  "steam_id": "7656119...",
  "nickname": "服务账号 A",
  "points": 12000,
  "available_points": 9000,
  "reserved_points": 0,
  "selectable": true,
  "reason": "ok",

  "giftable_reactionids": ["123", "456"],
  "gifted_reactionids": ["789"],
  "gift_status": "ready",
  "gift_status_updated_at": "2026-11-29T15:30:00+08:00"
}
```

语义：

- `giftable_reactionids`：该服务账号当前还能赠送的荣誉 ID（满额点数下）。前端用它直接判断卡片可不可点、圆点绿不绿。
- `gifted_reactionids`：可选，只包含已成功交付的项，用来把文案区分为「已赠送」；没有这个字段时，前端可以把不可赠送统一显示为「不可赠送」。
- `gift_status`：`ready | syncing`，查询点数/可赠送列表进行中时返回 `syncing`，前端圆点橙色呼吸。
- `gift_status_updated_at`：最近一次查询时间。
- `available_points` / `reserved_points` 保持现有语义，前端仍用 `available_points` 做选中后的动态剩余点数扣减。

## 关键分歧：查询带不带收礼人

### A. 查询带收礼人（最理想）

服务账号按「目标 Steam ID」查可赠送列表，返回的集合已经排除了该收礼人已有/已赠送的项。

- `giftable_reactionids` 为空 → 前端圆点橙色、所有卡片禁用。
- 不需要查收礼人资料的 `obtained_reactionids`。
- `gifted_reactionids` 只用于文案区分，可以后补。

### B. 查询只反映服务账号能力（不带收礼人）

只拿得到点数余额和可负担的荣誉列表，不区分收礼人。

- 圆点只能表达「这个账号还有点数和可买的荣誉」，无法表达「这个收礼人已经全有了」。
- 这时需要后端用站内订单（订单里有 target）补一份 `gifted_reactionids`，前端才能按收礼人禁用。
- 如果业务上允许同一荣誉重复赠送，则 B 就够了，前端只需要点数预算。

## 前端消费方式

- 圆点：
  - `pending`：offer 加载中，或该 provider `gift_status === 'syncing'`。
  - `available`：`giftable_reactionids` 非空。
  - `unavailable`：为空，或 provider 被硬阻断。
  - `unknown`：没有 offer / 没有收礼人（未登录、未绑定、公开目录）。
- 卡片：
  - 不在 `giftable_reactionids` → 禁用；在 `gifted_reactionids` → 文案「已赠送」；否则按「点数不足 / 账号不可用」。
  - 在 `giftable_reactionids` 内，再按 `available_points - 已选合计` 做动态禁用；选中后买不起的立刻变灰，取消后恢复。
- 本地历史 `steamnest.awards.giftHistory.v1` 降级为兜底，后端字段稳定后可以删除。

## 验收场景

- 服务账号对当前收礼人已无可赠送项：`giftable_reactionids: []`，前端橙色圆点、卡片全禁用。
- 服务账号仍有可赠送项：绿色圆点，列表内按剩余点数动态禁用。
- 查询进行中：`gift_status: "syncing"`，圆点橙色呼吸。
- 新订单待支付：不进入 `gifted_reactionids`；交付成功后进入；取消/失败不进入。
- 两个服务账号互不影响：A 送过的荣誉，B 仍可出现在自己的 `giftable_reactionids` 里。
- 不再依赖查询收礼人 Steam 资料的已获得列表。

## 需要后端确认

1. 服务账号查询是否带收礼人 Steam ID（A 还是 B）。
2. 如果带，返回的可赠送集合是否已排除收礼人已拥有/已赠送项。
3. 如果不带，是否愿意用站内订单补 `gifted_reactionids`。
4. `gift_status` 是每个账号独立，还是整个 offer 一个总状态。
5. 公开目录没有收礼人，是否继续显示 `unknown`；如果不显示状态，前端保持灰色。
