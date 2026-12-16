# 挣钱路线图 · v4 网页版留档

这是一个职业养成 App 的 **v4 网页版**。它现在仍然能用；长期会由 GPT 主导开发的新 App 接替，这个仓库只做两件事：**备份**和**小补丁**。

## 打开

发布链接：**https://wenshen111.github.io/career-app-v4/**

手机上用 Chrome 打开 → 右上角 ⋮ → 「添加到主屏幕」，之后就像一个 App 一样从桌面点开。

## 数据存在哪

- 所有记录存在**这台设备的浏览器**里（开了自动同步时，另有一份在你的私有仓库）（localStorage：`wsr4-state`、`wsr4-hist`、`wsr4-ledger`、`wsr4-model`、`wsr4-feed`）。
- 仓库里**没有**任何个人数据，也没有任何密钥。路线、项目、加成数字、地区备注在私有仓库的 `routes.json`（见下面「v4.3」）。
- 换设备、换浏览器、清浏览器数据之前，先在 App 顶部点「备份」→「导出备份」，得到 `wsr4-backup-YYYYMMDD.json`；到新设备上「导入备份」即可。

## 目录

| 路径 | 内容 |
| --- | --- |
| `web/` | App 本体：`index.html`、`data-loader.js`（从私有仓库读路线数据）、`app.js`、`map.json`（地图，只有国家轮廓） |
| `tests/fixtures/routes.fixture.json` | 测试用的假路线数据（不是真的） |
| `.github/workflows/pages.yml` | 把 `web/` 发布到 GitHub Pages |
| `.github/workflows/pages-smoke.yml` + `tests/smoke.mjs` | 冒烟测试：起静态服务器，用 Playwright 点导出、导入、「完成了」对话 |

## v4.1 加了什么

- 顶部「备份」：导出 / 导入备份文件。导入前列出会被覆盖的每一项（现在 → 备份里），要连点两次才写入。
- 「说一句」里只说「完成了」也行：App 先问是哪一个，再问做到哪一步，最后给常用操作：划到完成、等结果、不考虑、回头再说。按钮和打字都能回答。这是本机规则，不是 Claude 或 GPT 在回答。
- 今日页多了「等结果 · 回头再说」一栏，情报站多了「等结果」分栏，随时能拉回。
- 修炼项目只能「等结果」或「回头再说」，不能「不考虑」：那会改成功率，而这个仓库不改算法。

本地跑测试：`npm i --no-save playwright && npx playwright install chromium && node tests/routes.mjs && node tests/smoke.mjs && node tests/sync.mjs`

## v4.2 自动同步（换设备数据也在）

数据存进**你自己的私有仓库** `wenshen111/career-app-data` 里的 `wsr4.json`，每台设备设置一次：

1. 在 GitHub 新建仓库 `career-app-data`，选 **Private**。
2. 建一个只能碰这个仓库的令牌：GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token。Repository access 选 *Only select repositories* → `career-app-data`；Permissions → Repository permissions → **Contents: Read and write**；其他都不给。
3. App 顶部「备份」→「自动同步」，粘贴令牌，点「连接」。

- 令牌只存在那台设备的浏览器里（`wsr4-sync`），不进备份文件，不进同步文件，不进这个公开仓库。
- 打开 App、切回前台时先拉云端；本机改动 2–3 秒后自动传上去。
- 两台设备都改过时，后改的算数，另一份留在本机 `wsr4-sync-conflict`，不会凭空消失。
- 第一次连接时如果本机和云端都有数据，会让你选用哪一份。
- 填的仓库如果是公开的，App 会拒绝连接。
- 在 claude.ai 里打开时由 Claude 的云端同步，这里不用设置。

## v4.3 路线数据挪进私有仓库

路线、项目、加成数字、地区备注、地图上的城市不再放在这个公开仓库里，改放在私有仓库 `career-app-data` 根目录的 `routes.json`（格式就是原来的 `DATA` 对象，城市点多一个 `xy` 坐标）。

- 打开 App 时 `web/data-loader.js` 用令牌读 `routes.json`：已经开了自动同步的设备直接用 `wsr4-sync` 里的令牌；没开的会出一个表，填一次仓库和令牌（存在本机 `wsr4-routes-access`，不碰同步设置）。
- 读到的那份缓存在本机 `wsr4-routes`，下次打开先用缓存马上打开，后台再取新的。
- 填的仓库如果是公开的，会拒绝。
- 改路线数据：直接改私有仓库里的 `routes.json`。

## 改动规则

- 不改成功率算法，不改 `routes.json` 里的数字。
- 公开仓库里不写任何个人信息（路线、学校、城市、背景都不写）；测试只用假数据。
- 纯浏览器 API，不加任何依赖。
- 每次补丁把右上角版本号加一位小版本（v4.1、v4.2…）。

## 天气背景 demo（独立页，不影响 App）

打开：**https://wenshen111.github.io/career-app-v4/weather-demo.html**（`?s=snow` 这样可以直接看某一种）

- `web/weather/v3/`：GPT 的 v3 分层素材，原 PNG 不压不缩。每种天气一个目录（`01_sunny` … `16_cyclone`），里面是 L00–L90 各层 PNG 和 `layer_config.json`；`textures/` 是云、雾、沙尘、气旋的原生纹理；`weather_manifest.json` 是总清单。
- `web/weather/weather.mjs`：定位 + Open-Meteo（免费、不要 key）→ 16 种状态；`applyWeather(容器, 状态)` 只加载这一种天气的图层，按 `layer_config.json` 叠加并按各层 motion 参数动。UI 放在同一个容器里、`z-index ≥ 1` 就盖在天气上面。
- `web/weather/fx.mjs`：每种天气的签名动效（流星、分形闪电、涟漪、溅水、积雪、冰雹弹跳、冰晶闪、风痕、沙墙、底部热折射、环形雨等），叠在 v3 图层之间，同一套 1440×3120 坐标。
- 定位被拒/失败 → 按本地时间用晴日或晴夜；接口挂了 → 用上次结果（只存在本机 `wsr4-weather`，位置只留两位小数）。
- 测试：`node tests/weather.mjs`

## 新 App 功能底座（web/v5/，独立页，不影响 v4）

打开：**https://wenshen111.github.io/career-app-v4/v5/**

按《App页面规划_v3》第一批做的功能和数据，视觉全是占位（虚线框 = 等 GPT 的定稿图）。

- **今日**：右上角天气气泡（`web/assets/weather-bubbles/`，GPT 的 16 张统一裁边缩到 512px，原图在 `original/`，跟着当前天气换），天气背景（直接用 `weather/weather.mjs` + `assets/weather/engine.mjs`，不改它们）、我的形象（占位，连点三下 = 今天状态好，精力 +1）、快捷输入 + 确认卡、倒计时、今天的事、情报里的建议待办。
- **办事处 · 情报站**：信箱是一叠卡（点开 / 长按放办公桌 / 下拉往后排 / 左滑归档），办公桌、关注、档案柜是列表；右上「撤销」。卡片右下是来源（C / G），点一下看他当天早上写的看法，再点「深挖」带着这条去问他。
- **办事处 · 学校**：课程容器的地基。考试时间只存一条（`events`），今日倒计时和课程页读同一条。结课后整门课搬进记忆（不复制）。
- **钱包**：本周 / 本月 / 今年结余、近六个月、本月分类、存钱目标、记录（删了能撤销）。
- **成长**：只按有效操作记（读完一条情报、处理一条、勾掉一件、记一笔……），不记停留时长。
- **设置**：天气、同步、备份、联络器默认、从 v4 补账。

数据：

- 本机 `wsr5-db`（整份）、`wsr5-ui`、`wsr5-feedcache`（公开情报的缓存，不同步）。v4 的 `wsr4-*` 只读不改。
- 第一次打开自动把 v4 的账、待办、情报状态搬过来。
- 同步和 v4 用同一个私有仓库，写 `wsr5.json`；这台设备在 v4 里连过同步就直接借用那份令牌。
- 情报来自 career-feed 的两个 raw 文件，用那边的合并库合成一张（`web/v5/vendor/feed/`，来源见 SOURCE.md）。
- 数据模型说明在 `web/v5/js/model.js` 开头。

测试：`node tests/v5.mjs`
