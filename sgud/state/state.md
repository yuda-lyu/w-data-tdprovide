# 狀態(state)

> 現況:當前已開發功能之最新狀態.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.
> 更新:2026-12-22(輸入檢查與錯誤訊息整理,執行代號 td999).

## 基本資料
- 入口:`src/WDataTdprovide.mjs`(`WDataTdprovide(fdOhlc, fdParam)`,資料提供器工廠);發布檔 `dist/`、文件 `docs/` 於發布時自動產製,不手改.
- `package.json` 版本 1.0.88(本輪未改);依賴 `wsemi ^1.9.121`.
- 測試:`npm test`(mocha,`test/*.test.mjs`):`unit-WDataTdprovide`(19)、`unit-WDataTdprovideLevel`(2)、`unit-WDataTdprovideInput`(126),共 147 案;最近一次全綠見下〈驗證〉.

## 功能現況
| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 列舉僅第 1 層(`getKeysParam`、`getTimeSeriesFull` 共用 `getKeysJson`) | 已做 | R-01 | `unit-WDataTdprovideLevel` |
| `key` 須為單一檔名(`isFileName`)且為字串,讀檔路徑只經 `getFp` | 已做 | R-02 | `unit-WDataTdprovideInput` 〈P1〉 |
| 兩資料夾同名序列各依自己之資料夾讀取;`getTimeSeries(key)` 與 `buildGetTimeSeriesByTimeRange` 之 `fun(key)` 同名時回傳 `param` 者 | 已做 | R-03 | 〈P2〉 |
| 快取與查表一律 `Map`(`getTimeSeries('toString')` 查無即 reject);回傳陣列為快取同一參照,JSDoc 載明不得改動 | 已做 | R-04 | 〈P3〉 |
| 序列檔認定(第 1 層、一般檔案含指向一般檔案之連結、副檔名 `json`):`getKeysParam` 不再列子資料夾名,名為 `x.json` 之資料夾不使 `getTimeSeriesFull` 拋錯 | 已做 | R-05 | 〈P4〉、`unit-WDataTdprovideLevel` |
| `getTimeSeriesByTimeRange` 之起訖時間須為秒時間字串(未給即 reject);四個含時間範圍之函數皆先於讀檔檢測 | 已做 | R-06 | 〈P5〉 |
| 建構時 `fdOhlc`、`fdParam` 以 `chkPath(…, { nonBlank: true })` 檢測並同步拋出;資料夾不存在時建構不拋(行為不變) | 已做 | R-07 | 〈P6〉 |
| 錯誤訊息固定詞彙、原因放 `err.key`／`err.time`／`err.timeStart`／`err.timeEnd`／`err.timeStartData`／`err.timeEndData`;無 console 輸出 | 已做 | R-08 | 〈P7〉、`unit-WDataTdprovide` |

## 驗證(2026-12-22)
- 全套 147 passing／0 failing／0 pending(`npm test` 一次;全套連跑 5 次、`unit-WDataTdprovideInput` 連跑 20 次、`unit-WDataTdprovideLevel` 與 `unit-WDataTdprovide` 連跑 20 次、另一工作目錄之複本全套連跑 3 次,皆無偶發).
- 變異(mutcheck,`src/WDataTdprovide.mjs` 全檔,三個測試檔):166/166 被殺,0 存活(首評 167 個變異中 10 個存活,已改碼與補案,見經驗).
- eslint 0 problems;JSDoc 產製無 ERROR;`readme-lint` pass;private-guard CLEAN.
- 對拍(改前 src 對改後 src):6 組夾具共 2,764 次公開函數呼叫,非預期差異 0(差異僅屬 P5 之起訖時間未給、P4 之子資料夾與非序列檔、P2 之同名序列).
- 改前 src 對最終測試:147 案中 118 案轉紅、29 案綠(綠者為既有案與釘住現行正確行為之案).

## 已知缺口
- `getTimeSeriesFullByTimeRange` 以 `'1000-01-01T00:00:00'`、`'9999-01-01T00:00:00'` 為資料起訖之初值(判斷資料範圍時),資料在 1000 年前或 9999-01-01 之後者會被拒;使用端已回饋,本輪範圍外未動.

## 輪次紀錄
### td999(2026-12-22)輸入檢查與錯誤訊息整理
- 範圍:`src/WDataTdprovide.mjs` 之 P1～P7(key 逃逸、同名序列、原型鏈快取、列舉不濾副檔名與種類、起訖時間未檢、建構未檢、訊息回顯)全修;對外函數簽章不變,README 增 `## Breaking changes`.
- 規則帳本增 R-02～R-08,各附盤點指令與期望命中數;測試新增 `unit-WDataTdprovideInput`(126 案),`unit-WDataTdprovideLevel` 增同名夾具以鑑別窮舉.
- 下游唯讀掃描:其他自有套件之測試有以舊訊息之回顯值(起訖時間)為觀察點者,升版後須改讀錯誤物件屬性,名單見回饋.
