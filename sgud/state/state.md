# 狀態(state)

> 現況:當前已開發功能之最新狀態.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).藍圖見 `sgud/rule/rulebook.md`.
> 更新:2026-12-28(檔案存取與快取之修正,執行代號 td1731).

## 基本資料
- 入口:`src/WDataTdprovide.mjs`(`WDataTdprovide(fdOhlc, fdParam)`,資料提供器工廠);發布檔 `dist/`、文件 `docs/` 於發布時自動產製,不手改.
- `package.json` 版本 1.0.91;依賴 `wsemi ^1.9.129`.下表之行為晚於 1.0.91.
- 測試:`npm test`(mocha,`test/*.test.mjs`):`unit-WDataTdprovide`(19)、`unit-WDataTdprovideLevel`(2)、`unit-WDataTdprovideInput`(134)、`unit-WDataTdprovideAccess`(36),共 191 案;最近一次全綠見下〈驗證〉.

## 功能現況
| 功能 | 狀態 | 規則帳本 | 測試 |
|---|---|---|---|
| 列舉僅第 1 層(`getKeysParam`、`getTimeSeriesFull` 共用 `getKeysJson`) | 已做 | R-01 | `unit-WDataTdprovideLevel` |
| `key` 須為單一檔名(`isFileName`,各平台固定套 Windows 之嚴格規則)且為字串,讀檔路徑只經 `getFp` | 已做 | R-02 | `unit-WDataTdprovideInput` 〈P1〉、`unit-WDataTdprovideAccess` 〈Q7〉 |
| 兩資料夾同名序列各依自己之資料夾讀取;`getTimeSeries(key)` 與 `buildGetTimeSeriesByTimeRange` 之 `fun(key)` 同名時回傳 `param` 者 | 已做 | R-03 | 〈P2〉 |
| 快取與查表一律 `Map`(`getTimeSeries('toString')` 查無即 reject),單點查詢以 `key` → `time` 兩層查表;回傳陣列為快取同一參照,JSDoc 載明不得改動 | 已做 | R-04 | 〈P3〉、〈Q5〉 |
| 序列檔認定(第 1 層、一般檔案含指向一般檔案之連結、副檔名 `json`、檔名含大小寫完全相同)於列舉與讀取共用 `isSeries`;不存在者略過,取不到狀態者拋 `can not access time series file` | 已做 | R-05 | 〈P4〉、〈Q2〉、〈Q3〉、`unit-WDataTdprovideLevel` |
| `getTimeSeriesByTimeRange` 之起訖時間須為秒時間字串(未給即 reject);四個含時間範圍之函數皆先於讀檔檢測 | 已做 | R-06 | 〈P5〉 |
| 建構時 `fdOhlc`、`fdParam` 以 `chkPath(…, { nonBlank: true })` 檢測並同步拋出;資料夾不存在時建構不拋 | 已做 | R-07 | 〈P6〉 |
| 錯誤訊息固定詞彙、原因放 `err.key`／`err.code`／`err.time`／`err.timeStart`／`err.timeEnd`／`err.timeStartData`／`err.timeEndData`;無 console 輸出 | 已做 | R-08 | 〈P7〉、〈Q3〉、`unit-WDataTdprovide` |
| 資料夾於建構時解析為絕對路徑;資料夾本身為連結者,列舉與讀取皆跟進 | 已做 | R-09 | 〈Q1〉 |
| 序列檔之各元素須為含 `time`(非空字串)之物件,讀檔時檢查;不檢查 `time` 之格式 | 已做 | R-10 | 〈Q4〉 |
| 同一查詢回傳同一參照(含同時呼叫);快取不自動淘汰,`clear` 清除全部快取 | 已做 | R-11 | 〈Q6〉 |

## 驗證(2026-12-28)
- 全套 191 passing／0 failing／0 pending.
- 變異(mutcheck,本輪改動行)135/135 被殺;另以自訂規格逐項改回舊寫法 26 項皆轉紅,只改註解之對照項存活.
- eslint 0 problems;`readme-lint` pass;private-guard CLEAN.

## 已知缺口
- `getTimeSeriesFullByTimeRange` 以 `'1000-01-01T00:00:00'`、`'9999-01-01T00:00:00'` 為資料起訖之初值(判斷資料範圍時),資料在 1000 年前或 9999-01-01 之後者會被拒;使用端已回饋,未動.
- 序列檔狀態正常而讀取內容失敗(如無讀取權限)者,以 `time series file has no data`(`err.key`)拋出,與內容無效者同一訊息,不帶系統錯誤碼.

## 輪次紀錄
### td1731(2026-12-28)檔案存取與快取之修正
- 範圍:資料夾連結、相對路徑、元素檢查、同時呼叫、狀態讀取失敗、快取累積(新增 `clear`)、單點查詢之鍵、檔名大小寫、檔名規則之平台,以及帳本兩處與測試不符;規則帳本增 R-09～R-11,改 R-01～R-06、R-08.
- 測試新增 `unit-WDataTdprovideAccess`(36 案),`unit-WDataTdprovideInput` 〈P5〉增帶時差、毫秒、不存在之日期(8 案).
- 對拍(改前 src 對改後 src):3 組資料夾 8,988 次公開函數呼叫,差異 0(工具先植入一個差異確認驗得出).
