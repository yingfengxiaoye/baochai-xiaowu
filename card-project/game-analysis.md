# 原作游戏分析 — WRECK IT!（用于兴趣卡移植）

- 原包版本：`wreck-it 0.1.0`（包内 `README.txt` 记录 `sha256:f714a6...`）
- 源码目录：工作区 `3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/game/`
- 技术栈：Three.js（本地裁剪 bundle）+ Rapier 0.19.3 刚体物理（1.50MB WASM）+ 原生 DOM/HTML/SVG UI + Web Audio。

## 核心玩法与证据文件

1. **改造委托**（`physics.js` `missions`/`campaign`、`main.js` `go/verifyCommission/win`）
   - 8 个场景：`campaign = [0,1,5,2,6,7,8,9]`（街角咖啡馆、巷尾书店、旧厂房、山顶旅馆、西岸码头、空中画廊、云端公寓、市立图书馆）。
   - 每关 2 组配额目标（拆柱/拆墙/指定楼层等），`Model.goals` 与 `m.eligible` 判断达标；`m.balance(f)` 用凸包与重心余量计算稳定性；`m.failed()` 判断倾倒失败。
   - 操作：点构件 `m.begin(i)` → 按材质强度挥锤若干次或重锤 → `m.strike(power)` 移除刚体碰撞体并使后续部件进入坍塌 → 达标后「验收」获胜（验收前 `verifyCommission` 预模拟最多 540 步防止抢点已倾楼）。支持 `m.snapshot()/restore()/undo()` 撤回。
2. **限时生存**（`main.js` 定时与轮次逻辑、`trial.js`、`quake.js`、`sandbox.js` `Combo`）
   - `new Model(trialLayout, round, true, false)`，30 秒墙钟限制（`limitMs = 30000`，墙钟不受慢放影响），目标分 `targetScore(model, stage)`，连击窗口 3 秒（`Combo` windowSeconds=3），每 3 连破充能重锤；轮次配地震/大风/地基沉降（`waves`、`excite`、`revealSettlement`）。
3. **破坏沙盒**（`main.js` sandbox 分支、`sandbox.js`、`quake.js`、`prank.js`）
   - `new Model(labLayout, round, false, true)`，控制重力、速度、震一下、超级大锤、慢放、找目标与多种楼板平面布局（`plans.js` `plan(site, f)`）。
   - 附带阿柱视角（`walk.js`）与屏幕碎裂长按彩蛋（`prank.js`，卡面禁长按，兴趣卡中改为落地页按钮触发）。

## 原版输入与兴趣卡约束差异

- 原版桌面输入：`main.js` 1471–1600 行 pointer 长按连续砸、拖动转镜头、双指缩放、键盘快捷键；`walk.js` 摇杆控制移动。
- 兴趣卡（个人页作品）卡面只允许 `onClick`/`onTap`：因此卡面采用方案 A（用户已确认）——固定镜头单击候选承重柱，卡内重玩；摇杆/长按/拖动镜头保留到落地页。
- 渲染约束：官方 `@open-dy/threejs@0.1.1`（Three r160.1 scope）不含本地 bundle 的 `RoundedBoxGeometry`；`art.js` 有 3 处离屏 `document.createElement('canvas')` 生成 `CanvasTexture`（官方 scope 的 createElement('canvas') 返回主画布），需移植插件与改为平台上传纹理。
- 物理核心解耦良好：`physics.js`、`plans.js`、`interiors.js`、`strike.js`、`quake.js`、`trial.js` 不依赖 DOM；`Vector3` 仅用到 `set/applyQuaternion/add` 三方法。已将原版物理核心抽出并用抽离的原版 1.50MB WASM 在 Node 中做实例化/打击/快照恢复一致性测试通过。
- 音频：原版 `foley.wav`（24kHz 拼条，偏移见 `assets/cues.js`）与 `shorts.wav` 已切片编码为 6 个 MP3（总计 <45KB，远低于 15 个 MP3 上限），并经 `transfer-file` 上传至平台域名 `lf-aihub.douyinvod.com`（已核对在请求/下载白名单内）。BGM 使用宿主 `BgMusicUrl` + `BgmConfig` 统一播放。

## 版权与许可

- 代码 MIT（Copyright 2026 TAN-Yiyang / Game-Anything contributors）；美术、场景图集、音乐音效与封面 CC BY 4.0（`WRECK IT!` by TAN-Yiyang，https://creativecommons.org/licenses/by/4.0/）。
- 随包保留 LICENSE 与第三方声明，兴趣卡「关于/版权说明」以纯文本标明原作者、许可与修改内容（不做站外跳转链接）。
