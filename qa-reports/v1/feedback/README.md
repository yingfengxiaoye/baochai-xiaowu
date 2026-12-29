# V1 挥锤和界面回归

云端落地页 390×844 单击藤编凳，见 hud-new 与 hud-new-hit。平台完整校验通过。

本地 Chrome 使用 node tools/qa/test-port-replay.mjs 分别加 --original --timing、--timing、--compact、--collapse --fixed。紧凑槽按 343×300 减去边框和底部操作区，单独验证 343×250 场景和三次点柱，未包含宿主外框与按钮。固定序列与上轮原版记录 16 个检查点一致。

timing 文件按毫秒、阶段、拆除数、气泡文本、耐久条段数记录。原版为浏览器触摸，移植版为控制器指针，起始延迟不可直接对比。三次命中之间原版间隔 195、204 毫秒，移植版 189、220 毫秒。本次仅为单次采样，不能代表手机表现。

node --no-warnings tools/qa/test-port-resume.mjs 验证两端重复相同加分、暂停后恢复绘制、界面更新和销毁。
