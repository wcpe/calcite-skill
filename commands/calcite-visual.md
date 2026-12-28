---
description: 用 Calcite 录屏、截图并在对话内展示可交互的验收卡片
argument-hint: "[验收目标或素材目录] [screenshots|video|both]"
---

使用 `$calcite-visual-acceptance`，按验收目标编排片段和检查项。已有素材用 `visual template` 导出离线 HTML，或用 `visual render` 读取 YAML、JSON 或采集目录。真机验收先核实采集实例和授权范围，默认用 `evidence: both` 同时录屏和截图。逐项给出依据，缺少证据时保留待核对，分享前检查隐私。按用户要求限定交付范围，默认加 `--card` 生成卡片并使用 `show_visual_review` 展示，宿主不支持时直接内联 `inline.html`。
