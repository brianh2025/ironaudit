# ironaudit 開發規則

## 介面規範（強制）
- 修改介面或修訂規範時，先載入 plugin `ironaudit-ui` 的 skill `ui-spec`，照其流程執行；若未安裝該 plugin（例如雲端 session 不會自動加入 marketplace），直接讀 `plugins/ironaudit-ui/skills/ui-spec/SKILL.md`。
- 所有介面修改必須符合 `docs/ui-spec.md`（手機優先，WCAG 2.2 AA、營建工地情境）。
- 提交前依 `docs/ui-spec.md` 第五節檢查程序驗證；修訂規範時依第六節覆核（結果先報告，經同意後修改）；手機版由開發者主動審查，不等使用者回報。
- 新增分頁或視窗時，先加入巡檢清單。
- 回報時附上有改動畫面的修改前／修改後截圖。

## 工作方式
- 使用者負責審查；規範、驗證、修正由開發者完成。
- 有抉擇時直接給建議並執行，不把待議清單丟回給使用者。

## 使用者個人偏好（最高優先）
@.claude/user-preferences.md
