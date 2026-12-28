---
description: 用 Calcite 录屏、截图并在对话内展示可交互的验收卡片
argument-hint: "[验收目标或素材目录] [screenshots|video|both]"
---

使用 `$calcite-visual-acceptance`，按验收目标编排片段和检查项。已有素材用 `visual template` 导出离线 HTML，或用 `visual render` 读取 YAML、JSON 或采集目录。真机验收先核实采集实例和授权范围，默认用 `evidence: both` 同时录屏和截图。逐项给出依据，缺少证据时保留待核对，分享前检查隐私。按用户要求限定交付范围，默认加 `--card` 生成卡片。默认按 `cards.json` 的 `inline[].file` 顺序在对话中内联展示全部片段。仅当用户明确要求 MCP 卡片或宿主弹窗时才调用 `show_visual_review`。

使用 Calcite 内置录制与分段回放，核对游戏实际帧率和 cards.json 清单。禁止自行写脚本转码、抽帧或慢放，提供完整视频和关键帧。
