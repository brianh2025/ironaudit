Supabase MCP 的 apply_migration 會向使用者發確認問題，但在專案 thread（app）裡使用者看不到這個視窗，60 秒後逾時。

- 2026-11-29 改 Google 登入時連送兩次都逾時，使用者一直問「在哪確認」。
- 做法：資料庫變更經使用者同意後，把 SQL 存成檔案附上，給 SQL Editor 連結（https://supabase.com/dashboard/project/<ref>/sql/new），請使用者貼上按 Run；完成後再用 execute_sql 查詢驗證。
- 為何重要：避免讓使用者在找不到的視窗上空等。
