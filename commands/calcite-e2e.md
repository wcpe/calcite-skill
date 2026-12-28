---
description: 验证 Calcite 工具连接、真实扩展或 GUI 行为
argument-hint: "[验证目标] [游戏版本]"
---

使用 `$calcite-e2e-testing`。区分只读自检、真实标题界面、临时单人世界和测试服。按请求选择层级，明确是否需要下载、写世界和接受 EULA；未授权时不启动测试服。真机验收默认使用 `$calcite-visual-acceptance` 录屏、截图和展示卡片，宿主不支持时内联展示。针对结果做读回断言，报告版本与清理情况。

使用 Calcite 内置录制与分段回放，核对游戏实际帧率和 cards.json 清单。禁止自行写脚本转码、抽帧或慢放，提供完整视频和关键帧。
