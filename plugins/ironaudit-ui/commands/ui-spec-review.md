---
description: 覆核 ironaudit 介面規範（docs/ui-spec.md），產出覆核報告；只報告、不修改
argument-hint: "[gemini]（加上 gemini 則請 Gemini 協作覆核）"
---

載入 `ui-spec` skill，依其「流程 B」執行規範覆核：

1. 依規範第六節五項檢查逐條覆核，WCAG 以 W3C 原文為準，適用判斷要查程式碼。
2. 若參數含 `gemini`：請使用者提供 Gemini API 金鑰（只放環境變數），用 `tools/gemini-review.py` 取得獨立意見並逐條查證。
3. 產出 `docs/reviews/<版本>-review.md`，保存 Gemini 原始回覆。
4. **不修改規範**；結論先行回報，並以可點選選項請使用者決定是否依建議修訂。
