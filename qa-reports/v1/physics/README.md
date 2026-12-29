# V1 连续拆柱对照

本地 Chrome 390×844，原版用浏览器触摸事件，移植版用控制器的指针输入。移植截图只有场景画布，平台卡面另见 physics-hit.png。原版通过测试服务器在内存附加只读状态与按钮接口，原文件不改动。

固定回放在 (100,520)、(170,534)、(239,548) 各击三次，(290,516) 一次，(265,532) 三次，每次按住约 90ms。待 7.5 秒再撤回。初始、13 次操作、等待和撤回共 16 条记录相同。倒塌后内部得分 1825、拆除 10、破坏率 8.28%，撤回后 1425、9 件。碎片落点不同。另一次继续击打残骸的自适应回放见 collapse 文件，因命中不同物件，最终分数不同。

在项目根目录运行以下命令，需要本机 Chrome 和 research-cache 原有素材。后二次运行的物理散落和手势时序可能不同。

    node tools/qa/test-port-replay.mjs --original --collapse --fixed
    node tools/qa/test-port-replay.mjs --collapse --fixed
    node tools/qa/compare-fixed.mjs

仅核查本次留档运行 node tools/qa/compare-fixed.mjs qa-reports/v1/physics。完整平台校验通过。尚未真机验收、未核准紧凑槽和动画逐帧时序。
