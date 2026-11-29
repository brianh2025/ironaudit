# ironaudit-ui

ironaudit 介面規範（`docs/ui-spec.md`：WCAG 2.2 AA＋營建工地補充規範）的執行套件。只適用於 ironaudit repo（流程會用到 repo 內的 `tools/` 與 `docs/`）。

## 內容

| 元件 | 說明 |
|---|---|
| skill `ui-spec` | 流程 A：修改介面時的巡檢、截圖判讀、修改前後對照與回報；流程 B：規範覆核（可請 Gemini 協作），只報告、經同意才修改 |
| 指令 `/ui-audit` | 全面巡檢全部畫面並回報，不改程式碼 |
| 指令 `/ui-spec-review` | 覆核規範並產出報告；加 `gemini` 參數則請 Gemini 協作 |
| hook（PostToolUse） | 修改 `index.html` 或 `docs/ui-spec.md` 後，提醒依流程驗證或先經同意（每個檔案每次對話提醒一次） |

## 安裝

在 ironaudit repo 中，專案設定 `.claude/settings.json` 已登記本 repo 為 marketplace 並啟用此 plugin；開啟專案時依提示信任即可。
手動安裝：

```bash
claude plugin marketplace add ./
```

```bash
claude plugin install ironaudit-ui@ironaudit
```

## 需求

- Node.js 與 Playwright（巡檢）、Python 3 與 Pillow（對照圖）
- Gemini 協作覆核需使用者提供 API 金鑰，只放在環境變數 `GEMINI_API_KEY`，不得寫入檔案
