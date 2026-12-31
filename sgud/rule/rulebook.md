# 規則帳本(rulebook)

> 藍圖:以規則為單位記程式碼須長成什麼樣.現況(做到哪)見 `sgud/state/state.md`.規則狀態:已做／部分／未做.
> 本帳本自 2026-11-26 建立(R-01);2026-12-22 輸入檢查與錯誤訊息整理(執行代號 td999)補入 R-02～R-08;2026-12-28 檔案存取與快取之修正(執行代號 td1731)補入 R-09～R-11;2026-12-29 列舉與資料起訖之修正(執行代號 td1854)補入 R-12;同日只取所列之序列與列舉之次序補入 R-13、R-14.
> 盤點指令一律在套件根執行,並先濾掉註解行(`//`、`*` 起首):`git grep -hnE "<樣式>" -- src/WDataTdprovide.mjs | grep -vE "^[0-9]+:\s*(//|\*|/\*)"`(下列只寫 `<樣式>` 與期望命中數;行號隨改動會移動,以函數名為準).

## 索引

| 編號 | 規則 | 狀態 |
|---|---|---|
| R-01 | 呼叫 wsemi 列舉函數(`fsTreeFolder` 等)須以設定物件明寫層數意圖,不用舊式數字或省略第 2 參數 | 已做 |
| R-02 | `key` 須通過 `isFileName`(單一檔名)才可組成讀檔路徑;讀檔路徑只經 `getFp` 一處組成 | 已做 |
| R-03 | 兩資料夾之同名序列各依自己之資料夾讀取;`getTimeSeries(key)` 之查找順序為 `param` 先、`ohlc` 後 | 已做 |
| R-04 | 快取與查表一律用 `Map`,不以呼叫端給之鍵作純物件屬性 | 已做 |
| R-05 | 序列檔之認定(第 1 層、一般檔案、副檔名 `json`、檔名完全相同)於列舉與讀取共用同一判定;取不到狀態者拋錯;逐一查詢各 key 之耗時與檔案數成正比 | 已做 |
| R-06 | 凡接收 `timeStart`、`timeEnd` 之函數,於讀檔之前先以 `chkTimeRange` 檢測 | 已做 |
| R-07 | 建構時 `fdOhlc`、`fdParam` 以 `chkPath(…, { nonBlank: true })` 檢測,不符即同步拋出 | 已做 |
| R-08 | 錯誤訊息一律為固定詞彙(不回顯 key、時間、路徑與資料),原因放錯誤物件屬性;套件內不輸出 console | 已做 |
| R-09 | 資料夾於建構時解析為絕對路徑;資料夾本身為連結者,列舉與讀取皆跟進,所指無權限者兩者皆報取不到 | 已做 |
| R-10 | 序列檔之各元素須為含 `time`(非空字串)之物件,於讀檔時檢查;讀不到、毀損與無有效資料分開報 | 已做 |
| R-11 | 同一實例之同一查詢回傳同一參照(含同時呼叫,亦含無任何序列時);快取不自動淘汰,以 `clear` 清除 | 已做 |
| R-12 | 資料之起訖由序列取得,不設固定界限 | 已做 |
| R-13 | 依時間範圍查詢全部序列之三函數可以 `opt.keys` 只取所列之序列:讀檔、起訖判斷與結果皆只及於所列者,不留快取;`opt.skipMissing` 為 `true` 者略過查無序列檔之 key | 已做 |
| R-14 | 列舉之次序依 key 之字碼單元由小至大,與檔案系統無關 | 已做 |

## R-01 wsemi 列舉函數須以設定物件明寫層數意圖

**規則**
1. wsemi 1.9.80 起,`fsTreeFolder`、`fsTreeFolderWithHash`、`fsGetFilesInFolder`、`fsGetFilesWithHashInFolder`、`fsGetFoldersInFolder`(及各 `*Core`)之第 2 參數為設定物件 `opt = {}`:`opt.levelLimit` 為有效正整數才限層,**未給即窮舉全部層級**(舊版第 2 參數為層數、預設 1 層);第 2 參數給了而非物件(舊寫法之數字)拋 `invalid opt: must be an object`,第 3 個引數有給拋 `invalid arguments: must be fd and opt only`.
2. 本套件呼叫這類函數時,第 2 參數一律為物件且**明寫層數意圖**:要第 1 層者寫 `{ levelLimit: 1 }`;本意窮舉者可省略第 2 參數,但須在呼叫處註明為刻意窮舉.不寫舊式數字,不依賴省略即第 1 層.
3. 序列檔皆平放於 `fdOhlc`、`fdParam` 下,故列舉只需第 1 層,不得改為窮舉.`getKeysParam` 與 `getTimeSeriesFull` 之列舉共用 `getKeysJson(type)` 單一站點(2026-12-22 起,先前為兩站).對外簽章、JSDoc 與預設不變.

**why**:省略第 2 參數之舊寫法於新版**靜默**由第 1 層變窮舉(無從以錯誤攔截),`fdOhlc`、`fdParam` 下若有子資料夾(備份夾、暫存夾),其內之 `.json` 會被當成序列:2026-12-22 以前使 `getKeysParam` 回傳不存在之 key、`getTimeSeriesFull` 讀不到而失敗;現行以 R-05 之讀檔路徑判斷濾掉不同名者,但與第 1 層同名者(如備份夾內之副本)窮舉時仍使 key 重複列入、同一序列被列兩次.

**站點全集**(盤點樣式:`\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(`;改用 `git grep -nE "<樣式>" -- src` 盤點,期望 1 處;根目錄範例與 README 另以 `-- g.mjs README.md` 盤點,期望 0 處)
- `getKeysJson` 內 `fsTreeFolder(getFdList(type), { levelLimit: 1 })`(`getKeysParam`、`getTimeSeriesFull` 之 `fdOhlc`、`fdParam` 共用此一站):已套(第 1 層)
- 共 1 站;根目錄範例 `g.mjs`、README、JSDoc 無此類呼叫.`hasName` 之 `fs.readdirSync` 只取第 1 層之名稱,不屬此類

**判準**:盤點命中 1 處且第 2 參數為物件;`test/unit-WDataTdprovideLevel.test.mjs` 全綠;植入「改回舊式數字／省略／`levelLimit: 2`／`null`／`0`／空物件」皆須使 `unit-WDataTdprovideLevel` 之案轉紅.

**測試對照**:`test/unit-WDataTdprovideLevel.test.mjs`——`fdOhlc`、`fdParam` 下除第 1 層之 `btc.json`、`btc_ma.json` 外,另放 `sub/`、`sub/deeper/` 內之合法 `.json`,以及與第 1 層同名之 `sub/btc.json`、`sub/btc_ma.json`:①`getKeysParam` 全等於 `['btc_ma']`(不含子層之檔名與資料夾名,同名者不重複);②`getTimeSeriesFull` 全等於第 1 層之兩序列.子層之檔若不與第 1 層同名,窮舉時會被 R-05 之讀檔路徑判斷(`${fd}/${key}.json` 須為一般檔案)濾掉而看不出差別,故同名之夾具為鑑別所必須(2026-12-22 變異首輪:四個 `levelLimit` 變異皆存活,補此夾具後被殺).既有 `test/unit-WDataTdprovide.test.mjs` 之夾具皆平放,分不出第 1 層與窮舉.

## R-02 key 須為單一檔名,讀檔路徑只經一處組成

**規則**
1. 凡以呼叫端給之 `key` 讀檔或查表之函數(`getTimeSeries`、`getTimeSeriesByTimeRange`,以及 `buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 之 `fun(key)`),`key` 須先經 `toKey`(wsemi `isFileName`:非空字串、不為 `.`／`..`、不含 `/`、`\`、NUL;且須為字串,數字與 BigInt 亦拒收),不符即 `invalid key: must be a single file name`(`getTimeSeries`、`getTimeSeriesByTimeRange` reject;`fun(key)` 因查無而以其固定訊息 reject,不讀檔).
2. 讀檔路徑一律由 `getFp(type, key)`(`path.resolve(fd, getName(key))`,`getName` 為 key 接上 `EXT_SERIES`,即 `${key}.json`)組成,不在他處自行組路徑;`key` 通過檢測後才進 `getFp`.檢測之值即使用之值(`toKey` 回傳之字串).
3. 檢測先於時間檢測與任何檔案存取(先 key、再 `timeStart`／`timeEnd`、再查檔).
4. `isFileName` 之設定固定為 `{ platform: 'win32', win32Strict: true }`:各平台皆套 Windows 之嚴格規則(另拒冒號、`< > " | ? *`、控制字元、尾端之點與空白、保留名稱),同一 key 於各平台之結果相同.依跨套件規格〈輸入參數之檢測機制〉之 S4(以外部值作為路徑之一段者,`platform` 固定給值).檢查對象為 key 本身,不是接上副檔名後之檔名.

**同類套件之用法對照**(2026-12-28 盤點)

| 套件 | 平台 | `win32Strict` | 檢查對象 |
|---|---|---|---|
| 本套件 `toKey` | 固定 win32 | 是 | key 本身 |
| w-dwdata-binance `checkPathName` | 固定 win32 | 是 | 名稱本身 |
| w-dwdata-ftp `getFpItem` | 依執行平台 | 是 | 主鍵值本身,副檔名於其後所接 |
| w-dwdata-tweq `getFdItemNew` | 依執行平台 | 是 | 主鍵值本身 |
| w-dwdata-builder `getFpItem`、w-dwdata-tweqmp、w-dwdata-tweqod | 依執行平台 | 否 | 名稱本身(w-dwdata-builder 為接上 `.json` 者) |

**why**:`key` 直接拼進路徑時,`../outside`、`a/b`、`a\b`、磁碟機代號等可讀到兩資料夾之外之 `.json`.

**站點全集**(盤點樣式與期望命中數)
- `chkKey\(key\)`:2 處(`getTimeSeries`、`getTimeSeriesByTimeRange`)
- `\btoKey\(`:5 處(`chkKey` 本體、`getKeyOfName`、`readKeys` 之元素檢查、`buildGetTimeSeriesByTimeRange` 之 `fun`、`buildGetTimeValueByTimeRange` 之 `fun`)
- `path\.(resolve|join)`:2 處(`getFp`;`fds` 之建構為資料夾本身之解析,見 R-09)
- `EXT_SERIES`:3 處(定義、`getName`、`getKeyOfName`);`\.json`:1 處(`EXT_SERIES` 之定義)
- `fsReadJson\(`:1 處(`readSeries`,其路徑來自 `getFp`)

**判準**:上列盤點之命中數與站點全集相符;`test/unit-WDataTdprovideInput.test.mjs` 〈P1〉全綠;變異(移除 `chkKey`、`toKey` 改為恆通過、`getFp` 改為字串拼接、移除 `platform` 或 `win32Strict`)須使 〈P1〉或 〈Q7〉轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P1〉(33 案):`../outside`、`a/b`、`a\b`、磁碟機代號、`.`、`..`、空字串、NUL、非字串型別;每個入口各一案;檢查先後順序;合法 key(含點、底線、空白、數字字串)之釘住案;數字與 BigInt 之 key 於同名檔存在時亦拒收.`unit-WDataTdprovideAccess` 〈Q7〉(3 案):尾端點與空白、保留名稱、冒號等於執行平台為 `win32` 與 `linux`(替身)時皆拒收,主檔名為此類之檔不列舉.

## R-03 兩資料夾同名序列各依自己之資料夾讀取

**規則**
1. `getTimeSeriesFull` 對 `ohlc` 項一律讀 `fdOhlc`、對 `param` 項一律讀 `fdParam`(`readSeries('ohlc', …)`、`readSeries('param', …)`),不經 `getTimeSeries` 之 param 優先查找.衍生之 `getTimeSeriesFullByTimeRange`、`buildGet*` 隨之.
2. `getTimeSeries(key)` 之查找順序不變:`param` 有該檔即用 `param`,否則 `ohlc`;同名時回傳 `param` 者(使用端既有行為).`buildGetTimeSeriesByTimeRange` 之 `fun(key)` 於同名時回傳 `param` 者(後列覆蓋前列).
3. 快取依資料夾區分(`kpSeries`:以 `type` 為鍵之兩份 `Map`),同一序列各讀一次;回傳之陣列為快取內同一個陣列參照,JSDoc 載明呼叫端不得改動.
4. 資料夾與快取皆以 `type`(`'ohlc'`、`'param'`)查 `Map`(`fds`、`kpSeries`),不用三元運算子把「非 `param`」預設為 `ohlc`:`type` 傳錯時取不到資料夾即 throw,不靜默讀到另一個資料夾.(2026-12-22 mutcheck 首次評估時,三元運算子之預設分支使 6 個變異等價而存活,改查表後消失.)

**why**:先前 `getTimeSeriesFull` 之 `ohlc` 項經 `getTimeSeries` 取得而得到 `param` 資料夾之內容(同名時);資料起始時間 `ts` 由 `ohlc` 序列首筆判斷,隨之錯位.

**站點全集**:`readSeries\(`:2 處(`findSeries` 一處依查找結果之 `type`,`getFull` 一處依序以 `ohlc`、`param` 呼叫);`type === 'param'`:0 處

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P2〉全綠(含同名時 `ohlc` 項之內容為 `fdOhlc` 者、`ts` 不受 `param` 影響);變異(`getTimeSeriesFull` 之 `ohlc` 改讀 `param`、兩資料夾共用同一快取)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P2〉(10 案,含 5 案現行正確行為之釘住)

## R-04 快取與查表一律用 Map

**規則**:凡以呼叫端給之字串(`key`、`time`、起訖時間)為鍵之快取與查表,一律用 `Map`;不用 `{}`、`Object.create(null)` 或 lodash `haskey` 取值.`Map` 之鍵為 `toKey` 通過之字串.由兩個以上之值組成之鍵不得拼接為可能相撞之字串:單點查詢為 `key` → `time` 之兩層 `Map`;`kpVst` 之 `` `${timeStart}:${timeEnd}` `` 兩段皆已通過 `istime` 而為固定 19 字元,不會相撞,故保留;`getName` 之 `` `${key}${EXT_SERIES}` `` 後段為常數,亦不相撞.

**why**:純物件以 `getTimeSeries('toString')`、`'constructor'`、`'__proto__'` 取到原型鏈上之函數或物件而非查無.以 `` `${key}_${time}` `` 拼接者,`key` 本可含底線,不同之 key 與 time 可拼成同一鍵而取得另一序列之資料.

**站點全集**:`new Map\(`:8 行(`fds`、`kpNames`、`kpSeries`〔該行含內層兩份〕、`kp`、`kpVst`、`kps`、`kpt`、`kpt` 之內層);`=\s*\{\}\s*$|=\s*Object\.create|\bhaskey\b|\bkp[A-Za-z]*\[` 命中 0 處;兩個以上之值拼接之字串(`` `\$\{[^}]*\}[^`]*\$\{ ``)2 處(`getName`、`kpVst` 之 `t`).

**判準**:各盤點之命中數相符;`unit-WDataTdprovideInput` 〈P3〉、`unit-WDataTdprovideAccess` 〈Q5〉全綠(含真有名為 `__proto__.json`、`constructor.json`、`toString.json` 之檔仍可讀);變異(任一 `Map` 改為 `{}`、單點查詢改回拼接)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P3〉(24 案,含 1 案釘住);`unit-WDataTdprovideAccess` 〈Q5〉(2 案):time 含他序列名稱之後段、time 非字串.

## R-05 序列檔之認定於列舉與讀取共用同一判準

**規則**
1. 序列檔須同時為:資料夾第 1 層、一般檔案(以 `statSync` 跟進連結:指向一般檔案之連結亦算;資料夾與懸空連結不算)、副檔名 `json`(大小寫敏感,`.JSON` 不算)、其主檔名可通過 `toKey`(如檔名 `.json` 之主檔名為空字串即不列).
2. 檔名與 key 之互換只經 `getName`(key 接上 `EXT_SERIES`)與 `getKeyOfName`(檔名去掉尾端之 `EXT_SERIES` 後須通過 `toKey`).列舉所得者為單一檔名而非路徑,不得以會切分路徑之函數(wsemi `getFileName`、`getFileTrueName`、`getFileNameExt`、`getClearPathName`,Windows 語意之 `path.parse`、`path.basename`)取主檔名:POSIX 之檔名可含反斜線,切分後成為另一個 key.
3. 列舉(`getKeysJson`)與讀取(`hasSeries`)共用 `toKey`、`EXT_SERIES` 與 `isFile`,不各寫各的.讀取之名稱由 key 組成,於不分大小寫之檔案系統以其他大小寫亦取得到檔案狀態,故 `hasSeries` 另以 `hasName` 核對資料夾內確有完全相同之檔名(含大小寫).
4. 取不到狀態者不得當成不是序列:只有 `CODES_MISSING`(`ENOENT`、`ENOTDIR`、`ELOOP`、`ENAMETOOLONG`)為不存在而略過,其餘(無權限、被占用等)以 `can not access time series file` 拋出(`err.key`、`err.code`);核對檔名時讀不到資料夾內容者同.
5. 狀態(含取不到狀態之錯誤)只於資料夾內確有完全相同之檔名時採用:名稱大小寫不同之檔取不到狀態時,視為無此序列而改查另一資料夾.
6. 不存在者不列舉(`hasSeries` 先取狀態):查 `fdOhlc` 之 key 時不必列舉 `fdParam`,且 `fdParam` 讀不到內容而其內無該檔時仍查得 `fdOhlc` 之序列.
7. 逐一查詢各 key 時,資料夾之修改時間與上次列舉時相同者共用該次列舉(`kpNames`),使總耗時與檔案數成正比;名稱不在其中者一律重新列舉,故新增之檔不必呼叫 `clear` 即可查得,不受修改時間之解析度影響.`kpNames` 只供 `hasName`,`getKeysParam` 每次皆重新列舉.**刻意之界限**:不分大小寫之檔案系統上,資料夾內另有僅大小寫不同之檔(如 `S0.JSON`)而以小寫逐一查詢者,名稱恆不在其中,故每次皆重新列舉;此種檔不是序列,屬資料夾內容有誤,不為此另設快取.

**量測**(2026-12-29,一資料夾 N 個檔,逐一查詢全部 key)

| N | 每 key 各列舉一次(改前) | 共用列舉(現行) |
|---|---|---|
| 1,000 | 1.4 秒 | 0.4 秒 |
| 5,000 | 23.4 秒 | 2.2 秒 |
| 20,000 | 60 秒內查完 5,634 個,推估 213 秒 | 8.5 秒 |

**why**:先前列舉不濾副檔名與檔案種類:`getKeysParam` 列出子資料夾名;名為 `x.json` 之資料夾使 `getTimeSeriesFull` 於讀取時失敗.2026-12-28 以前,`.JSON` 之檔不列舉而 `getTimeSeries` 於 Windows 可讀;狀態讀取失敗(wsemi `fsIsFile` 對任何錯誤皆回 `false`)使列舉少列檔案而不報錯,`getTimeSeries` 改用另一資料夾之同名序列.2026-12-29 以前,POSIX 上 `a\btc.json` 被當成 `btc` 而重複列入.

**站點全集**:`\bgetKeyOfName\(`:1 處(`getKeysJson`);`\bisFile\(type`:2 處(`getKeysJson`、`hasSeries`);`\bhasName\(`:2 處(`hasSeries`);`\bhasSeries\(`:2 處(`findSeries` 對 `param` 與 `ohlc` 各一);`\bisMissing\(`:2 處(`isFile`、`getFdList`);`statSync\(`:2 處(`isFile`、`hasName` 取資料夾之修改時間);`readdirSync\(`:1 處(`hasName`);`getFile(Name|TrueName|NameExt)|getClearPathName|path\.(parse|basename|extname)`:0 處;`fsIsFile\(`:0 處.讀檔(`fsReadJson`)失敗者一律於 `readSeries` 以 `time series file has no data` 拋出,不略過.

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P4〉與 `unit-WDataTdprovideAccess` 〈Q2〉〈Q3〉〈Q8〉全綠;變異(移除副檔名判斷、移除 `isFile`、略去檔名核對、改回以反斜線切分檔名、`CODES_MISSING` 減少任一碼或加入 `EACCES`、`EPERM`、`EBUSY`、狀態錯誤改回 `false`、名稱不同之檔之狀態錯誤照拋、一律先列舉、逐 key 重新列舉、不核對修改時間、名稱不在其中時不重新列舉)須轉紅.副檔名判斷於區分大小寫之檔案系統須由「同主檔名之非 json 檔」(`ma.txt` 對 `ma.json`,移除判斷即重複列入)鑑別,只有 `UP.JSON` 之夾具不足.

**測試對照**:`unit-WDataTdprovideInput` 〈P4〉(9 案,含 2 案釘住):子資料夾、`x.json` 資料夾、`.json` 檔、其他副檔名與大寫副檔名、目錄連結(junction)、檔案連結(以暫時覆寫 `fs.lstatSync`／`fs.statSync` 模擬,本機無權限建檔案符號連結)、懸空連結.`unit-WDataTdprovideAccess` 〈Q2〉(7 案,含 1 案釘住):大寫副檔名不可讀、key 大小寫不同者查無、改讀 `fdOhlc`、同主檔名之非 json 檔、名稱大小寫不同之檔取不到狀態(2 案)、檔名含反斜線(以記憶體內之 POSIX 檔案系統為替身,Windows 不能建此檔);〈Q3〉(11 案,含 5 案釘住):各錯誤碼之拋出與略過、不改用同名序列、非序列檔不受影響、資料夾內容讀不到;〈Q8〉(4 案,含 3 案釘住):各資料夾只列舉一次、列舉後新增、改名與刪除、`fdParam` 讀不到內容.

## R-06 起訖時間先於讀檔檢測

**規則**:接收 `timeStart`、`timeEnd` 之函數(`getTimeSeriesByTimeRange`、`getTimeSeriesFullByTimeRange`,`buildGetTimeSeriesByTimeRange` 與 `buildGetTimeValueByTimeRange` 經後者)須於讀檔與查表之前以 `chkTimeRange` 檢測(wsemi `istime`:秒時間字串 `YYYY-MM-DDTHH:mm:ss`),不符即 `invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss`(`timeEnd` 同形);先 `timeStart`、後 `timeEnd`;未給(`undefined`)與空字串同樣拒收.

**why**:先前 `getTimeSeriesByTimeRange` 缺檢測,起訖時間未給時比較結果為 `false` 而靜默回傳 `[]`,使呼叫端把「沒給」誤當「範圍內無資料」.

**站點全集**:`chkTimeRange\(`:2 處呼叫(`getTimeSeriesByTimeRange`、`getTimeSeriesFullByTimeRange`);`istime\(`:2 處(`chkTimeRange` 本體).

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P5〉全綠;變異(移除任一處 `chkTimeRange` 呼叫、`istime` 改恆真)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P5〉(30 案,含 2 案釘住):未給、`null`、空字串、僅日期、空白分隔、非字串、帶時差(`+08:00` 與 `Z`)、毫秒、不存在之日期;檢測先後(key 先於時間、時間先於查檔).

## R-07 建構時檢測資料夾參數

**規則**:`WDataTdprovide(fdOhlc, fdParam)` 於建構時以 `chkPath(v, name, { nonBlank: true })` 依序檢測 `fdOhlc`、`fdParam`,回傳非空即同步 `throw new Error(msg)`(訊息為 wsemi 之 V19 固定詞彙,不含輸入值);檢測先於任何其他動作.資料夾不存在時建構不拋(行為不變),列舉或查檔時才報(`invalid fd: must be an existing folder` 或查無 key).

**why**:先前 `''` 被 `path.resolve` 解析為目前工作目錄,而非字串、純空白、含 NUL 者要到讀檔才以含路徑之訊息失敗.

**站點全集**:`chkPath\(`:2 處(`fdOhlc`、`fdParam`).

**判準**:命中數相符;`unit-WDataTdprovideInput` 〈P6〉全綠;變異(移除任一處、`nonBlank` 改 `false`、兩處檢測次序對調)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P6〉(20 案,含 2 案釘住):非字串、空字串、純空白(含全形空白)、NUL、兩者皆無效時先報 `fdOhlc`、不存在之資料夾之釘住.

## R-08 錯誤訊息固定詞彙、不輸出 console

**規則**
1. 所有 `new Error(` 之訊息為字面固定詞彙,不含樣板插值(不回顯 `key`、時間、路徑、資料);需要使用端知道原因者放錯誤物件屬性:`err.key`(查無 key、序列檔無資料、內容不是合法 JSON、取不到檔案狀態或內容、`fun(key)` 查無;時間超出資料者為決定該端起訖之序列,相同者取先列者)、`err.code`(查無 key 為 `E_KEY_MISSING`,key 不可作為檔名或非字串為 `E_KEY_INVALID`,使用端據以分辨而不比對訊息,兩 `buildGet*` 之 `fun` 以 `setErrKey` 給相同代碼,有該 key 而範圍內或該時間無資料者不給;取不到檔案狀態或內容、資料夾內容或資料夾實際位置之系統錯誤碼;對象為資料夾而不屬任一 key 者 `err.key` 為 `undefined`)、`err.time`(單點查無)、`err.timeStart`／`err.timeEnd`(給予之時間)與 `err.timeStartData`／`err.timeEndData`(資料之起訖),並於 JSDoc 註明.檢測不符之拒收(`invalid timeStart`、`invalid timeEnd`)不放屬性,`invalid key: must be a single file name` 只放 `err.code`,不放 `err.key`(不回顯輸入值);`fun(key)`、`fun(key, time)` 查無時放呼叫端給予之原值;`err.timeStart`／`err.timeEnd` 只於已通過 `istime` 後之超出資料處放入.
2. 時間超出資料之訊息為 `invalid timeStart: must be >= timeStartData`、`invalid timeEnd: must be <= timeEndData`(`timeStartData`、`timeEndData` 為名稱而非值,沿用 wsemi 之 `must be <= vend` 形式,且使下游以名稱比對之既有測試仍可比對).
3. 套件內不輸出 console(程式碼行 0 處;註解掉之除錯行不算).

**站點全集**:`new Error\(`:13 處(`chkPath` 回傳 2、`can not access time series file` 1、`invalid key: must be a single file name` 1、`invalid timeStart: must be a time string …`／`invalid timeEnd: …` 2、`time series file has no data` 1、`invalid time series file: must be a valid JSON text` 1、`invalid key: must be an existing time series` 1、時間超出資料 2、`can not get series by key between timeStart and timeEnd` 1、`can not get value by key and time between timeStart and timeEnd` 1);`\bsetErrKey\(`:2 處(兩 `buildGet*` 之 `fun`);`\bkeyStart\b`、`\bkeyEnd\b`:各 3 處(`filterRange`);`console\.` 於非註解行 0 處.

**判準**:命中數相符,`new Error(` 之引數不含 `` ` `` 與 `${`;`unit-WDataTdprovideInput` 〈P7〉全綠(含訊息不含 key、路徑與時間,且於單一 `console.*` 攔截下 0 次呼叫);變異(訊息改回含插值、移除錯誤屬性、加入 console)須轉紅.

**測試對照**:`unit-WDataTdprovideInput` 〈P7〉(8 案,含 1 案釘住);`unit-WDataTdprovideKeys` 〈K5〉(5 案:兩代碼與有無 `err.key`,含兩 `buildGet*` 之 `fun`)、〈K6〉(2 案:時間超出資料之 `err.key`);既有 `unit-WDataTdprovide` 以固定訊息釘住六處訊息.

## R-09 資料夾之位置

**規則**
1. `fdOhlc`、`fdParam` 於建構時以 `path.resolve` 解析為絕對路徑(`fds`),其後不再使用原值;之後變更工作目錄不影響同一實例.
2. 資料夾本身為連結(符號連結、junction)者,列舉與讀取皆跟進:`fsTreeFolder` 不跟進本身為連結之資料夾,列舉前先由 `getFdList` 以 wsemi `fsRealPath` 取實際位置.實際位置於每次列舉時取得,不於建構時固定(建構時資料夾可尚未存在,見 R-07).
3. 取不到實際位置(`fsRealPath` 回 `null`,不帶原因)時,依資料夾本身之種類(wsemi `fsGetEntryKind`)處置:非連結者以原路徑列舉,由 `fsTreeFolder` 回報原因;為連結者以 `fs.realpathSync.native` 取得錯誤碼,以 `can not access time series file`(`err.code`)拋出,與單一查詢一致.連結互相指向(`CODES_MISSING`)者以原路徑列舉而報資料夾不存在.不得對連結直接以原路徑列舉:`fsTreeFolder` 不跟進連結,會把無權限報成 `invalid fd: must be an existing folder`.

**why**:逐次解析相對路徑時,變更工作目錄後同一實例之結果混自兩處(已快取者為舊處、未快取者為新處).資料夾為連結時,`getTimeSeries` 可讀而列舉報資料夾不存在.

**站點全集**:`path\.resolve\(fd(Ohlc|Param)\)`:1 行(`fds`);`fsRealPath\(`、`realpathSync`、`fsGetEntryKind\(`:各 1 處(`getFdList`);`\bgenErrAccess\(err\)`:1 處(`getFdList`).

**判準**:命中數相符;`unit-WDataTdprovideAccess` 〈Q1〉全綠;變異(移除任一 `path.resolve`、移除 `fsRealPath`、連結取不到實際位置時改以原路徑列舉、不分連結與否一律報取不到)須轉紅.

**測試對照**:`unit-WDataTdprovideAccess` 〈Q1〉(8 案,含 3 案釘住).

## R-10 序列檔之讀取與各元素

**規則**
1. `readSeries` 於讀檔時檢查:須為非空陣列,且各元素之 `time` 為非空字串(`isestr(get(m, 'time'))`),不符即以 `time series file has no data`(`err.key`)拋出且不快取.不檢查 `time` 之格式與排序(格式不同者以字串比較,為既有行為).
2. 讀檔失敗依 wsemi `fsReadJson` 之 `state` 分辨,皆附 `err.key` 且不快取:`unreadable`(無權限、被占用等)為 `can not access time series file`(`err.code` 為系統錯誤碼,同取不到檔案狀態者);`corrupt`(不是合法 JSON,含空檔)為 `invalid time series file: must be a valid JSON text`(無 `err.code`);`missing`(確認存在之後、讀取之前被刪除)同無有效資料者.

**why**:wsemi `isearr` 對長度 2 以上之陣列不檢查各元素;陣列內有 `null` 時,依時間範圍查詢拋出原生錯誤,末筆無 `time` 時資料結束時間成為空字串而拒絕全部範圍.無權限與被占用者排除後重試即可,毀損者須重產檔案,處置不同故訊息分開.

**站點全集**:`isestr\(`、`fsReadJson\(`:各 1 處(`readSeries`);`\bgenErrAccess\(r\.error`:1 處(`readSeries`).

**判準**:命中數相符;`unit-WDataTdprovideAccess` 〈Q4〉與 `unit-WDataTdprovideKeys` 〈K7〉全綠;變異(移除元素檢查、只查首筆、移除 `unreadable` 或 `corrupt` 任一分支、`missing` 併入任一分支)須轉紅.

**測試對照**:`unit-WDataTdprovideAccess` 〈Q4〉(8 案,含 1 案釘住);`unit-WDataTdprovideKeys` 〈K7〉(8 案).

## R-11 快取之參照與清除

**規則**
1. 同一實例之同一查詢回傳同一參照,含第一次尚未完成時之同時呼叫:`getFull`(列舉與讀檔)全程同步,`getTimeSeriesFull` 與 `getTimeSeriesFullByTimeRange` 於查快取至存快取之間不得有 `await`.尚未讀取以 `null` 表示(`vsFull`),不以結果之筆數判斷是否已快取:兩資料夾皆無序列時,空陣列亦為快取之結果.
2. 快取不自動淘汰(淘汰後同一查詢會得到不同參照).`kpVst` 每個不同之時間範圍各留一份,README 與 JSDoc 須寫明占用之記憶體隨範圍數增加.
3. `clear()` 清除全部快取(`kpSeries` 之兩份、`kp`、`vsFull`、`kpVst`、`kpNames`),之後重新列舉與讀檔;不改動已回傳之陣列,已建立之查詢函數照常使用.新增快取者須一併列入 `clear`.

**why**:查快取至存快取之間有 `await` 時,同時呼叫者各自列舉並得到不同之陣列.`clear` 只清範圍結果者,序列檔更新後呼叫仍得舊資料,故清除全部.

**站點全集**:`\bgetFull\(`:2 處(`getTimeSeriesFull`、`getTimeSeriesFullByTimeRange`);`\bawait\b`:3 處(`getTimeSeriesByTimeRange` 之 `getTimeSeries`、兩個 `buildGet*` 之 `getTimeSeriesFullByTimeRange`,皆不在查存快取之間);`vsFull !== null`:1 處(`getFull`);`\bsize\(|\.length\s*>`:0 處.

**判準**:命中數相符;`unit-WDataTdprovideAccess` 〈Q6〉全綠;變異(`getTimeSeriesFullByTimeRange` 改為 `await getTimeSeriesFull()`、`clear` 略去任一快取、空結果不快取)須轉紅.

**測試對照**:`unit-WDataTdprovideAccess` 〈Q6〉(5 案);`unit-WDataTdprovideInput` 〈P2〉之參照釘住案.

## R-12 資料之起訖由序列取得

**規則**
1. `getTimeSeriesFullByTimeRange` 判斷範圍是否超出資料時,起始取各 `ohlc` 序列首筆之最晚者,結束取全部序列末筆之最早者,皆自第一個序列起算,不以固定之時間字串為初值.
2. 無可判斷之序列時不限該端:無 `ohlc` 序列者不限 `timeStart`,無任何序列者起訖皆不限而回傳空陣列.

**why**:以固定時間為初值時,該時間即成為隱含之界限,1000 年以前與 9999-01-01 以後之資料通過 `istime` 而仍被拒,且錯誤物件之 `err.timeStartData`／`err.timeEndData` 為資料中不存在之時間.

**站點全集**:`'[0-9]{4}-[0-9]{2}`:0 處(程式碼內無固定之時間字串);`\bt[se] === null`:2 處;`\bt[se] !== null`:2 處.

**判準**:命中數相符;`unit-WDataTdprovideAccess` 〈Q9〉全綠;變異(任一端改回固定初值、比較方向相反、`param` 計入起始)須轉紅.

**測試對照**:`unit-WDataTdprovideAccess` 〈Q9〉(7 案,含 3 案釘住:最晚起始、最早結束之序列列於首、中、末時結果相同);`unit-WDataTdprovideInput` 〈P7〉之 `err.timeStartData`、`err.timeEndData`.

## R-13 只取所列之序列(`opt.keys`)

**規則**
1. `getTimeSeriesFullByTimeRange`、`buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 收第 3 參數 `opt`;`opt.keys` 給了只以 `findSeries` 取所列之序列(查找順序同 `getTimeSeries`),不列舉資料夾,依所列之次序、重複者只列一次;範圍之判斷與過濾同經 `filterRange`,只看所列者.
2. `opt.keys` 為 K3 之例外:給了而不是由單一檔名組成之陣列,或 `opt` 給了而非一般物件,一律於讀檔之前拒絕,不改用全部序列.不存在之 key 拒絕(同 `getTimeSeries` 之訊息、`err.key` 與 `err.code`),除第 4 點外不略過.空陣列為不取任何序列;`undefined`、`null` 為未給.
3. 給了 `opt.keys` 之結果不存入 `kpVst`;未給者照 R-11.
4. `opt.skipMissing`(布林值,預設 `false`)為 `true` 者:`opt.keys` 內查無序列檔者略過,為字串而不可作為檔名者不可能有序列檔,視同查無;起訖只由其餘者判斷,全部略過者同空陣列.只略過「查無」一種:元素不是字串、序列檔無有效資料、取不到其狀態、起訖超出者照舊拒絕.略過者不留紀錄,其後放入檔案即取得.給了而非布林值者於讀檔之前拒絕(未給 `opt.keys` 者亦然);未給 `opt.keys` 者無作用.
5. 兩資料夾有同名序列時,`opt.keys` 只取 `param` 者(同 `findSeries`),未給 `opt.keys` 者兩者皆取;故同一組 key 於兩種查法之資料起始時間可能不同,JSDoc 與 README 載明.

**why**:資料夾內各序列之起訖不同時,全部序列之共同範圍可能短於使用者所需,而使用者只用其中幾個序列;以大量不同範圍查詢全部序列者,每個範圍各留一份全部序列之過濾結果,記憶體隨範圍數增加.多策略回測時,部分策略所用之 key 可能沒有檔案;使用端須逐一試讀並比對錯誤訊息才分得出查無,故由本套件提供略過與代碼.

**站點全集**:`\bfilterRange\(`:2 處(所列者、全部);`\bfindSeries\b`:定義 1 處、使用 2 處(`getTimeSeries`、`readKeys` 之未略過者);`\blookSeries\b`(查無回 `null`):定義 1 處、使用 2 處(`findSeries`、`readKeys` 之略過者);`kpVst.set`:1 處(只於未給 `opt.keys` 時).

**判準**:命中數相符;`unit-WDataTdprovideKeys` 〈K1〉〈K2〉〈K4〉全綠;變異(起訖改看全部序列、任一 `buildGet*` 不傳 `opt`、空陣列當未給、不去重、型別恆為 `ohlc`、不檢名稱、`skipMissing` 恆為真或恆為假、略過時不濾掉不可作為檔名者、略過時不檢元素為字串)須轉紅.

**測試對照**:`unit-WDataTdprovideKeys` 〈K1〉(7 案)、〈K2〉(14 案)、〈K4〉(11 案).

## R-14 列舉之次序

**規則**:`getKeysJson` 回傳前以 `sort()` 之預設(字碼單元)排序,不用 `localeCompare`;故 `getKeysParam` 與 `getTimeSeriesFull`(先 `ohlc` 後 `param`,各資料夾內)之次序與檔案系統、語系無關.

**why**:各檔案系統列舉之次序不同(Windows 不分大小寫,部分 Linux 檔案系統無固定次序),使用端以固定之亂數種子依索引挑選 key 時,同一份資料於不同機器得不同結果.

**站點全集**:`\.sort\(`:1 處.

**判準**:命中數相符;`unit-WDataTdprovideKeys` 〈K3〉全綠(以替身打亂列舉之次序);變異(不排序、改用 `localeCompare`)須轉紅.

**測試對照**:`unit-WDataTdprovideKeys` 〈K3〉(1 案).
