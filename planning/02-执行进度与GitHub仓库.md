# 第 3 阶段执行进度记录（持续更新）

更新时间：2026-12-29

## 1. GitHub 私有仓库（已完成初始化）

- 仓库地址：https://github.com/yingfengxiaoye/baochai-xiaowu
- 所属账号：`yingfengxiaoye`（GitHub CLI 原本已登录此账号，token scopes 含 `repo`，已用 `gh auth setup-git` 配置凭据助手，未向用户索要密码或 Token）
- 可见性：**PRIVATE**（已通过 `gh repo view` 核验 `isPrivate: true`、`visibility: PRIVATE`）
- 远端分支：只有 `main`；远端标签：当前为空 `[]`
- 初始化基线提交（干净快照，非本地开发历史）：`b6b8e555a59866db1f31d8063fa60fd456a8b9d1`（81 个文件，约 20.27MB）
- 规则落实：
  - 工作区根目录的本地 Git 仓库**没有配置任何 GitHub remote**，日常 `git commit` 绝不会误推到 GitHub。
  - 只有执行 `node tools/github/publish-release.mjs --version vX.Y.Z --notes "..."`（或初始化 `--init`）才会从独立暂存仓库导出干净快照推到 GitHub `main`（可选 `--gh-release` 创建 GitHub Release）。
  - 发布脚本强制检查目标库为 PRIVATE、拒绝 force push 与覆盖远端已有标签，自动排除 `research-cache/`、`.git`、`node_modules`、`dist*`、`.tmp`、`.dycard`、`.env*`、日志，并扫描 Token/私钥与超大文件。

## 2. 用户方案确认结果（已归档进 `01-详细方案-v0.2.md`）

用户回复：`1 同意 2同意 3你决定 4、2`
- 品牌字段：`爆拆小屋` / Feed 顶部 `爆拆小屋挑战` / 宿主按钮 `开始拆楼` / 卡内入口 `挑战完整关`。
- 落地页 Hub 切换（无底部 TabBar），三模式全保留、一起首发。
- BGM（用户授权我方决定）：采用共用宿主循环 BGM（`landing_behavior: "continue"`），不叠播，落地页只播玩法音效 MP3。
- 卡面首关主题：**② 加班烦恼小屋**（轻松职场自嘲解压文案，不针对真实个人/公司、不涉人身威胁或血腥）。

## 3. 官方兴趣卡 CLI（已安装，待用户授权登录）

- 安装命令按官方安装指南执行（带官方 npm 源参数与 `--channel bwhd`），返回 `ok: true`。
- 安装版本：`0.1.24`；`interest-card-cli upgrade --check --json` 返回 `updateAvailable: false`，PATH 解析正常。
- 入口 skill 已安装并通过 `skill` 工具加载：`C:\Users\twl\.agents\skills\douyin-interest-card-cli\SKILL.md`。
- 已执行 `interest-card-cli login --platform creator --json`，返回 `status: "awaiting_authorization"`。
- 未使用 `--wait`（避免后台唤醒不确定性），授权链接按规范原样发给用户。

## 4. 授权登录与建卡（已于 2026-12-29 完成）

- 用户完成浏览器授权后，`login --platform creator --json` 返回 `ok: true`。
- `create --blank` 新建项目：`projectId = card_7724421581413419802_ext`，`status: seeded`，`previewReady: true`。
- `pull` 到 `F:\ocra\爆拆\card-project`（116 个初始文件，9 份工程内 skill 就绪）；已 `rename --name "爆拆小屋"`。
- `feed/feed-card.json` 已更新：`PlanName: 爆拆小屋 - 解压拆除核心内容投放计划`、`Button: 开始拆楼`（4字）、`RecommendReasonPrefix: 爆拆` + `RecommendReasonSuffix: 小屋挑战`（拼接 `爆拆小屋挑战` 6字）、`BgmConfig`（auto_play=true, landing_behavior=continue, bgm_ducking_volume=0.2），`PageURL` 由官方 `capability share-link --page-index pages/index/index` 生成回填。
- 工程模板已自带 `cardType: "post"`、`server_deploy_mode: "none"`、两域 Empty=true（平台 `status --runtime` 实测 `deployPolicy.deployMode = none`），与纯前端零后端方案一致。

## 5. 0 号技术验证（沙箱静态校验与浏览器端到端已通过）

### 已完成的关键适配与实测结果

1. **物理核心与 WASM 解耦**
   - 将原版 `physics.js`（Model）、`plans.js`、`interiors.js`、`strike.js`、`quake.js`、`trial.js` 抽成纯 JS 共享核心（`Vector3` 替换为仅含 `set/applyQuaternion/add` 的 20 行纯类）。
   - 从原版 `vendor/rapier.js` 抽出原版 1.50MB（1,569,588 字节）WASM 存为 `card-project/public/physics/rapier.wasm`（SHA256 `1ce1c8c4...`），复制 `rapier-tt.js` 绑定改为 `setWasmInstantiator` 外部注入（JS 绑定从 2186KB 降到 **142KB**）。
   - 注入本地 `Date.now()` 单调时钟替换 `__wbg_now`/`__wbg_performance` 依赖（修复沙箱逻辑层 `performance` 缺失导致的 WASM `unreachable` 陷阱）。
   - `TTWebAssembly` 在真机 TT 运行时使用；沙箱桌面预览环境为 H5（`TTWebAssembly` 不存在），按官方 `integration.md` H5 预览规则用浏览器 `WebAssembly.instantiate` + `THREE.FileLoader` 从 `./physics/rapier.wasm` 加载 1,569,588 字节成功（避开 `fetch`/`Taro.request` 静态禁令）。
2. **Three.js 官方适配**
   - 双端均通过 `deps add` 添加 `@open-dy/threejs@0.1.1`（锁定 `^0.1.1`），使用 `createScopedThreejs`，WebGL Canvas 首帧常驻、`renderOptions.lynx.enableCanvas = true`。
   - 0 号先用共享 BoxGeometry 渲染结构构件与地板（避免 `RoundedBoxGeometry` 与离屏 CanvasTexture 兼容坑；完整视觉移植阶段再内联插件与上传贴图）。
3. **音频规范实测踩坑与修复**
   - 按原版 24kHz `cues.js` 时间戳切出 6 个 MP3（共 ~42KB）并用纯 JS 编码（`@breezystack/lamejs`），经 `transfer-file` 串行上传（间隔 ≥1.3s）至 `lf-aihub.douyinvod.com`（已在双端请求/下载白名单内）。
   - 官方 lint 明确 InnerAudioContext 规则：**赋值非空 `src` 之前不能设置 `obeyMuteSwitch`/`volume`，也不能在无 src 时调用 `stop()`**。已按「先 `src`、后属性、再 `play()`」修复，沙箱实测音频报错与警告全部消失（0 条音频 error/warn）。
4. **基础资料（非发布状态，coverEditable 仍为 true）**
   - 名称 `爆拆小屋`、简介（55字）、搜索别名 3 项、搜索标签 3 项已 `publish config` 保存并回读一致。
   - 原创 512×512 无文字图标（奶油+薄荷底、安全帽+大锤+倾斜小屋）已生成、转存并写入 `appIcon`。
   - **封面尚未制作/保存**（首发前定稿；`coverEditable: true` 表示仍可自由修改）。

### 沙箱浏览器实测证据（2026-12-29）

- `interest-card-cli verify --json`：**通过（ok=true）**；产物 `.wasm` 在 `dist/physics/rapier.wasm` 和 `dist-tt/physics/rapier.wasm`（独立文件、SHA256 一致，JS 未内联 base64）。包体远小于官方 **16MB/包** 压缩上限（verify 打印上限 `microapp.zip 16.00MB / opencard.zip 16.00MB`）。
- **卡面（个人页作品场景 `--scene post`，卡尺寸 343×436）**：
  - 冷启动首屏直出无开始页，无加载弹窗；引擎日志：`[card-game] ready {"parts":30,"drawCalls":47,"triangles":2240}`（单次挂载，并发竞态已修复）。
  - 点编号牌 `1`：得分 0 → **1074**，提示变为「再选一根柱子试试」，编号牌顺序重排为 1、2（连续无跳号、无重号）。
  - 连点 3 锤后进入结果态：`整栋下班！ · 得分 11814 · 破坏率 79%`，本地最佳分经 `setStorageSync/getStorageSync` 保存。
  - 点 `再拆一次`：立即重置回 `分 0`、初始提示与 `1/2/3` 编号牌，不跳页。
- **兴趣卡落地页**：
  - 封面就绪后点 `开始游戏` 进入改造委托 `街角咖啡馆 (1/8)`（引擎 93 items、drawCalls 51、triangles 1070）；连点 2 次 `拆推荐柱` 后目标进度变为 `拆柱子 2/2`。
  - 顶部胶囊切到 `破坏沙盒` → 点 `震一下`：真实物理冲量生效，提示「地震冲击！楼体正在承受晃动」。
  - 封面选 `限时生存` → 开始 → 拆推荐柱：计时从首锤启动（剩余 26.1s）、目标分 700、得分 150 正常联动。
  - 隐藏/恢复生命周期 `pause`/`resume` 日志正常；落地页 console error 列表为空。
- **尚未验证 / 未做项（如实记录）**：
  - 抖音手机 App 真实 Feed 滑动误触、真机帧率与发热：未验证，已生成真机预览二维码待用户扫码（有效期至 **12月30日 03:01 北京时间**，文件 `card-project/.dycard/preview/card-preview-qr.png`）。
  - 343×300 紧凑卡槽实测：`widget` 内已按实测容器高度写 `compact` 分支，但当前沙箱默认测到卡槽 343×436，**343×300 紧凑槽尚未在宿主实测**。
  - 截图自动目检：主模型无图像输入能力，已派独立子智能体尝试 `read_image` 评审；结果另记。
  - 卡面顶部提示在结果态与结果标题文字略有重复（下轮顺手把结果态顶部提示改为 `3/3 锤已完成`）。

## 5.1 独立视觉复核（CodeBuddy 外部视觉模型 `ViewImage`）与修复闭环

- 本模型不支持 `read_image`（子智能体同样返回 `IMAGE_UNSUPPORTED`，未做任何视觉猜测）；改用外部 CodeBuddy 独立评审员（只给截图与评审标准、不给代码思路）做了多轮真实看图复核。
- **第 1 轮（v2 截图）**：发现文字截断、重复标题、封面屋顶穿帮与卡片空白等 P0/P1。随后定位并修复：落地页全面改 Tailwind 内边距与正常文档流得分胶囊、封面改上 3D 下实色面板、编号牌连续 1/2/3 顺序、去掉重复标题、统一“得分”口径。
- **第 2 轮（v3 截图）**：视觉模型发现结果截图楼仍站着——最终定位到卡面 `tick()` 漏写 `renderer.render(scene, camera)`（WebGL 停在初始帧，只有 DOM 文字在更新）。补上渲染调用，并修正旋转后部件贴地碰撞半高（原先墙/柱落地后仍浮空）与外扩散落速度。
- **第 3 轮（v4 截图）**：确认**卡面已真实坍塌成地面废墟**（卡面主视觉 5 分、文字 5、交互反馈 5、记忆点 5）；同时指出落地页“拆推荐柱”选了 `margin` 最低的吧台家具（kind=bar，躲在墙后拆所以看不见）。将推荐逻辑限定为镜头正面承重柱/砖墙（post/brick），文案按真实重心判定，镜头按竖屏宽高比加安全边距。
- **第 4 轮（v5 落地页复核）**：确认封面整栋楼与底座完整位于面板上方、左右留白充足；第 1、2 次拆除分别在前立面左前与中前柱位爆出木屑并留下清晰空柱位缺口，与文案一致。评审结论：**无必须现在修的 P0，可交付给用户手机扫码试玩并收集迭代建议**。
- 其他：Feed 底图已换成官方 `asset card-background` 制作的深薄荷顶部渐变（提升宿主顶部白字可读性）+ 浅薄荷不透明底，`PrimaryColor: #146B5E`；基础资料名称/简介/图标（512×512 原创无文字）/别名/标签均已保存并回读通过。封面仍未制作（保持 `coverEditable: true`，留到正式首发前与用户一起定稿，避免仓促锁封面）。

### 包体与校验最终值（verify --full 通过）

- 落地页压缩包 `microapp.zip`：**2.72MB / 16MB 上限**；兴趣卡压缩包 `opencard.zip`：**1.00MB / 16MB 上限**。
- 落地页静态代码与类型检查 0 error；完整运行时校验（端口、CardData 预检跳过规则、构建）全部通过。

## 6. Git 本地提交纪律

- 本地工作区仓库只保留本地 commit，不配置 GitHub remote；只有后续正式版才用 `tools/github/publish-release.mjs --version ...` 推送快照到私有 GitHub 库。
