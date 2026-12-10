# 社区荣誉媒体运维

> 适用对象：`/awards-media/`（荣誉图标）与 `/avatars/`（用户 / 服务账号头像）。
> 同步脚本：`scripts/awards/`；开发期映射：`vite.config.ts` 的 `awardsMediaDevPlugin`。

## URL 布局

```text
# 荣誉图标：release 原子发布，可回滚
/awards-media/still/{reactionid}.png?v={icon_version}
/awards-media/animated/{reactionid}.png?v={icon_version}
/awards-media/current.json

# 头像：独立目录，后端运行时与同步脚本共用
/avatars/users/{steam_id}-{hash}.{ext}
/avatars/providers/{steam_id}-{hash}.{ext}
/avatars/manifest.json
```

- 图标文件名稳定，靠 `?v=icon_version` 失效缓存；头像用内容寻址文件名，可长缓存。
- 头像按 `users` / `providers` 分目录，同一 SteamID 两边互不覆盖；`manifest.json` 记录 `{ name, path }`，服务账号没有头像也会保存名称。
- 前端每会话读取一次 `current.json` 与 `avatars/manifest.json`；图标失败回退 `VITE_AWARD_IMAGE_VERSION`，头像缺失回退 `avatar_url`，再回退首字母。接口返回的本地头像路径优先于静态清单。

## 环境变量

```bash
VITE_AWARD_IMAGE_BASE=/awards-media   # 可选，默认 /awards-media
VITE_AWARD_IMAGE_VERSION=             # 可选，current.json 读取失败时的图标版本兜底
VITE_AVATAR_BASE=/avatars             # 可选，默认 /avatars
```

后端头像缓存（`backend/app/avatar_store.py`）：

```bash
AVATAR_STORAGE_DIR=                   # 头像目录；本地默认 <仓库>/avatars，Docker 建议 /data/avatars
AVATAR_PUBLIC_BASE=/avatars           # 写进接口 URL 的公开前缀
```

## 同步

同步脚本以 `GET /steam/awards/catalog`（或离线 JSON）为唯一事实来源：

```bash
# 从公开目录同步（推荐）
npm run awards:sync -- --catalog-url http://127.0.0.1:8000/steam/awards/catalog

# 离线导出（头像默认写到 <out>/../avatars）
npm run awards:sync -- --catalog-file ./tmp/catalog.json --out .awards-media
npm run awards:sync -- --catalog-file ./tmp/catalog.json --avatar-dir ./avatars

# 只校验 / 只看差异
npm run awards:verify -- --out .awards-media --catalog-file ./tmp/catalog.json
npm run awards:sync -- --catalog-file ./tmp/catalog.json --dry-run

# 回滚（只回滚荣誉图标；头像不参与 release）
npm run awards:rollback -- --list
npm run awards:rollback -- --version 2026-11-20T02-00-00Z-9f8e7d
```

常用参数：

- `--out`（默认 `.awards-media`）、`--avatar-dir`（默认 `<out>/../avatars`）、`--concurrency 4`、`--timeout 15000`、`--retries 3`
- `--force`：忽略 HTTP 元数据做全量校验，哈希相同仍不替换
- `--skip-avatars`：只同步图标，头像沿用上一版
- `--prune`：把已下架图标移到 `trash/<date>/`，过期头像移到 `avatars/.trash/<date>/`。
  它会从旧 release 中移走图标文件，回滚到旧 release 时可能缺资源；需要完整回滚时改用 `--keep`。
- `--keep 3`：保留最近 3 个 release
- `--publish link|copy`：POSIX 符号链接 / Windows 无权限时的目录复制
- `--dry-run`：只打印差异，不写文件

行为要点：

- 先发条件 GET；304 不下载、不替换，只更新 `state.json.checked_at`。
- 200 先校验 PNG/JPEG/WebP、大小与尺寸，再用 `sha256` 决定是否替换。
- 图标无变化不生成 release、不切换 `current`；头像有变化仍单独落盘。
- `still` 失败且无旧文件：中止发布，保留 `current`，退出码非 0。
- `animated` / 服务账号头像失败只降级：静态图 / 远端 `avatar_url` / 首字母。
- 写头像清单前会重读现有 `manifest.json`，保留后端写入的 `users` 条目与目录外的服务账号条目。
- 每次运行写 `sync-report-<timestamp>.json`，失败不静默。

## 开发环境

- `vite.config.ts` 的 `configureServer` 中间件把 `/awards-media` 映射到 `.awards-media/current/`，把 `/avatars` 映射到 `avatars/`；文件不存在时返回 404，不回落到 SPA。
- `.awards-media/` 与 `avatars/` 的运行时内容已加入 `.gitignore`，只提交目录占位。
- `npm run dev:joint` 会把后端 `AVATAR_STORAGE_DIR` 指向前端仓库的 `avatars/`。
- 需要验证真实 Nginx 的缓存头与 404 行为时，可在 `vite.config.ts` 临时把 `/awards-media`、`/avatars` 代理到 `http://127.0.0.1:8080`。

## 生产 Nginx

Nginx 静态资源与反代规则以 **`SteamNest/deploy/nginx-allinone.conf`** 为唯一事实来源，本仓库不再维护 `deploy/` 配置。

缓存口径（供核对）：

- `/awards-media/` alias 到 `.../current/`：图标带 `?v=` 时长缓存；无版本号时退化为 7 天，避免旧图被 `immutable` 钉住；`current.json` 使用 `no-cache`。
- `/avatars/` alias 到独立目录：头像文件无条件长缓存；`manifest.json` 使用 `no-cache`。
- 两者都关闭目录列表、限制请求方法。

从旧路径 `/awards-media/avatars/` 迁移：

```bash
sudo mkdir -p /srv/steamnest/avatars/users /srv/steamnest/avatars/providers
sudo mv /srv/steamnest/awards-media/current/avatars/providers/* \
  /srv/steamnest/avatars/providers/
npm run awards:sync -- --catalog-url https://<host>/steam/awards/catalog \
  --out /srv/steamnest/awards-media --avatar-dir /srv/steamnest/avatars
```

确认新路径可用后，旧的 `current/avatars/` 可手动删除。
