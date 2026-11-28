可點的表格列加 tabIndex 後，Chromium 的 tr outline 只畫出底線，焦點框要改畫在 td（inset box-shadow＋淺底色）。

- 發現經過：鍵盤修正後看對照截圖，紀錄列取得焦點時只有一條橘色底線，幾乎看不出焦點位置（2.4.7）。行為測試只檢查 outlineStyle 不是 none，所以沒抓到。
- 做法：`tr[tabindex]:focus-visible{outline:none}`，焦點樣式畫在 `>td`（上下 inset 陰影，首尾格再加左右），並把行為測試改為檢查 td 的 box-shadow。
- 為何重要：焦點樣式要用截圖人工判讀，計算樣式「有值」不等於「看得見」。
- 巡檢工具的 2.1.1 以 cursor:pointer 的起點找可點元素；React 的 onClick 從 DOM 看不到，沒有指標樣式的可點元素仍要靠鍵盤實測。
