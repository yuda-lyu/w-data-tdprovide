import fs from 'fs'
import path from 'path'
import each from 'lodash-es/each.js'
import every from 'lodash-es/every.js'
import filter from 'lodash-es/filter.js'
import first from 'lodash-es/first.js'
import get from 'lodash-es/get.js'
import last from 'lodash-es/last.js'
import chkPath from 'wsemi/src/chkPath.mjs'
import fsGetEntryKind from 'wsemi/src/fsGetEntryKind.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import isFileName from 'wsemi/src/isFileName.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import istime from 'wsemi/src/istime.mjs'


//CODES_MISSING, 取檔案狀態得此類錯誤碼者為不存在: ENOENT(不存在, 含懸空連結)、ENOTDIR(上層不是資料夾)、ELOOP(互相指向之連結)、ENAMETOOLONG(名稱過長, 不可能存在); 其餘(無權限、被占用等)為取不到狀態
let CODES_MISSING = ['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']


//isMissing, 錯誤是否代表不存在
let isMissing = (err) => {
    return CODES_MISSING.includes(get(err, 'code'))
}


//EXT_SERIES, 序列檔之副檔名(含點, 區分大小寫)
let EXT_SERIES = '.json'


/**
 * ohlc與交易數據提供器
 *
 * 讀取兩資料夾內以`${key}.json`儲存之時間序列，各檔案為[{time,...}]陣列，time為秒時間字串(格式'YYYY-MM-DDTHH:mm:ss')且由小至大排序
 *
 * 序列檔之認定：位於資料夾第1層、為一般檔案(連結指向一般檔案者亦算)、副檔名為json(小寫)、主檔名符合下述key之規則；子資料夾與其內之檔、其他副檔名(含大寫之JSON)之檔、資料夾與懸空連結皆不是序列，不被列舉亦不被讀取；列舉與讀取共用同一判定，key須與檔名(不含副檔名)完全相同，於不分大小寫之檔案系統亦區分大小寫；檔名含'\\'之檔(僅非Windows平台可有)不符key之規則，不是序列，亦不影響其他key
 *
 * 檔案或資料夾存在而取不到其狀態或內容(如無權限、被占用)時拋錯，不當成不存在，亦不回傳少列檔案之結果
 *
 * key須為單一檔名(以wsemi之isFileName判定，各平台皆套Windows之嚴格規則：非空字串，不為'.'與'..'，不含'/'、'\\'、冒號、< > " | ? *與控制字元，尾端不為點或空白，不為con、nul、com1等Windows保留名稱)，否則reject，訊息為固定詞彙'invalid key: must be a single file name'，err.code為'E_KEY_INVALID'，不會讀到資料夾之外之檔；只收字串，數字亦拒收
 *
 * 所有錯誤訊息皆為固定詞彙，不含key、時間、路徑與資料，亦不輸出console；需要知道原因者讀錯誤物件之屬性：查無key之err.key(key字串)與err.code(固定為'E_KEY_MISSING')，序列檔無資料或內容不是合法JSON之err.key，取不到序列檔之狀態或內容，或依key查詢者(getTimeSeries、getTimeSeriesByTimeRange，與給了opt.keys之三函數)核對檔名時讀不到資料夾內容(訊息皆為'can not access time series file')之err.key與err.code(系統錯誤碼，如'EACCES')，列舉時資料夾為連結而無權限取得其所指之資料夾(訊息同為'can not access time series file')之err.code(不屬任一key，無err.key)，列舉時讀不到資料夾內容(訊息為'operation failed (code EACCES)'之形式)之err.code，查無資料之單點或序列查詢函數之err.key與err.time(單點者)，並於key不合或該函數所含之序列查無該key時給err.code('E_KEY_INVALID'、'E_KEY_MISSING')，有該key而範圍內或該時間無資料者無err.code，時間範圍超出資料時，訊息為'invalid timeStart: must be >= timeStartData'或'invalid timeEnd: must be <= timeEndData'(其中timeStartData與timeEndData為名稱而非值)，err.timeStart或err.timeEnd為呼叫端給予之時間，err.timeStartData或err.timeEndData為資料之起始或結束時間，err.key為決定該起始或結束時間之序列(相同者為先列者)
 *
 * 序列檔之內容須為合法JSON，否則訊息為'invalid time series file: must be a valid JSON text'；且須為非空陣列，各元素須為含time(非空字串，不檢查其格式)之物件，否則視為無有效資料，訊息為'time series file has no data'(列舉或查檔之後、讀取之前被刪除者亦同)
 *
 * 讀取後以Map快取，同一序列重複讀取只讀檔一次，且同名序列於兩資料夾各自快取；回傳之陣列為快取內同一個陣列參照，呼叫端不得改動(增刪或修改其元素)，須改動請先複製；getTimeSeriesFull之結果亦快取，兩資料夾皆無序列時亦同，之後新增之檔須呼叫clear才會列入
 *
 * getTimeSeries於尚未讀取之key查檔時，資料夾未變動則共用一次列舉所得之檔名(逐一查詢大量key時不重複列舉)；其後新增、改名或刪除之檔依現況判定，不須呼叫clear
 *
 * getTimeSeriesFullByTimeRange與buildGetTimeSeriesByTimeRange、buildGetTimeValueByTimeRange所用之各時間範圍過濾結果亦快取，同一範圍回傳同一參照；每個不同之範圍各留一份且不自動淘汰，占用之記憶體隨查詢過之範圍數增加，以大量不同範圍查詢者(如滑動視窗)可適時呼叫clear清除，或給opt.keys
 *
 * 上述三函數之opt.keys為所要查詢之key陣列：給了只讀取所列之序列檔(查找順序同getTimeSeries)，資料之起訖亦只由所列之序列判斷，過濾結果不留快取；適用於只用到部分序列、各序列起訖不同，或以大量不同範圍查詢者。給了而無效者於讀檔之前reject，訊息依序為：opt給了(非undefined、null)而非一般物件者'invalid opt: must be a readable object'，opt.keys非陣列者'invalid opt.keys: must be an array of keys'，其元素不符key之規則者'invalid opt.keys[0]: must be a single file name'(數字為該元素之索引)。所列之任一key查無序列檔者reject
 *
 * opt.skipMissing為true時，opt.keys內查無序列檔者(含為字串而不可作為檔名，故不可能有序列檔者)略過而不reject，供所列之key未必皆有檔之使用者：getTimeSeriesFullByTimeRange之回傳不含被略過者，兩查詢函數以該key查詢時照常reject；元素不是字串者仍reject('invalid opt.keys[0]: must be a string')，序列檔無資料、內容不是合法JSON、取不到其狀態或內容，或起訖超出所列各序列者亦照舊reject。未給(undefined、null)為false，給了須為布林值，否則reject('invalid opt.skipMissing: must be a boolean')；未給opt.keys者無作用
 *
 * 兩資料夾有同名序列時，給了opt.keys者只取fdParam者(起始時間不受其限制，同其他param序列)，未給者兩者皆取，故資料之起訖可能不同
 *
 * 列舉之次序(getKeysParam、getTimeSeriesFull之各資料夾內)依key之字碼單元由小至大，與檔案系統無關
 *
 * @class
 * @param {String} fdOhlc 輸入儲存K線(ohlc)序列資料夾字串，可為指向資料夾之連結，相對路徑於建構時依當時之工作目錄解析，須為非空且非純空白字串，否則同步拋出Error(訊息為'invalid fdOhlc: must be a non-empty string'或'invalid fdOhlc: must be a non-blank string'等，不含輸入值)；資料夾不存在時建構不拋錯，列舉(getKeysParam、getTimeSeriesFull)時才拋出Error('invalid fd: must be an existing folder')
 * @param {String} fdParam 輸入儲存指標參數序列資料夾字串，規則同fdOhlc(訊息之名稱為fdParam)
 * @returns {Object} 回傳數據提供器物件，提供getKeysParam列舉fdParam內keys函數(僅列第1層之json序列檔)，getTimeSeries(key)讀取序列函數(先找fdParam再找fdOhlc，同名時回傳fdParam者，讀取後快取，key不合或查無key時reject)，getTimeSeriesByTimeRange(key,timeStart,timeEnd)依time過濾(含頭含尾)函數(timeStart與timeEnd須為秒時間字串，否則reject)，getTimeSeriesFull讀取兩資料夾全部序列函數(回傳[{type,key,arr}]，type為'ohlc'或'param'，各依自己之資料夾讀取，兩資料夾有同名序列時各列一項、內容各為自己資料夾之資料)，getTimeSeriesFullByTimeRange(timeStart,timeEnd,opt)依時間範圍過濾全部序列函數(timeStart不可早於資料起始時間，由各ohlc序列首筆判斷；timeEnd不可晚於資料結束時間，由全部序列末筆判斷；否則reject；無ohlc序列時不限起始，無任何序列時起訖皆不限而回傳空陣列；opt.keys給了只過濾所列之序列，回傳依所列之次序而重複者只列一次，任一不存在即reject，opt.skipMissing為true時略過，空陣列為不取任何序列)，buildGetTimeSeriesByTimeRange(timeStart,timeEnd,opt)建立序列查詢函數fun(key)(同名序列回傳後列者，即param)，buildGetTimeValueByTimeRange(timeStart,timeEnd,opt)建立單點查詢函數fun(key,time)，後兩者之opt同前，查無資料時reject，clear清除全部快取函數(之後之查詢重新列舉與讀檔，先前已回傳之陣列與已建立之查詢函數不受影響)
 * @example
 *
 * import fs from 'fs'
 * import path from 'path'
 * import WDataTdprovide from './src/WDataTdprovide.mjs'
 *
 * //建立示範資料夾, fdOhlc 放 K 線序列, fdParam 放指標參數序列, 各以 `${key}.json` 儲存
 * let fdOhlc = './test/tmp/data-ohlc'
 * let fdParam = './test/tmp/data-param'
 * fs.mkdirSync(fdOhlc, { recursive: true })
 * fs.mkdirSync(fdParam, { recursive: true })
 *
 * //ohlc 'btc', 8 根 4hr K 線
 * let arrOhlc = [
 *     { time: '2020-01-01T00:00:00', Open: 7160.11, Close: 7173.32 },
 *     { time: '2020-01-01T04:00:00', Open: 7173.32, Close: 7195.23 },
 *     { time: '2020-01-01T08:00:00', Open: 7195.23, Close: 7225.01 },
 *     { time: '2020-01-01T12:00:00', Open: 7225.01, Close: 7209.83 },
 *     { time: '2020-01-01T16:00:00', Open: 7209.83, Close: 7188.77 },
 *     { time: '2020-01-01T20:00:00', Open: 7188.77, Close: 7200.85 },
 *     { time: '2020-01-02T00:00:00', Open: 7200.85, Close: 7156.44 },
 *     { time: '2020-01-02T04:00:00', Open: 7156.44, Close: 7130.02 },
 * ]
 * fs.writeFileSync(path.resolve(fdOhlc, 'btc.json'), JSON.stringify(arrOhlc), 'utf8')
 *
 * //param 'btc_ma', 1day 均線, 起始時間晚於 ohlc(均線需累積足量 K 線)
 * let arrParam = [
 *     { time: '2020-01-01T20:00:00', param: 7198.835 },
 *     { time: '2020-01-02T00:00:00', param: 7196.021666666667 },
 *     { time: '2020-01-02T04:00:00', param: 7185.153333333333 },
 * ]
 * fs.writeFileSync(path.resolve(fdParam, 'btc_ma.json'), JSON.stringify(arrParam), 'utf8')
 *
 * //wdt, 建立資料提供器
 * let wdt = WDataTdprovide(fdOhlc, fdParam)
 *
 * //getKeysParam, 列舉 fdParam 內全部 keys
 * let keysParam = wdt.getKeysParam()
 * console.log('getKeysParam:', keysParam)
 * // => getKeysParam: [ 'btc_ma' ]
 *
 * //getTimeSeries, 依 key 讀取完整序列(先找 fdParam 再找 fdOhlc, 讀取後快取)
 * let arrBtc = await wdt.getTimeSeries('btc')
 * console.log('getTimeSeries:', arrBtc.length, '筆, 首筆', arrBtc[0])
 * // => getTimeSeries: 8 筆, 首筆 { time: '2020-01-01T00:00:00', Open: 7160.11, Close: 7173.32 }
 *
 * //getTimeSeriesByTimeRange, 依 time 過濾(含頭含尾)
 * let arrBtcRange = await wdt.getTimeSeriesByTimeRange('btc', '2020-01-01T04:00:00', '2020-01-01T12:00:00')
 * console.log('getTimeSeriesByTimeRange:', arrBtcRange.map((v) => v.time))
 * // => getTimeSeriesByTimeRange: [ '2020-01-01T04:00:00', '2020-01-01T08:00:00', '2020-01-01T12:00:00' ]
 *
 * //getTimeSeriesFull, 回傳兩資料夾全部序列
 * let vs = await wdt.getTimeSeriesFull()
 * console.log('getTimeSeriesFull:', vs.map((v) => `${v.type}:${v.key}(${v.arr.length}筆)`))
 * // => getTimeSeriesFull: [ 'ohlc:btc(8筆)', 'param:btc_ma(3筆)' ]
 *
 * //getTimeSeriesFullByTimeRange, 依時間範圍過濾全部序列
 * //  timeStart 不可早於資料起始時間(由各 ohlc 序列首筆判斷), timeEnd 不可晚於資料結束時間(由全部序列末筆判斷), 否則 throw
 * let vst = await wdt.getTimeSeriesFullByTimeRange('2020-01-01T20:00:00', '2020-01-02T04:00:00')
 * console.log('getTimeSeriesFullByTimeRange:', vst.map((v) => `${v.key}(${v.arr.length}筆)`))
 * // => getTimeSeriesFullByTimeRange: [ 'btc(3筆)', 'btc_ma(3筆)' ]
 *
 * //buildGetTimeSeriesByTimeRange, 建立指定時間範圍之序列查詢函數
 * let funSeries = await wdt.buildGetTimeSeriesByTimeRange('2020-01-01T20:00:00', '2020-01-02T04:00:00')
 * let arrMa = await funSeries('btc_ma')
 * console.log('funSeries:', arrMa)
 * // => funSeries: [
 * //   { time: '2020-01-01T20:00:00', param: 7198.835 },
 * //   { time: '2020-01-02T00:00:00', param: 7196.021666666667 },
 * //   { time: '2020-01-02T04:00:00', param: 7185.153333333333 }
 * // ]
 *
 * //buildGetTimeValueByTimeRange, 建立指定時間範圍之單點查詢函數
 * let funValue = await wdt.buildGetTimeValueByTimeRange('2020-01-01T20:00:00', '2020-01-02T04:00:00')
 * let d = await funValue('btc', '2020-01-02T00:00:00')
 * console.log('funValue:', d)
 * // => funValue: { time: '2020-01-02T00:00:00', Open: 7200.85, Close: 7156.44 }
 *
 * //opt.keys, 只查所列之序列, 資料之起訖亦只由其判斷(btc_ma 首筆較晚, 只取 btc 者不受影響)
 * let funBtc = await wdt.buildGetTimeSeriesByTimeRange('2020-01-01T00:00:00', '2020-01-02T04:00:00', { keys: ['btc'] })
 * console.log('funBtc:', (await funBtc('btc')).length, '筆')
 * // => funBtc: 8 筆
 *
 */
let WDataTdprovide = (fdOhlc, fdParam) => {

    //check, 工廠類同步throw且先於任何副作用, 訊息為固定詞彙(不含輸入值)
    let msgOhlc = chkPath(fdOhlc, 'fdOhlc', { nonBlank: true })
    if (msgOhlc) {
        throw new Error(msgOhlc)
    }
    let msgParam = chkPath(fdParam, 'fdParam', { nonBlank: true })
    if (msgParam) {
        throw new Error(msgParam)
    }

    //fds, 兩資料夾(type為'ohlc'或'param')之絕對路徑, 相對路徑於建構時即解析, 之後變更工作目錄不影響; 以Map查表而不以三元運算子預設為ohlc, type不是此二者時取不到資料夾即throw, 不靜默讀到另一個資料夾
    let fds = new Map([['ohlc', path.resolve(fdOhlc)], ['param', path.resolve(fdParam)]])

    //getName, 序列檔之檔名, key須已通過toKey
    let getName = (key) => {
        return `${key}${EXT_SERIES}`
    }

    //getFp, 序列檔路徑(type為'param'或'ohlc'), 讀檔路徑一律為`${fd}/${key}.json`, key須已通過toKey
    let getFp = (type, key) => {
        return path.resolve(fds.get(type), getName(key))
    }

    //toKey, key須為字串(isFileName亦收數字, 故另判)且為單一檔名(wsemi isFileName, 擋下'..'、'a/b'、'a\\b'、磁碟機代號等跳出資料夾之寫法; 固定套Windows之嚴格規則而不依執行平台, 同一key於各平台之結果相同), 否則回傳null
    let toKey = (key) => {
        if (typeof key !== 'string' || !isFileName(key, { platform: 'win32', win32Strict: true })) {
            return null
        }
        return key
    }

    //getKeyOfName, 檔名(單一名稱, 非路徑)去掉尾端之副檔名即為key; 副檔名不合或其餘部分不可作為key者(例如檔名為'.json'時為空字串)回傳null; 不以路徑函數切分, POSIX之檔名可含'\', 切分會得到另一個key
    let getKeyOfName = (name) => {
        return name.endsWith(EXT_SERIES) ? toKey(name.slice(0, -EXT_SERIES.length)) : null
    }

    //genErrAccess, 取不到檔案狀態、資料夾內容或資料夾實際位置之錯誤, 訊息為固定詞彙, 系統錯誤碼放code; 對象為資料夾而不屬任一key者不給key
    let genErrAccess = (err, key) => {
        let e = new Error('can not access time series file')
        if (key !== undefined) {
            e.key = key
        }
        e.code = get(err, 'code')
        return e
    }

    //isFile, 序列檔路徑是否為一般檔案(連結指向一般檔案者亦算, 資料夾與懸空連結不算); 不存在者回傳false, 取不到狀態者throw, 不當成不存在(否則列舉會少列檔案, 讀取會改用另一資料夾之同名序列)
    let isFile = (type, key) => {
        try {
            return fs.statSync(getFp(type, key)).isFile()
        }
        catch (err) {
            if (isMissing(err)) {
                return false
            }
            throw genErrAccess(err, key)
        }
    }

    //kpNames, 各資料夾最近一次列舉所得之名稱, 逐一查詢多個key時共用, 使總耗時不隨檔案數之平方增加; 只供hasName核對名稱, 不用於getKeysParam與getTimeSeriesFull
    let kpNames = new Map()

    //hasName, 資料夾(type為'param'或'ohlc')內是否有key之檔名(含大小寫完全相同); 項目之新增、刪除與改名皆改變資料夾之修改時間, 故修改時間與列舉時相同者共用該次列舉(先取修改時間再列舉, 其間有變動者下次即重新列舉); 名稱不在其中者一律重新列舉, 不受修改時間之解析度影響
    let hasName = (type, key) => {
        let fd = fds.get(type)
        let name = getName(key)
        try {
            let { mtimeMs } = fs.statSync(fd)
            let r = kpNames.get(type)
            if (!r || r.mtimeMs !== mtimeMs || !r.names.has(name)) {
                r = { mtimeMs, names: new Set(fs.readdirSync(fd)) }
                kpNames.set(type, r)
            }
            return r.names.has(name)
        }
        catch (err) {
            throw genErrAccess(err, key)
        }
    }

    //hasSeries, 資料夾(type為'param'或'ohlc')內是否有key之序列檔, key須已通過toKey; 不分大小寫之檔案系統以其他大小寫亦取得到檔案狀態(如'x.json'對'X.JSON'), 故狀態(含取不到狀態之錯誤)只於資料夾內確有完全相同之檔名時採用; 不存在者不必列舉
    let hasSeries = (type, key) => {
        let b = false
        try {
            b = isFile(type, key)
        }
        catch (err) {
            if (hasName(type, key)) {
                throw err
            }
        }
        return b && hasName(type, key)
    }

    //chkKey, 回傳通過檢測之key字串, 否則throw
    let chkKey = (key) => {
        let k = toKey(key)
        if (k === null) {
            let err = new Error('invalid key: must be a single file name')
            err.code = 'E_KEY_INVALID'
            throw err
        }
        return k
    }

    //chkTimeRange, 起訖時間須為秒時間字串
    let chkTimeRange = (timeStart, timeEnd) => {
        if (!istime(timeStart)) {
            throw new Error('invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
        }
        if (!istime(timeEnd)) {
            throw new Error('invalid timeEnd: must be a time string YYYY-MM-DDTHH:mm:ss')
        }
    }

    //getFdList, 供列舉之資料夾位置: fsTreeFolder不跟進本身為連結之資料夾, 故先取實際位置
    //  無法取得(null)而本身為連結者(如所指無權限), 以原路徑列舉會被報成資料夾不存在, 且fsRealPath不提供原因, 故另取其錯誤碼拋出; 互相指向之連結等不存在者與非連結者以原路徑列舉, 由fsTreeFolder回報原因
    let getFdList = (type) => {
        let fd = fds.get(type)
        let fdReal = fsRealPath(fd)
        if (fdReal !== null) {
            return fdReal
        }
        if (get(fsGetEntryKind(fd), 'success') !== 'link') {
            return fd
        }
        try {
            return fs.realpathSync.native(fd)
        }
        catch (err) {
            if (isMissing(err)) {
                return fd
            }
            throw genErrAccess(err)
        }
    }

    //getKeysJson, 列舉指定資料夾(type為'param'或'ohlc')內序列檔之keys, 序列檔皆平放於資料夾下僅列舉第1層(wsemi 1.9.80起第2參數為opt, 未給levelLimit則窮舉全部層級); 依字碼單元排序(sort之預設), 不隨檔案系統之列舉次序而異
    let getKeysJson = (type) => {
        let vfps = fsTreeFolder(getFdList(type), { levelLimit: 1 })
        let keys = []
        each(vfps, (v) => {
            let key = getKeyOfName(v.name)
            if (key !== null && isFile(type, key)) {
                keys.push(key)
            }
        })
        return keys.sort()
    }

    let getKeysParam = () => {
        return getKeysJson('param')
    }

    //讀檔快取, 以Map儲存(key為'toString'等亦不會取到原型鏈上之值), 兩資料夾各自一份(同名序列各自之資料不互相覆蓋)
    let kpSeries = new Map([['ohlc', new Map()], ['param', new Map()]])

    //readSeries, 讀取指定資料夾(type為'param'或'ohlc')內序列檔並快取, key須已通過toKey且檔案已確認存在; 讀不到、內容不是合法JSON或無有效資料時throw, 三者訊息不同
    let readSeries = (type, key) => {

        //check
        let kpc = kpSeries.get(type)
        if (kpc.has(key)) {
            return kpc.get(key)
        }

        //r
        let r = fsReadJson(getFp(type, key))
        if (r.state === 'unreadable') {
            throw genErrAccess(r.error, key)
        }
        if (r.state === 'corrupt') {
            let err = new Error('invalid time series file: must be a valid JSON text')
            err.key = key
            throw err
        }

        //arr, 讀檔時已不存在者(state為'missing')無success, 同無有效資料
        let arr = r.success

        //check, 須為非空陣列, 且各元素須含time(非空字串; 不檢查其格式)
        if (!isearr(arr) || !every(arr, (m) => isestr(get(m, 'time')))) {
            let err = new Error('time series file has no data')
            err.key = key
            throw err
        }

        //save
        kpc.set(key, arr)

        return arr
    }

    //lookSeries, 依key取得序列{type,key,arr}並快取, key須已通過toKey: 先找fdParam再找fdOhlc, 同名時以fdParam者為準, 之後不再查檔; 查無者回傳null
    let kp = new Map()
    let lookSeries = (k) => {

        //check
        if (kp.has(k)) {
            return kp.get(k)
        }

        //type
        let type = ''
        if (hasSeries('param', k)) {
            type = 'param'
        }
        else if (hasSeries('ohlc', k)) {
            type = 'ohlc'
        }
        else {
            return null
        }

        //v
        let v = { type, key: k, arr: readSeries(type, k) }

        //save
        kp.set(k, v)

        return v
    }

    //findSeries, 同lookSeries, 查無者throw
    let findSeries = (k) => {
        let v = lookSeries(k)
        if (v === null) {
            let err = new Error('invalid key: must be an existing time series')
            err.key = k
            err.code = 'E_KEY_MISSING'
            throw err
        }
        return v
    }

    let getTimeSeries = async(key) => {
        return findSeries(chkKey(key)).arr
    }

    let getTimeSeriesByTimeRange = async(key, timeStart, timeEnd) => {

        //check
        let k = chkKey(key)
        chkTimeRange(timeStart, timeEnd)

        let arr = await getTimeSeries(k)

        arr = filter(arr, (m) => {
            return m['time'] >= timeStart && m['time'] <= timeEnd
        })

        return arr
    }

    //getFull, 讀取兩資料夾全部序列並快取; 全程同步, 使同時呼叫者取得同一結果而不重複列舉
    let vsFull = null //尚未讀取為null, 已讀取而兩資料夾皆無序列者為空陣列(亦為快取之結果)
    let getFull = () => {

        if (vsFull !== null) {
            return vsFull
        }

        let vs = []

        //各依自己之資料夾讀取, 兩資料夾有同名序列時各為自己資料夾之資料
        each(['ohlc', 'param'], (type) => {
            each(getKeysJson(type), (key) => {
                vs.push({
                    type,
                    key,
                    arr: readSeries(type, key),
                })
            })
        })

        vsFull = vs

        return vs
    }

    let getTimeSeriesFull = async() => {
        return getFull()
    }

    //filterRange, 依時間範圍(含頭含尾)過濾各序列vs[{type,key,arr}], 範圍超出vs之起訖者throw
    let filterRange = (vs, timeStart, timeEnd) => {

        //ts, te, 資料之起始(各ohlc序列首筆之最晚者)與結束(全部序列末筆之最早者), 皆由資料取得而不設固定界限; 無可判斷之序列者為null, 不限該端; keyStart, keyEnd, 決定該端之序列(相同者取先列者)
        let ts = null
        let te = null
        let keyStart
        let keyEnd
        each(vs, (v) => {
            let _ts = first(v.arr).time //readSeries已確認為非空陣列且各元素含time
            let _te = last(v.arr).time
            if (v.type === 'ohlc' && (ts === null || ts < _ts)) { //僅ohlc數據才能判斷起始時間, param數據時間可能會有延後(例如ma,ema等)
                ts = _ts
                keyStart = v.key
            }
            if (te === null || te > _te) {
                te = _te
                keyEnd = v.key
            }
        })

        if (ts !== null && timeStart < ts) {
            let err = new Error('invalid timeStart: must be >= timeStartData')
            err.key = keyStart
            err.timeStart = timeStart
            err.timeStartData = ts
            throw err
        }
        if (te !== null && timeEnd > te) {
            let err = new Error('invalid timeEnd: must be <= timeEndData')
            err.key = keyEnd
            err.timeEnd = timeEnd
            err.timeEndData = te
            throw err
        }

        let vst = []
        each(vs, (v) => {
        // console.log('v.key', v.key)
            let _arr = filter(v.arr, (m) => {
                return m['time'] >= timeStart && m['time'] <= timeEnd
            })
            vst.push({
                key: v.key,
                arr: _arr,
            })
        })

        return vst
    }

    //readKeys, 讀取opt.keys與opt.skipMissing, 回傳由key取得序列之陣列之函數, 未給opt.keys者回傳null(全部序列); 給了而無效者即throw(訊息不含輸入值), 不改用全部序列
    //  skipMissing為true者, 字串而不可作為檔名者不可能有序列檔, 視同查無而略過; 重複之key只列一次
    let readKeys = (opt) => {
        let rd = getOptReader('w-data-tdprovide', opt)
        let skipMissing = rd.strict('skipMissing', false, isbol, 'a boolean')
        let item = { check: (v) => toKey(v) !== null, desc: 'a single file name' }
        if (skipMissing) {
            item = { check: (v) => typeof v === 'string', desc: 'a string' }
        }
        let keys = rd.strictArr('keys', null, item, 'an array of keys')
        if (keys === null) {
            return null
        }
        keys = [...new Set(keys)]
        if (!skipMissing) {
            return () => keys.map(findSeries)
        }
        return () => keys.filter((k) => toKey(k) !== null).map(lookSeries).filter((v) => v !== null)
    }

    //kpVst, 各時間範圍之結果快取, 每個不同之範圍各留一份, 不自動淘汰(同一範圍須回傳同一參照), 以clear清除; 給了opt.keys者不存入
    let kpVst = new Map()
    let getTimeSeriesFullByTimeRange = async(timeStart, timeEnd, opt) => {

        chkTimeRange(timeStart, timeEnd)
        let getByKeys = readKeys(opt)

        //只取所列之序列
        if (getByKeys !== null) {
            return filterRange(getByKeys(), timeStart, timeEnd)
        }

        //t, 兩時間皆已通過istime而為固定長度, 不同範圍不會組成同一鍵
        let t = `${timeStart}:${timeEnd}`

        if (!kpVst.has(t)) {
            kpVst.set(t, filterRange(getFull(), timeStart, timeEnd))
        }

        return kpVst.get(t)
    }

    //setErrKey, 於查詢函數查無資料之錯誤放入key(呼叫端給予之原值)與code, kps為該查詢函數所含之各序列; key不可作為檔名或不含該key者之code同以key查詢序列者, 有該key而無資料者不給code
    let setErrKey = (err, kps, key) => {
        let k = toKey(key)
        err.key = key
        if (k === null) {
            err.code = 'E_KEY_INVALID'
        }
        else if (!kps.has(k)) {
            err.code = 'E_KEY_MISSING'
        }
    }

    let buildGetTimeSeriesByTimeRange = async(timeStart, timeEnd, opt) => {

        let vs = await getTimeSeriesFullByTimeRange(timeStart, timeEnd, opt)

        //兩資料夾有同名序列時, 後列者(param)覆蓋先列者(ohlc), 同getTimeSeries先找fdParam之規則
        let kps = new Map()
        each(vs, (v) => {
            kps.set(v.key, v.arr)
        })

        let fun = async(key) => {
            let arr = kps.get(toKey(key))
            if (!isearr(arr)) {
                let err = new Error('can not get series by key between timeStart and timeEnd')
                setErrKey(err, kps, key)
                throw err
            }
            return arr
        }

        return fun
    }

    let buildGetTimeValueByTimeRange = async(timeStart, timeEnd, opt) => {

        let vs = await getTimeSeriesFullByTimeRange(timeStart, timeEnd, opt)

        //kpt, 以key與time分層之查表(不拼接為單一字串, 否則不同之key與time可組成同一鍵); 兩資料夾有同名序列時併為一份, 同一時間以後列者(param)為準
        let kpt = new Map()
        each(vs, (v) => {
            if (!kpt.has(v.key)) {
                kpt.set(v.key, new Map())
            }
            let kpTime = kpt.get(v.key)
            each(v.arr, (d) => {
                kpTime.set(d.time, d)
            })
        })

        let fun = async(key, time) => {
            let kpTime = kpt.get(toKey(key))
            if (!kpTime || !kpTime.has(time)) {
                let err = new Error('can not get value by key and time between timeStart and timeEnd')
                setErrKey(err, kpt, key)
                err.time = time
                throw err
            }
            return kpTime.get(time)
        }

        return fun
    }

    //clear, 清除全部快取(已讀序列、全部序列、各時間範圍之結果與列舉所得之名稱), 之後之查詢重新列舉與讀檔; 先前已回傳之陣列與已建立之查詢函數不受影響
    let clear = () => {
        each([...kpSeries.values(), kp, kpVst, kpNames], (m) => {
            m.clear()
        })
        vsFull = null
    }

    let r = {

        getKeysParam,

        getTimeSeries,
        getTimeSeriesByTimeRange,

        getTimeSeriesFull,
        getTimeSeriesFullByTimeRange,

        buildGetTimeSeriesByTimeRange,
        buildGetTimeValueByTimeRange,

        clear,

    }

    return r
}

export default WDataTdprovide
