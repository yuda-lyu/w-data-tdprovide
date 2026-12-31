# w-data-tdprovide
A provider for ohlc and trade data.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-data-tdprovide.svg?style=flat)](https://npmjs.org/package/w-data-tdprovide) 
[![license](https://img.shields.io/npm/l/w-data-tdprovide.svg?style=flat)](https://npmjs.org/package/w-data-tdprovide) 
[![npm download](https://img.shields.io/npm/dt/w-data-tdprovide.svg)](https://npmjs.org/package/w-data-tdprovide) 
[![npm download](https://img.shields.io/npm/dm/w-data-tdprovide.svg)](https://npmjs.org/package/w-data-tdprovide) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-data-tdprovide.svg)](https://www.jsdelivr.com/package/npm/w-data-tdprovide)

## 定位
讀取時間序列資料夾並提供區間查詢之工具

## 何時用 / 不適用
- 適用:K 線與指標序列分置兩資料夾、各序列以 `${key}.json` 存放,依序列鍵與時間區間讀取
- 適用:回測等需反覆查詢單點值時,先以區間建立查詢函數(`buildGetTimeValueByTimeRange`)
- 不適用:指標計算請用 w-data-trade;回測請用 w-trade-backtest;K 線下載請用 w-dwdata 系列(例如 w-dwdata-binance)
- 不適用:CSV 讀寫請用 w-data-csv;本套件只讀不寫
- 不適用:持續更新中之序列檔(首次讀取後即快取,不重讀;呼叫 `clear` 後才重新讀檔)

## API 一覽
<!-- wpt:api:start -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WDataTdprovide | fdOhlc, fdParam | ohlc與交易數據提供器 |

<!-- wpt:api:end -->

## Installation

### Using npm(ES6 module):
```alias
npm i w-data-tdprovide
```

#### Example:
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-data-tdprovide/blob/master/g.mjs)]
```alias
import fs from 'fs'
import path from 'path'
import WDataTdprovide from 'w-data-tdprovide'

async function test() {

    //建立示範資料夾, fdOhlc 放 K 線序列, fdParam 放指標參數序列, 各以 `${key}.json` 儲存
    let fdOhlc = './test/tmp/data-ohlc'
    let fdParam = './test/tmp/data-param'
    fs.mkdirSync(fdOhlc, { recursive: true })
    fs.mkdirSync(fdParam, { recursive: true })

    //ohlc 'btc', 8 根 4hr K 線
    let arrOhlc = [
        { time: '2020-01-01T00:00:00', Open: 7160.11, Close: 7173.32 },
        { time: '2020-01-01T04:00:00', Open: 7173.32, Close: 7195.23 },
        { time: '2020-01-01T08:00:00', Open: 7195.23, Close: 7225.01 },
        { time: '2020-01-01T12:00:00', Open: 7225.01, Close: 7209.83 },
        { time: '2020-01-01T16:00:00', Open: 7209.83, Close: 7188.77 },
        { time: '2020-01-01T20:00:00', Open: 7188.77, Close: 7200.85 },
        { time: '2020-01-02T00:00:00', Open: 7200.85, Close: 7156.44 },
        { time: '2020-01-02T04:00:00', Open: 7156.44, Close: 7130.02 },
    ]
    fs.writeFileSync(path.resolve(fdOhlc, 'btc.json'), JSON.stringify(arrOhlc), 'utf8')

    //param 'btc_ma', 1day 均線, 起始時間晚於 ohlc(均線需累積足量 K 線)
    let arrParam = [
        { time: '2020-01-01T20:00:00', param: 7198.835 },
        { time: '2020-01-02T00:00:00', param: 7196.021666666667 },
        { time: '2020-01-02T04:00:00', param: 7185.153333333333 },
    ]
    fs.writeFileSync(path.resolve(fdParam, 'btc_ma.json'), JSON.stringify(arrParam), 'utf8')

    //wdt, 建立資料提供器
    let wdt = WDataTdprovide(fdOhlc, fdParam)

    //getKeysParam, 列舉 fdParam 內全部 keys
    let keysParam = wdt.getKeysParam()
    console.log('getKeysParam:', keysParam)
    // => getKeysParam: [ 'btc_ma' ]

    //getTimeSeries, 依 key 讀取完整序列(先找 fdParam 再找 fdOhlc, 讀取後快取)
    let arrBtc = await wdt.getTimeSeries('btc')
    console.log('getTimeSeries:', arrBtc.length, '筆, 首筆', arrBtc[0])
    // => getTimeSeries: 8 筆, 首筆 { time: '2020-01-01T00:00:00', Open: 7160.11, Close: 7173.32 }

    //getTimeSeriesByTimeRange, 依 time 過濾(含頭含尾)
    let arrBtcRange = await wdt.getTimeSeriesByTimeRange('btc', '2020-01-01T04:00:00', '2020-01-01T12:00:00')
    console.log('getTimeSeriesByTimeRange:', arrBtcRange.map((v) => v.time))
    // => getTimeSeriesByTimeRange: [ '2020-01-01T04:00:00', '2020-01-01T08:00:00', '2020-01-01T12:00:00' ]

    //getTimeSeriesFull, 回傳兩資料夾全部序列
    let vs = await wdt.getTimeSeriesFull()
    console.log('getTimeSeriesFull:', vs.map((v) => `${v.type}:${v.key}(${v.arr.length}筆)`))
    // => getTimeSeriesFull: [ 'ohlc:btc(8筆)', 'param:btc_ma(3筆)' ]

    //getTimeSeriesFullByTimeRange, 依時間範圍過濾全部序列
    //  timeStart 不可早於資料起始時間(由各 ohlc 序列首筆判斷), timeEnd 不可晚於資料結束時間(由全部序列末筆判斷), 否則 throw
    let vst = await wdt.getTimeSeriesFullByTimeRange('2020-01-01T20:00:00', '2020-01-02T04:00:00')
    console.log('getTimeSeriesFullByTimeRange:', vst.map((v) => `${v.key}(${v.arr.length}筆)`))
    // => getTimeSeriesFullByTimeRange: [ 'btc(3筆)', 'btc_ma(3筆)' ]

    //buildGetTimeSeriesByTimeRange, 建立指定時間範圍之序列查詢函數
    let funSeries = await wdt.buildGetTimeSeriesByTimeRange('2020-01-01T20:00:00', '2020-01-02T04:00:00')
    let arrMa = await funSeries('btc_ma')
    console.log('funSeries:', arrMa)
    // => funSeries: [
    //   { time: '2020-01-01T20:00:00', param: 7198.835 },
    //   { time: '2020-01-02T00:00:00', param: 7196.021666666667 },
    //   { time: '2020-01-02T04:00:00', param: 7185.153333333333 }
    // ]

    //buildGetTimeValueByTimeRange, 建立指定時間範圍之單點查詢函數
    let funValue = await wdt.buildGetTimeValueByTimeRange('2020-01-01T20:00:00', '2020-01-02T04:00:00')
    let d = await funValue('btc', '2020-01-02T00:00:00')
    console.log('funValue:', d)
    // => funValue: { time: '2020-01-02T00:00:00', Open: 7200.85, Close: 7156.44 }

}
test()
    .catch((err) => {
        console.log('catch', err)
    })

```

## 用法
建立兩個序列資料夾後查詢區間與單點:

```alias
import fs from 'fs'
import WDataTdprovide from 'w-data-tdprovide'

//各序列以 `${key}.json` 存放, 內容為依 time 由小至大排序之陣列
fs.mkdirSync('./data-ohlc', { recursive: true })
fs.mkdirSync('./data-param', { recursive: true })
fs.writeFileSync('./data-ohlc/btc.json', JSON.stringify([
    { time: '2020-01-01T00:00:00', Close: 7173.32 },
    { time: '2020-01-01T04:00:00', Close: 7195.23 },
    { time: '2020-01-01T08:00:00', Close: 7225.01 },
]))
fs.writeFileSync('./data-param/btc_ma.json', JSON.stringify([
    { time: '2020-01-01T04:00:00', param: 7184.275 },
    { time: '2020-01-01T08:00:00', param: 7210.12 },
]))

let wdt = WDataTdprovide('./data-ohlc', './data-param')
console.log(wdt.getKeysParam())
// => [ 'btc_ma' ]
console.log(await wdt.getTimeSeriesByTimeRange('btc', '2020-01-01T04:00:00', '2020-01-01T08:00:00'))
// => [ { time: '2020-01-01T04:00:00', Close: 7195.23 }, { time: '2020-01-01T08:00:00', Close: 7225.01 } ]

//建立指定區間之單點查詢函數 (key, time)
let funValue = await wdt.buildGetTimeValueByTimeRange('2020-01-01T04:00:00', '2020-01-01T08:00:00')
console.log(await funValue('btc_ma', '2020-01-01T08:00:00'))
// => { time: '2020-01-01T08:00:00', param: 7210.12 }
```

### 快取與記憶體
- 已讀之序列、`getTimeSeriesFull` 之結果(含兩資料夾皆無序列時之空陣列)與各時間範圍之過濾結果皆快取於該實例, 同一查詢回傳同一參照(含同時呼叫).
- 尚未讀取過之 key 以 `getTimeSeries` 查詢時依資料夾現況判定, 其間新增之檔不必呼叫 `clear` 即可查得; 資料夾未變動時各 key 共用一次列舉, 逐一查詢大量 key 之耗時與檔案數成正比.
- 時間範圍之結果(`getTimeSeriesFullByTimeRange`、`buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange`)每個不同之範圍各留一份, 不自動淘汰, 占用之記憶體隨查詢過之範圍數增加.
- 上述三函數之第 3 參數 `opt.keys` 為所要查詢之 key 陣列: 給了只讀取所列之序列檔(查找順序同 `getTimeSeries`), 資料之起訖亦只由所列之序列判斷, 過濾結果不留快取. 只用到部分序列、資料夾內各序列起訖不同, 或以大量不同範圍查詢者宜給之. 任一 key 不存在即 reject(給了 `opt.skipMissing` 者除外, 見下); 空陣列為不取任何序列. 兩資料夾有同名序列時, 給了 `opt.keys` 者只取 `fdParam` 者, 未給者兩者皆取, 故資料之起訖可能不同. 給了而無效者於讀檔之前 reject: `opt` 不是一般物件(陣列、`Map`、類別實例等)為 `invalid opt: must be a readable object`, `opt.keys` 不是陣列為 `invalid opt.keys: must be an array of keys`, 其元素不符 key 之規則為 `invalid opt.keys[0]: must be a single file name`(數字為索引); `undefined`、`null` 為未給.
- 所列之 key 未必皆有序列檔者, 另給 `opt.skipMissing: true`(預設 `false`): 查無序列檔者, 含為字串而不可作為檔名者, 略過而不 reject; `getTimeSeriesFullByTimeRange` 之結果不含被略過者, 兩個查詢函數以該 key 查詢時照常 reject(`err.key`). 元素不是字串(`invalid opt.keys[0]: must be a string`)、序列檔無有效資料、內容不是合法 JSON、取不到其狀態或內容, 或起訖超出所列各序列者照舊 reject. 給了而不是布林值者 reject(`invalid opt.skipMissing: must be a boolean`); 未給 `opt.keys` 者無作用.
- 以 key 查詢序列失敗時, 以 `err.code` 分辨: 查無序列檔為 `E_KEY_MISSING`(附 `err.key`), key 不可作為檔名或不是字串為 `E_KEY_INVALID`; 其他代碼(如 `EACCES`)為系統錯誤碼. `buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 所回傳之查詢函數亦同(皆附 `err.key`, 為呼叫端給予之值): 該函數所含之序列查無該 key 為 `E_KEY_MISSING`; 有該 key 而範圍內或該時間無資料者無 `err.code`.
- 讀取序列檔失敗時附 `err.key`, 以訊息分辨: 取不到檔案之狀態或內容(無權限、被占用等)為 `can not access time series file`(`err.code` 為系統錯誤碼), 內容不是合法 JSON 為 `invalid time series file: must be a valid JSON text`, 內容為合法 JSON 而無有效資料為 `time series file has no data`.
- 時間範圍超出資料時, 除 `err.timeStart`、`err.timeStartData` 或 `err.timeEnd`、`err.timeEndData` 外, `err.key` 為決定該起始或結束時間之序列(相同者為先列者).
- 以大量不同範圍查詢(如滑動視窗)或序列檔已更新時, 呼叫 `wdt.clear()` 清除全部快取, 之後之查詢重新列舉與讀檔; 先前已回傳之陣列與已建立之查詢函數不受影響.

```alias
//資料夾內另有起始較晚之 eth 時, 查詢全部序列須晚於 eth 之首筆; 只查 btc 者不受其影響
let funBtc = await wdt.buildGetTimeSeriesByTimeRange('2020-01-01T00:00:00', '2020-01-01T08:00:00', { keys: ['btc'] })
console.log((await funBtc('btc')).length)
// => 3
```

## Breaking changes
晚於 1.0.96 之版本起(錯誤之分辨):
- **序列檔讀不到內容或內容不是合法 JSON 者, 訊息與無有效資料者分開**: 讀不到內容(無權限、被占用等)為 `can not access time series file`(`err.key`、`err.code`), 內容不是合法 JSON(含空檔)為 `invalid time series file: must be a valid JSON text`(`err.key`); `time series file has no data` 只用於內容為合法 JSON 而無有效資料者, 與讀取時檔案已不存在者. 以 `time series file has no data` 判斷前兩種情形者須一併比對新訊息.
- `buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 所回傳之查詢函數, 查無 key 與 key 不合之錯誤增加 `err.code`(`E_KEY_MISSING`、`E_KEY_INVALID`); 訊息、`err.key` 與 `err.time` 不變.
- `invalid timeStart: must be >= timeStartData` 與 `invalid timeEnd: must be <= timeEndData` 之錯誤增加 `err.key`, 為決定該端之序列; 訊息與其餘屬性不變.

晚於 1.0.95 之版本起(略過查無之 key 與錯誤代碼):
- 新增 `getTimeSeriesFullByTimeRange`、`buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 之 `opt.skipMissing`(見〈快取與記憶體〉); 先前忽略此鍵, 現給了而不是布林值者 reject.
- `invalid key: must be an existing time series` 與 `invalid key: must be a single file name` 之錯誤增加 `err.code`(`E_KEY_MISSING`、`E_KEY_INVALID`), 先前無此屬性; 訊息與 `err.key` 不變.

晚於 1.0.93 之版本起(列舉之次序):
- **`getKeysParam` 與 `getTimeSeriesFull`(各資料夾內)之次序改為依 key 之字碼單元由小至大**: 先前為檔案系統列舉之次序, 於 Windows 大小寫混合時不同(如 `a`、`B` 改為 `B`、`a`), 於 Linux 不固定. 依次序取用(如以固定之亂數種子挑選 key)者, 結果可能改變.
- 新增 `getTimeSeriesFullByTimeRange`、`buildGetTimeSeriesByTimeRange`、`buildGetTimeValueByTimeRange` 之 `opt.keys`(見〈快取與記憶體〉); 先前忽略第 3 參數, 現給了而不是一般物件者 reject.

晚於 1.0.92 之版本起(列舉與資料起訖之修正):
- **兩資料夾皆無序列時, `getTimeSeriesFull` 之空結果亦快取**: 先前每次重新列舉並回傳不同之空陣列, 之後放入之檔不呼叫 `clear` 即會列出; 現與有序列時相同, 回傳同一參照且只列舉一次. 查詢後才放入序列檔者, 放入後請呼叫 `clear`.
- **`fdOhlc`、`fdParam` 為連結而無權限取得其所指之資料夾時, 列舉之錯誤改變**: `getKeysParam`、`getTimeSeriesFull` 與各依時間範圍查詢全部序列之函數, 先前報 `invalid fd: must be an existing folder`, 現與 `getTimeSeries` 相同, 報 `can not access time series file` 並於 `err.code` 帶系統錯誤碼(對象為資料夾, 無 `err.key`). 以舊訊息判斷此情形者改讀 `err.code`; 連結所指不存在者照舊報 `invalid fd: must be an existing folder`.
- **名稱大小寫不同之檔取不到狀態時, 不再影響該 key**: 先前於不分大小寫之檔案系統, `fdParam` 內只有 `BTC.JSON` 或 `Btc.json` 且無權限時, `getTimeSeries('btc')` 拋 `can not access time series file`; 現視為無此序列, 改查 `fdOhlc`, 皆無則以查無 reject. 使用端不須調整.
- **檔名含 `\` 之檔(僅非 Windows 平台可有)不是序列**: 先前 `a\btc.json` 被當成 `btc`, 使既有之 `btc` 重複列入; 現不列入. 需要讀取者須將檔案改名.
- **資料之起訖由序列取得, 不設固定界限**: 先前依時間範圍查詢全部序列之函數以 1000-01-01 與 9999-01-01 為界, 其外之資料被拒; 現可查詢. 無 ohlc 序列時不限 `timeStart`, 無任何序列時起訖皆不限而回傳空陣列(先前早於 1000 年或晚於 9999-01-01 者 reject). 使用端不須調整.

晚於 1.0.91 之版本起(檔案存取與快取之修正):
- **`key` 於各平台皆套 Windows 之嚴格檔名規則**: 先前依執行平台判定. 尾端為點或空白、Windows 保留名稱(`con`、`nul`、`com1` 等, 含加副檔名者)之 key 改為 reject(`invalid key: must be a single file name`), 非 Windows 平台另拒冒號與 `< > " | ? *`; 主檔名為此類之 `.json` 檔亦不再列入 `getKeysParam` 與 `getTimeSeriesFull`. 使用此類名稱者須將檔案改名.
- **`key` 須與檔名完全相同(含大小寫)**: 先前於不分大小寫之檔案系統(Windows、macOS), `getTimeSeries('BTC')` 可讀到 `btc.json`, `getTimeSeries('x')` 可讀到 `x.JSON`; 現與列舉一致, 查無即 reject(`invalid key: must be an existing time series`). 請改用 `getKeysParam`、`getTimeSeriesFull` 所列之 key, 副檔名為大寫者改為小寫 `json`.
- **取不到檔案狀態時拋錯**: 序列檔存在而無權限或被占用等, 先前視為不是序列, 列舉少列該檔且不報錯, `getTimeSeries` 改讀另一資料夾之同名序列; 現拋 `can not access time series file`(`err.key`、`err.code`). 不存在者(含懸空連結)照舊略過. 請依 `err.code` 排除權限或占用後重試.
- **序列檔之各元素須為含 `time`(非空字串)之物件**: 先前陣列內有 `null` 等元素時, 讀取成功而於依時間範圍查詢時拋出原生錯誤, 或回報空字串之資料結束時間; 現於讀取時即報 `time series file has no data`(`err.key`). 不檢查 `time` 之格式. 請修正該序列檔.
- **`buildGetTimeValueByTimeRange` 之 `fun(key, time)` 分別比對 `key` 與 `time`**: 先前將兩者拼接後查表, 不同之組合可能取得另一序列之資料; 現須兩者皆相同, 且 `time` 須為字串(其他型別不再轉為字串), 否則以查無 reject.
- **相對路徑於建構時解析**: 先前每次讀取時才解析, 建構後變更工作目錄會改讀另一資料夾; 現固定為建構當時之資料夾. 需要改讀他處者請另建實例.
- **`fdOhlc`、`fdParam` 可為指向資料夾之連結**: 先前 `getTimeSeries` 可讀而列舉報資料夾不存在; 現列舉亦跟進.
- 新增 `clear`(見〈快取與記憶體〉); 同時多次呼叫 `getTimeSeriesFull` 或同一範圍之查詢, 現取得同一參照且只列舉一次.

晚於 1.0.88 之版本起(輸入檢查與錯誤訊息整理):
- **`key` 須為單一檔名**(wsemi `isFileName`: 非空字串, 不為 `.` 與 `..`, 不含 `/`、`\` 與 NUL 字元, Windows 下另不含冒號等檔名不允許之字元; 數字與 BigInt 亦拒收, 先前會轉為字串): 不符者 reject, 訊息為 `invalid key: must be a single file name`. 先前 `getTimeSeries('../x')` 之類 key 可讀到兩資料夾之外之 `.json`; 合法 key(含點、底線、空白)不受影響.
- **序列檔之認定**: 僅第 1 層、一般檔案(指向一般檔案之連結亦算)、副檔名為 `json` 者. `getKeysParam` 與 `getTimeSeriesFull` 不再列入子資料夾(含名為 `x.json` 之資料夾, 先前會使 `getTimeSeriesFull` 拋錯)、其他副檔名(含大寫 `.JSON`)之檔與懸空連結; `getKeysParam` 先前列出子資料夾名.
- **`getTimeSeriesByTimeRange` 之 `timeStart`、`timeEnd` 須為秒時間字串**(格式 `YYYY-MM-DDTHH:mm:ss`): 未給或無效改為 reject(`invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss` 或 `invalid timeEnd: …`), 先前靜默回傳 `[]`; 與 `getTimeSeriesFullByTimeRange`、`buildGet*` 之檢查一致, 後二者之訊息亦由 `invalid timeStart` 改為此形式.
- **兩資料夾有同名序列時各依自己之資料夾讀取**: `getTimeSeriesFull` 與其衍生函數之 `ohlc` 項先前誤為 `param` 資料夾之內容, 現為 `ohlc` 資料夾之內容; `getTimeSeries(key)` 與 `buildGetTimeSeriesByTimeRange` 之 `fun(key)` 仍以 `param` 優先.
- **快取改用 `Map`**: `getTimeSeries('toString')` 等與原型鏈同名之 key 不再回傳函數(查無即 reject); 回傳之陣列為快取內同一個陣列參照, 呼叫端不得改動, 須改動請先複製.
- **建構時檢查 `fdOhlc`、`fdParam`**: 須為非空且非純空白字串(含 NUL 字元者亦拒), 否則同步拋 `invalid fdOhlc: must be a non-empty string` 等(名稱為 `fdParam` 時同); 先前 `''` 被解析為目前工作目錄. 資料夾不存在時建構仍不拋, 列舉時才報.
- **錯誤訊息改為固定詞彙且不再輸出 console**: 不含 key、時間、路徑與資料, 需要之原因改放錯誤物件之屬性(`err.key`、`err.time`、`err.timeStart`、`err.timeEnd`、`err.timeStartData`、`err.timeEndData`). 依舊訊息文字比對者須改寫:

| 情形 | 舊訊息 | 新訊息 |
|---|---|---|
| 查無 key | `invalid key[${key}]`(另以 console 輸出兩資料夾之完整路徑) | `invalid key: must be an existing time series`(`err.key`) |
| 序列檔無有效資料 | `fp[${fp}] no data` | `time series file has no data`(`err.key`) |
| `timeStart` 早於資料起始 | `timeStart[…] < timeStartData[…]` | `invalid timeStart: must be >= timeStartData`(`err.timeStart`、`err.timeStartData`) |
| `timeEnd` 晚於資料結束 | `timeEnd[…] > timeEndData[…]` | `invalid timeEnd: must be <= timeEndData`(`err.timeEnd`、`err.timeEndData`) |
| `buildGetTimeSeriesByTimeRange` 之 `fun(key)` 查無 | `can not get series by key[…] bewteen timeStart[…] and timeEnd[…]` | `can not get series by key between timeStart and timeEnd`(`err.key`) |
| `buildGetTimeValueByTimeRange` 之 `fun(key, time)` 查無 | `can not get value by key[…] and time[…] bewteen timeStart[…] and timeEnd[…]` | `can not get value by key and time between timeStart and timeEnd`(`err.key`、`err.time`) |

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-data-tdprovide/global.html).
