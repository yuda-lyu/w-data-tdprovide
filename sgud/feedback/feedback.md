# 回饋(w-data-tdprovide)

> 任務中發現之自有套件、全域技能、全域設定之調整與抽提提案;只增不改,處置結果另記一列並寫明承接哪一列.回饋是紀錄與提案,不等於自行修改(實際修改走各自之通報管道).

| 日期 | 類別 | 對象 | 內容 | 依據 |
|---|---|---|---|---|
| 2026-12-22 | 自有套件 | w-trade-solve | 其 `unit-estimFinder` 測試以本套件舊訊息回顯之值(`timeStart[2022-07-01T00:00:00]`、`timeEnd[2025-04-08T00:00:00]` 等)為「預設起訖時間」之觀察點;本套件改為固定訊息(不回顯時間值)後,此類比對將轉紅.建議改以錯誤物件之 `err.timeStart`／`err.timeEnd`(呼叫端給予之時間)觀察(其間之 `estimKeys`、`estimFinder` 是否原樣傳遞錯誤物件,本庫未驗).`unit-estimComps`、`unit-estimKeys`、`unit-estimPicks` 之 `/timeEndData/`、`/timeStartData/` 比對,因新訊息(`invalid timeEnd: must be <= timeEndData`)保留名稱字樣而仍符 | `test/unit-estimFinder.test.mjs` 之 `timeStart\[`、`timeEnd\[` 比對各處;本庫 `src/WDataTdprovide.mjs` 之 `getTimeSeriesFullByTimeRange`;`test/unit-WDataTdprovideInput.test.mjs` 〈P7〉 |
| 2026-12-22 | 自有套件 | w-trade-strategy | README 一處敘述引用 `solve` 拋出之舊訊息文字 `timeEnd[…] > timeEndData[…]`;本套件升版後該訊息為 `invalid timeEnd: must be <= timeEndData`,建議升版時同步該敘述.另其 `unit-buildParams` 之 `/no data/` 比對,因新訊息 `time series file has no data` 含 `no data` 而仍符 | 其 `README.md` 以 `timeEndData` 為關鍵字之敘述;其 `test/unit-buildParams.test.mjs` 之 `/no data/` |
| 2026-12-22 | 全域技能 | role-coder-for-test | 本機(Windows)無權限建立檔案符號連結(`EPERM`),只能建 junction.要測「連結指向一般檔案」之處理時,可於測內暫時覆寫共享之 `fs` 物件之 `lstatSync`／`statSync` 模擬(須先確認被測之 wsemi 函數確由該物件取得 stat,測後還原).建議於連結與路徑形態相關章節加一條,免各案重新摸索 | `test/unit-WDataTdprovideInput.test.mjs` 之 `withFakeLink`;`sgud/exp/experience.md` 〈2026-12-22〉 |
| 2026-12-28 | 自有套件 | wsemi | #4 缺少[跟進連結,且分得出不存在與取不到狀態]之公開函數:`fsIsFile`(含 `followLink`)對任何狀態錯誤皆回 `false`,`fsGetEntryKind` 分得出兩者而不跟進連結.要列舉資料檔又不得靜默少列者,只能於使用端自行以 `fs.statSync` 分類錯誤碼.建議 `fsGetEntryKind` 增加跟進連結之選項(懸空連結為 `'none'`,其餘錯誤照舊回 `{ error }`),使用端即可刪去自寫之錯誤碼清單 | wsemi 1.9.129 之 `src/fsIsFile.mjs`、`src/fsGetEntryKind.mjs` 之 JSDoc;本庫 `src/WDataTdprovide.mjs` 之 `CODES_MISSING`、`isFile` |
| 2026-12-28 | 自有套件 | w-dwdata-ftp、w-dwdata-tweq、w-dwdata-builder、w-dwdata-tweqmp、w-dwdata-tweqod | #5 以外部值作為檔名者之 `isFileName` 未固定 `platform`(依執行平台判定),後三者另未給 `win32Strict`;跨套件規格〈輸入參數之檢測機制〉S4 規定固定為 `{ platform: 'win32', win32Strict: true }`,w-dwdata-binance 與本套件已符.於非 Windows 平台寫出含冒號等字元之檔名時,本套件不列舉亦拒收該 key.建議一併改為固定值 | 本庫 `sgud/rule/rulebook.md` R-02 之〈同類套件之用法對照〉 |
