# 爆拆小屋（抖音兴趣卡）

基于开源游戏 **WRECK IT!**（作者 `TAN-Yiyang`，代码 MIT，原创美术/音乐/封面 CC BY 4.0）按许可二创的抖音兴趣卡游戏项目。

## 当前仓库性质与推送规则

- **本仓库在 GitHub 上为私有仓库（Private）**，仅用于私有托管与正式版本归档。
- **日常开发（WIP）只在本地工作区 Git 提交，不推送到 GitHub。**
- GitHub 远端的 `main` 分支与版本标签只通过 `tools/github/publish-release.mjs` 推送干净快照：
  - `--init`：初始化基线（规划与原游戏参考基线，不创建版本标签）。
  - `--version vX.Y.Z --notes "..."`：仅在正式版本定稿并经确认后推送版本快照与标签；可选 `--gh-release` 同步创建 GitHub Release。
- 远端推送前强制检查仓库必须为 `PRIVATE`，并自动剔除 `.git`、`node_modules`、`dist*`、`.tmp`、`.dycard`、本地密钥与日志，扫描常见 Token/私钥并校验单文件大小。不使用 `--force` 覆盖远端。

## 目录结构

- `3ef8788839c8594e56fe6dea11bb1290ec9f360804a042f2a441e3125d6f50d2/`：原版 `WRECK IT! v0.1.0` 参考包（只读对照，含原始 LICENSE 与第三方声明）。
- `planning/`：已确认的规划、详细方案与版权/上架规则记录。
- `card-project/`：后续由官方 `interest-card-cli` 创建并拉取的兴趣卡工程（本地开发目录，正式版发布时才导出快照到 GitHub）。
- `tools/qa/`：物理仿真基准与浏览器自动化基线测试脚本（Node ≥22，无外部依赖）。
- `tools/github/`：GitHub 私有正式版发布脚本。
- `qa-reports/`：基线测试报告与截图。

## 本地基线测试

```bash
node tools/qa/physics-bench.mjs --out qa-reports/physics-baseline.json
node tools/qa/browser-baseline.mjs --renderer default --prefix baseline-gpu
```

## 许可与署名

详见根目录 `LICENSE` 与 `THIRD_PARTY_NOTICES.md`：原作代码采用 MIT；TAN-Yiyang 的原创美术、场景图集、音乐音效与封面采用 **CC BY 4.0**，本项目在此基础上进行了中文主题重塑、兴趣卡平台适配与玩法优化。
