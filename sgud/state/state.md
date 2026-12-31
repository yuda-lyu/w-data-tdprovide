# 狀態(state)

> 現況:當前已開發功能之最新狀態.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.
> 更新:2026-12-31(錯誤之分辨;sh2053).

## 基本資料
- 入口:`src/WDataTdprovide.mjs`(`WDataTdprovide(fdOhlc, fdParam)`,資料提供器工廠);發布檔 `dist/`、文件 `docs/` 於發布時自動產製,不手改.
- `package.json` 版本 1.0.96;依賴 `wsemi ^1.9.133`.R-10 第 2 點(讀不到、毀損與無有效資料分開報)、兩 `buildGet*` 之 `fun` 之 `err.code` 與時間超出資料之 `err.key`(R-08)晚於 1.0.96.
- 測試:`npm test`(mocha,`test/*.test.mjs`):`unit-WDataTdprovide`(19)、`unit-WDataTdprovideLevel`(2)、`unit-WDataTdprovideInput`(134)、`unit-WDataTdprovideAccess`(55)、`unit-WDataTdprovideKeys`(48),共 258 案;測試產物一律寫於 `test/_tmp/`(不入版控,結束後清除).最近一次全綠見下〈驗證〉.

## 功能現況
| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 列舉僅第 1 層(`getKeysParam`、`getTimeSeriesFull` 共用 `getKeysJson`) | 已做 | R-01 | `unit-WDataTdprovideLevel` |
| `key` 須為單一檔名(`isFileName`,各平台固定套 Windows 之嚴格規則)且為字串,讀檔路徑只經 `getFp` | 已做 | R-02 | `unit-WDataTdprovideInput` 〈P1〉、`unit-WDataTdprovideAccess` 〈Q7〉 |
| 兩資料夾同名序列各依自己之資料夾讀取;`getTimeSeries(key)` 與 `buildGetTimeSeriesByTimeRange` 之 `fun(key)` 同名時回傳 `param` 者 | 已做 | R-03 | 〈P2〉 |
| 快取與查表一律 `Map`(`getTimeSeries('toString')` 查無即 reject),單點查詢以 `key` → `time` 兩層查表;回傳陣列為快取同一參照,JSDoc 載明不得改動 | 已做 | R-04 | 〈P3〉、〈Q5〉 |
| 序列檔認定(第 1 層、一般檔案含指向一般檔案之連結、副檔名 `json`、檔名含大小寫完全相同)於列舉與讀取共用;key 為檔名去掉尾端之 `.json`,不以路徑函數切分;不存在者略過,名稱完全相同而取不到狀態者拋 `can not access time series file` | 已做 | R-05 | 〈P4〉、〈Q2〉、〈Q3〉、`unit-WDataTdprovideLevel` |
| 逐一查詢各 key 時,資料夾未變動則共用一次列舉;其間新增、改名、刪除之檔依現況判定 | 已做 | R-05 | 〈Q8〉 |
| `getTimeSeriesByTimeRange` 之起訖時間須為秒時間字串(未給即 reject);四個含時間範圍之函數皆先於讀檔檢測 | 已做 | R-06 | 〈P5〉 |
| 建構時 `fdOhlc`、`fdParam` 以 `chkPath(…, { nonBlank: true })` 檢測並同步拋出;資料夾不存在時建構不拋 | 已做 | R-07 | 〈P6〉 |
| 錯誤訊息固定詞彙、原因放 `err.key`／`err.code`／`err.time`／`err.timeStart`／`err.timeEnd`／`err.timeStartData`／`err.timeEndData`;無 console 輸出 | 已做 | R-08 | 〈P7〉、〈Q3〉、`unit-WDataTdprovide` |
| 資料夾於建構時解析為絕對路徑;資料夾本身為連結者,列舉與讀取皆跟進,所指無權限者列舉報 `can not access time series file`(`err.code`) | 已做 | R-09 | 〈Q1〉 |
| 序列檔之各元素須為含 `time`(非空字串)之物件,讀檔時檢查;不檢查 `time` 之格式 | 已做 | R-10 | 〈Q4〉 |
| 讀不到序列檔之內容(附 `err.code`)、內容不是合法 JSON 與無有效資料,各有固定訊息並附 `err.key` | 已做 | R-10 | 〈K7〉 |
| 時間範圍超出資料之錯誤附 `err.key`,為決定該端起訖之序列 | 已做 | R-08 | 〈K6〉 |
| 同一查詢回傳同一參照(含同時呼叫,亦含兩資料夾皆無序列時);快取不自動淘汰,`clear` 清除全部快取 | 已做 | R-11 | 〈Q6〉、〈Q8〉 |
| 資料之起訖由序列取得,不設固定界限;無可判斷之序列者不限該端 | 已做 | R-12 | 〈Q9〉、〈P7〉 |
| 依時間範圍查詢全部序列之三函數可以 `opt.keys` 只取所列之序列,起訖亦只由其判斷,結果不留快取 | 已做 | R-13 | 〈K1〉、〈K2〉 |
| 列舉之次序依 key 之字碼單元由小至大 | 已做 | R-14 | 〈K3〉 |
| `opt.skipMissing` 為 `true` 時,`opt.keys` 內查無序列檔者(含為字串而不可作為檔名者)略過;其餘失敗照舊拒絕 | 已做 | R-13 | 〈K4〉 |
| 查無 key 為 `err.code` `E_KEY_MISSING`,key 不可作為檔名或非字串為 `E_KEY_INVALID`;兩 `buildGet*` 之 `fun` 亦同 | 已做 | R-08 | 〈K5〉 |

## 驗證(sh2053,2026-12-31)
- 全套 258 passing／0 failing／0 pending(Windows,Node 26).
- 新案對改前之 `src`:〈K5〉2 案、〈K6〉2 案、〈K7〉7 案與 `unit-WDataTdprovideInput` 之 JSON 損毀一案轉紅;其餘 2 案為釘住之現行行為.
- 改動行之機械變異與逐條改回舊寫法之結果:27/27 與 6/6 皆轉紅,存活 0.

## 驗證(2026-12-30)
- 全套 245 passing／0 failing／0 pending(Windows,Node 26).
- 逐項改錯 11 項(恆略過、恆不略過、不檢型別、不濾檔名、不濾查無、不檢字串、不去重、記住查無、兩代碼各移除、回顯無效之 key)皆轉紅.

## 驗證(2026-12-29)
- 全套 232 passing／0 failing／0 pending(Windows,Node 26);前一版之 210 案於 Linux(Node 24)全數通過.
- 以本版之 `src` 與 `dist` 實跑下游 w-trade-backtest、w-trade-solve、w-trade-strategy 之相關測試,全數通過.
- 變異(mutcheck,本輪改動行):133/136 被殺,其餘 3 項等價;另以自訂規格逐項改回舊寫法 13 項皆轉紅,只改註解之對照項存活.
- 新舊對拍 6 組資料夾、11,278 次公開函數呼叫,差異 0(工具先植入一個差異確認驗得出).
- eslint 0 problems;`readme-lint` pass;private-guard CLEAN.

## 已知缺口
- 資料夾之修改時間不隨項目改名而變之檔案系統(少數網路或虛擬檔案系統)且不分大小寫者,列舉後只改大小寫之檔在呼叫 `clear` 之前仍可能以舊名查得.

## 輪次紀錄
### 2026-12-30 略過查無之 key 與錯誤代碼
- 範圍:下游(w-trade-backtest)之多策略回測須略過沒有檔案之 key,只能逐一試讀並比對訊息開頭;改由本套件提供 `opt.skipMissing` 與 `err.code`.規則帳本改 R-08、R-13.
- 測試:`unit-WDataTdprovideKeys` 增 13 案(〈K4〉11、〈K5〉2).

### 2026-12-29 只取所列之序列與列舉之次序
- 範圍:下游(w-trade-backtest、w-trade-strategy)只用部分序列而受其他序列之起訖限制,或以多個時間窗查詢而記憶體累積;w-trade-solve 以固定亂數種子挑選 key 之結果隨檔案系統而異.規則帳本增 R-13、R-14.
- 測試增 `unit-WDataTdprovideKeys`(22 案);以複本逐項植入 10 個錯誤,全部轉紅.

### td1854(2026-12-29)列舉與資料起訖之修正
- 範圍:檔名含反斜線、無序列時之快取、連結所指無權限、名稱大小寫不同之檔取不到狀態、逐一查詢之耗時、資料起訖之固定初值、測試產物之位置.規則帳本增 R-12,改 R-01、R-02、R-04、R-05、R-08、R-09、R-11.
- 測試:`unit-WDataTdprovideAccess` 增 19 案(〈Q1〉4、〈Q2〉3、〈Q6〉1、〈Q8〉4、〈Q9〉7);對改前之程式 12 案轉紅,7 案為釘住之現行行為.

### td1731(2026-12-28)檔案存取與快取之修正
- 範圍:資料夾連結、相對路徑、元素檢查、同時呼叫、狀態讀取失敗、快取累積(新增 `clear`)、單點查詢之鍵、檔名大小寫、檔名規則之平台;規則帳本增 R-09～R-11.
- 測試新增 `unit-WDataTdprovideAccess`(36 案),`unit-WDataTdprovideInput` 〈P5〉增 8 案.
