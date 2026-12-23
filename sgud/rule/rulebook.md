# 規則帳本(rulebook)

> 藍圖:以規則為單位記程式碼須長成什麼樣.現況(做到哪)見 `sgud/state/state.md`.規則狀態:已做／部分／未做.
> 本帳本自 2026-11-26 建立(R-01);2026-12-22 輸入檢查與錯誤訊息整理(執行代號 td999)補入 R-02～R-08.
> 盤點指令一律在套件根執行,並先濾掉註解行(`//`、`*` 起首):`git grep -hnE "<樣式>" -- src/WDataTdprovide.mjs | grep -vE "^[0-9]+:\s*(//|\*|/\*)"`(下列只寫 `<樣式>` 與期望命中數;行號隨改動會移動,以函數名為準).

## 索引

| 編號 | 規則 | 狀態 |
|---|---|---|
| R-01 | 呼叫 wsemi 列舉函數(`fsTreeFolder` 等)須以設定物件明寫層數意圖,不用舊式數字或省略第 2 參數 | 已做 |
| R-02 | `key` 須通過 `isFileName`(單一檔名)才可組成讀檔路徑;讀檔路徑只經 `getFp` 一處組成 | 已做 |
| R-03 | 兩資料夾之同名序列各依自己之資料夾讀取;`getTimeSeries(key)` 之查找順序為 `param` 先、`ohlc` 後 | 已做 |
| R-04 | 快取與查表一律用 `Map`,不以呼叫端給之鍵作純物件屬性 | 已做 |
| R-05 | 序列檔之認定(第 1 層、一般檔案、副檔名 `json`)於列舉與讀取共用同一判準 | 已做 |
| R-06 | 凡接收 `timeStart`、`timeEnd` 之函數,於讀檔之前先以 `chkTimeRange` 檢測 | 已做 |
| R-07 | 建構時 `fdOhlc`、`fdParam` 以 `chkPath(…, { nonBlank: true })` 檢測,不符即同步拋出 | 已做 |
| R-08 | 錯誤訊息一律為固定詞彙(不回顯 key、時間、路徑與資料),原因放錯誤物件屬性;套件內不輸出 console | 已做 |

## R-01 wsemi 列舉函數須以設定物件明寫層數意圖

**規則**
1. wsemi 1.9.80 起,`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(及各 `*Core`)之第 2 參數為設定物件 `opt = {}`:`opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版第 2 參數為層數、預設 1 層);第 2 參數給了而非物件(舊寫法之數字)拋 `invalid opt: must be an object`,第 3 個引數有給拋 `invalid arguments: must be fd and opt only`.
2. 本套件呼叫這類函數時,第 2 參數一律為物件且**明寫層數意圖**:要第 1 層者寫 `{ levelLimit: 1 }`;本意窮舉者可省略第 2 參數,但須在呼叫處註明為刻意窮舉.不寫舊式數字,不依賴省略即第 1 層.
3. 序列檔皆平放於 `fdOhlc`、`fdParam` 下,故列舉只需第 1 層,不得改為窮舉.`getKeysParam` 與 `getTimeSeriesFull` 之列舉共用 `getKeysJson(type)` 單一站點(2026-12-22 起,先前為兩站).對外簽章、JSDoc 與預設不變.

**why**:省略第 2 參數之舊寫法於新版**靜默**由第 1 層變窮舉(無從以錯誤攔截),`fdOhlc`、`fdParam` 下若有子資料夾(備份夾、暫存夾),其內之 `.json` 會被當成序列:2026-12-22 以前使 `getKeysParam` 回傳不存在之 key、`getTimeSeriesFull` 讀不到而失敗;現行以 R-05 之讀檔路徑判斷濾掉不同名者,但與第 1 層同名者(如備份夾內之副本)窮舉時仍使 key 重複列入、同一序列被列兩次.

**站點全集**(盤點樣式:`\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(`;改用 `git grep -nE "<樣式>" -- src` 盤點,期望 1 處;根目錄範例與 README 另以 `-- g.mjs README.md` 盤點,期望 0 處)
- `getKeysJson` 內 `fsTreeFolder(fds.get(type), { levelLimit: 1 })`(`getKeysParam`、`getTimeSeriesFull` 之 `fdOhlc`、`fdParam` 共用此一站):已套(第 1 層)
- 共 1 站;根目錄範例 `g.mjs`、README、JSDoc 無此類呼叫

**判準**:盤點命中 1 處且第 2 參數為物件;`test/unit-WDataTdprovideLevel.test.mjs` 全綠;植入「改回舊式數字／省略／`levelLimit: 2`／`null`／`0`／空物件」皆須使 `unit-WDataTdprovideLevel` 之案轉紅.

**測試對照**:`test/unit-WDataTdprovideLevel.test.mjs`——`fdOhlc`、`fdParam` 下除第 1 層之 `btc.json`、`btc_ma.json` 外,另放 `sub/`、`sub/deeper/` 內之合法 `.json`,以及與第 1 層同名之 `sub/btc.json`、`sub/btc_ma.json`:①`getKeysParam` 全等於 `['btc_ma']`(不含子層之檔名與資料夾名,同名者不重複);②`getTimeSeriesFull` 全等於第 1 層之兩序列.子層之檔若不與第 1 層同名,窮舉時會被 R-05 之讀檔路徑判斷(`${fd}/${key}.json` 須為一般檔案)濾掉而看不出差別,故同名之夾具為鑑別所必須(2026-12-22 變異首輪:四個 `levelLimit` 變異皆存活,補此夾具後被殺).既有 `test/unit-WDataTdprovide.test.mjs` 之夾具皆平放,分不出第 1 層與窮舉.

## R-02 key 須為單一檔名,讀檔路徑只經一處組成

**規則**
1. 凡以呼叫端給之 `key` 讀檔或查表之函數(`getTimeSeries`、`getTimeSeriesByTimeRange`,以及 `buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 之 `fun(key)`),`key` 須先經 `toKey`(wsemi `isFileName`:非空字串、不為 `.`／`..`、不含 `/`、`\`、NUL,Windows 下另不含冒號等不允許字元;且須為字串,數字與 BigInt 亦拒收),不符即 `invalid key: must be a single file name`(`getTimeSeries`、`getTimeSeriesByTimeRange` reject;`fun(key)` 因查無而以其固定訊息 reject,不讀檔).
2. 讀檔路徑一律由 `getFp(type, key)`(`path.resolve(fd, \`${key}.json\`)`)組成,不在他處自行組路徑;`key` 通過檢測後才進 `getFp`.檢測之值即使用之值(`toKey` 回傳之字串).
3. 檢測先於時間檢測與任何檔案存取(先 key、再 `timeStart`／`timeEnd`、再查檔).

**why**:`key` 直接拼進路徑時,`../outside`、`a/b`、`a\b`、磁碟機代號等可讀到兩資料夾之外之 `.json`.

**站點全集**(盤點樣式與期望命中數)
- `chkKey\(key\)`:2 處(`getTimeSeries`、`getTimeSeriesByTimeRange`)
- `\btoKey\(key\)`:4 處(`chkKey` 本體、`getKeysJson` 之列舉、`buildGetTimeSeriesByTimeRange` 之 `fun`、`buildGetTimeValueByTimeRange` 之 `fun`)
- `path\.(resolve|join)|\.json`:1 處(`getFp`)
- `fsReadJson\(`:1 處(`readSeries`,其路徑來自 `getFp`)

**判準**:上列盤點之命中數與站點全集相符;`test/unit-WDataTdprovideInput.test.mjs` 〈P1〉全綠;變異(移除 `chkKey`、`toKey` 改為恆通過、`getFp` 改為字串拼接)須使 〈P1〉轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P1〉(33 案):`../outside`、`a/b`、`a\b`、磁碟機代號、`.`、`..`、空字串、NUL、非字串型別;每個入口各一案;檢查先後順序;合法 key(含點、底線、空白、數字字串)之釘住案;數字與 BigInt 之 key 於同名檔存在時亦拒收.

## R-03 兩資料夾同名序列各依自己之資料夾讀取

**規則**
1. `getTimeSeriesFull` 對 `ohlc` 項一律讀 `fdOhlc`、對 `param` 項一律讀 `fdParam`(`readSeries('ohlc', …)`、`readSeries('param', …)`),不經 `getTimeSeries` 之 param 優先查找.衍生之 `getTimeSeriesFullByTimeRange`、`buildGet*` 隨之.
2. `getTimeSeries(key)` 之查找順序不變:`param` 有該檔即用 `param`,否則 `ohlc`;同名時回傳 `param` 者(使用端既有行為).`buildGetTimeSeriesByTimeRange` 之 `fun(key)` 於同名時回傳 `param` 者(後列覆蓋前列).
3. 快取依資料夾區分(`kpSeries`:以 `type` 為鍵之兩份 `Map`),同一序列各讀一次;回傳之陣列為快取內同一個陣列參照,JSDoc 載明呼叫端不得改動.
4. 資料夾與快取皆以 `type`(`'ohlc'`、`'param'`)查 `Map`(`fds`、`kpSeries`),不用三元運算子把「非 `param`」預設為 `ohlc`:`type` 傳錯時取不到資料夾即 throw,不靜默讀到另一個資料夾.(2026-12-22 mutcheck 首次評估時,三元運算子之預設分支使 6 個變異等價而存活,改查表後消失.)

**why**:先前 `getTimeSeriesFull` 之 `ohlc` 項經 `getTimeSeries` 取得而得到 `param` 資料夾之內容(同名時);資料起始時間 `ts` 由 `ohlc` 序列首筆判斷,隨之錯位.

**站點全集**:`readSeries\(`:3 處(`getTimeSeries` 一處依查找結果之 `type`,`getTimeSeriesFull` 之 `ohlc` 與 `param` 各一處);`type === 'param'`:0 處

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P2〉全綠(含同名時 `ohlc` 項之內容為 `fdOhlc` 者、`ts` 不受 `param` 影響);變異(`getTimeSeriesFull` 之 `ohlc` 改讀 `param`、兩資料夾共用同一快取)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P2〉(10 案,含 5 案現行正確行為之釘住)

## R-04 快取與查表一律用 Map

**規則**:凡以呼叫端給之字串(`key`、`time`、`timeStart:timeEnd` 組合)為鍵之快取與查表,一律用 `Map`;不用 `{}`、`Object.create(null)` 或 lodash `haskey` 取值.`Map` 之鍵為 `toKey` 通過之字串;單點查詢之複合鍵為 `` `${key}_${time}` ``.

**why**:純物件以 `getTimeSeries('toString')`、`'constructor'`、`'__proto__'` 取到原型鏈上之函數或物件而非查無.

**站點全集**:`new Map\(`:6 行(`fds`、`kpSeries`〔該行含內層兩份〕、`kp`、`kpVst`、`kps`、`kpt`);`=\s*\{\}\s*$|=\s*Object\.create|\bhaskey\b|\bkp[A-Za-z]*\[` 命中 0 處.

**判準**:兩盤點之命中數相符;`unit-WDataTdprovideInput` 〈P3〉全綠(含真有名為 `__proto__.json`、`constructor.json`、`toString.json` 之檔仍可讀);變異(任一 `Map` 改為 `{}`)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P3〉(24 案,含 1 案釘住).

## R-05 序列檔之認定於列舉與讀取共用同一判準

**規則**:序列檔須同時為:資料夾第 1 層、一般檔案(`fsIsFile(fp, { followLink: true })`:指向一般檔案之連結亦算;資料夾與懸空連結不算)、副檔名 `json`(大小寫敏感,`.JSON` 不算)、其主檔名可通過 `toKey`(如檔名 `.json` 之主檔名為空字串即不列).`getKeysParam`、`getTimeSeriesFull` 之列舉(`getKeysJson`)與 `getTimeSeries` 之查檔(`isSeriesFile`)共用 `isSeriesFile`/`getFp`,不各寫各的.

**why**:先前列舉不濾副檔名與檔案種類:`getKeysParam` 列出子資料夾名;名為 `x.json` 之資料夾使 `getTimeSeriesFull` 於讀取時失敗.

**站點全集**:`isSeriesFile\(`:3 處(`getKeysJson`、`getTimeSeries` 對 `param` 與 `ohlc` 各一);`getFileNameExt\(`:1 處(`getKeysJson`).

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P4〉全綠;變異(移除副檔名判斷、移除 `isSeriesFile`、`followLink` 改為 `false`)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P4〉(9 案,含 2 案釘住):子資料夾、`x.json` 資料夾、`.json` 檔、其他副檔名與大寫副檔名、目錄連結(junction)、檔案連結(以暫時覆寫 `fs.lstatSync`／`fs.statSync` 模擬,本機無權限建檔案符號連結)、懸空連結.

## R-06 起訖時間先於讀檔檢測

**規則**:接收 `timeStart`、`timeEnd` 之函數(`getTimeSeriesByTimeRange`、`getTimeSeriesFullByTimeRange`,`buildGetTimeSeriesByTimeRange` 與 `buildGetTimeValueByTimeRange` 經後者)須於讀檔與查表之前以 `chkTimeRange` 檢測(wsemi `istime`:秒時間字串 `YYYY-MM-DDTHH:mm:ss`),不符即 `invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss`(`timeEnd` 同形);先 `timeStart`、後 `timeEnd`;未給(`undefined`)與空字串同樣拒收.

**why**:先前 `getTimeSeriesByTimeRange` 缺檢測,起訖時間未給時比較結果為 `false` 而靜默回傳 `[]`,使呼叫端把「沒給」誤當「範圍內無資料」.

**站點全集**:`chkTimeRange\(`:2 處呼叫(`getTimeSeriesByTimeRange`、`getTimeSeriesFullByTimeRange`);`istime\(`:2 處(`chkTimeRange` 本體).

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P5〉全綠;變異(移除任一處 `chkTimeRange` 呼叫、`istime` 改恆真)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P5〉(22 案,含 2 案釘住):未給、`null`、空字串、僅日期、非字串、帶時差、毫秒、不存在之日期;檢測先後(key 先於時間、時間先於查檔).

## R-07 建構時檢測資料夾參數

**規則**:`WDataTdprovide(fdOhlc, fdParam)` 於建構時以 `chkPath(v, name, { nonBlank: true })` 依序檢測 `fdOhlc`、`fdParam`,回傳非空即同步 `throw new Error(msg)`(訊息為 wsemi 之 V19 固定詞彙,不含輸入值);檢測先於任何其他動作.資料夾不存在時建構不拋(行為不變),列舉或查檔時才報(`invalid fd: must be an existing folder` 或查無 key).

**why**:先前 `''` 被 `path.resolve` 解析為目前工作目錄,而非字串、純空白、含 NUL 者要到讀檔才以含路徑之訊息失敗.

**站點全集**:`chkPath\(`:2 處(`fdOhlc`、`fdParam`).

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P6〉全綠;變異(移除任一處、`nonBlank` 改 `false`、兩處檢測次序對調)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P6〉(20 案,含 2 案釘住):非字串、空字串、純空白(含全形空白)、NUL、兩者皆無效時先報 `fdOhlc`、不存在之資料夾之釘住.

## R-08 錯誤訊息固定詞彙、不輸出 console

**規則**
1. 所有 `new Error(` 之訊息為字面固定詞彙,不含樣板插值(不回顯 `key`、時間、路徑、資料);需要使用端知道原因者放錯誤物件屬性:`err.key`(查無 key、序列檔無資料、`fun(key)` 查無)、`err.time`(單點查無)、`err.timeStart`／`err.timeEnd`(給予之時間)與 `err.timeStartData`／`err.timeEndData`(資料之起訖),並於 JSDoc 註明.檢測不符之拒收(`invalid key: must be a single file name`、`invalid timeStart`、`invalid timeEnd`)不放屬性;`fun(key)`、`fun(key, time)` 查無時放呼叫端給予之原值;`err.timeStart`／`err.timeEnd` 只於已通過 `istime` 後之超出資料處放入.
2. 時間超出資料之訊息為 `invalid timeStart: must be >= timeStartData`、`invalid timeEnd: must be <= timeEndData`(`timeStartData`、`timeEndData` 為名稱而非值,沿用 wsemi 之 `must be <= vend` 形式,且使下游以名稱比對之既有測試仍可比對).
3. 套件內不輸出 console(程式碼行 0 處;註解掉之除錯行不算).

**站點全集**:`new Error\(`:11 處(`chkPath` 回傳 2、`invalid key: must be a single file name` 1、`invalid timeStart: must be a time string …`／`invalid timeEnd: …` 2、`time series file has no data` 1、`invalid key: must be an existing time series` 1、時間超出資料 2、`can not get series by key between timeStart and timeEnd` 1、`can not get value by key and time between timeStart and timeEnd` 1);`console\.` 於非註解行 0 處.

**判準**:命中數相符,`new Error(` 之引數不含 `` ` `` 與 `${`;`unit-WDataTdprovideInput` 〈P7〉全綠(含訊息不含 key、路徑與時間,且於單一 `console.*` 攔截下 0 次呼叫);變異(訊息改回含插值、移除錯誤屬性、加入 console)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P7〉(8 案,含 1 案釘住);既有 `unit-WDataTdprovide` 以固定訊息釘住六處訊息.
