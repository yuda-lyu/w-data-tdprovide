import path from 'path'
import each from 'lodash-es/each.js'
import filter from 'lodash-es/filter.js'
import first from 'lodash-es/first.js'
import get from 'lodash-es/get.js'
import last from 'lodash-es/last.js'
import size from 'lodash-es/size.js'
import chkPath from 'wsemi/src/chkPath.mjs'
import fsIsFile from 'wsemi/src/fsIsFile.mjs'
import fsReadJson from 'wsemi/src/fsReadJson.mjs'
import fsTreeFolder from 'wsemi/src/fsTreeFolder.mjs'
import getFileNameExt from 'wsemi/src/getFileNameExt.mjs'
import getFileTrueName from 'wsemi/src/getFileTrueName.mjs'
import isFileName from 'wsemi/src/isFileName.mjs'
import isearr from 'wsemi/src/isearr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import istime from 'wsemi/src/istime.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'


/**
 * ohlc與交易數據提供器
 *
 * 讀取兩資料夾內以`${key}.json`儲存之時間序列，各檔案為[{time,...}]陣列，time為秒時間字串(格式'YYYY-MM-DDTHH:mm:ss')且由小至大排序
 *
 * 序列檔之認定：位於資料夾第1層、為一般檔案(連結指向一般檔案者亦算)、副檔名為json；子資料夾與其內之檔、其他副檔名之檔、資料夾與懸空連結皆不是序列，不被列舉亦不被讀取
 *
 * key須為單一檔名(以wsemi之isFileName判定：非空字串，不為'.'與'..'，不含'/'、'\\'與NUL字元，Windows下另不含冒號等檔名不允許之字元)，否則reject，訊息為固定詞彙'invalid key: must be a single file name'，不會讀到資料夾之外之檔；只收字串，數字亦拒收
 *
 * 所有錯誤訊息皆為固定詞彙，不含key、時間、路徑與資料，亦不輸出console；需要知道原因者讀錯誤物件之屬性：查無key與序列檔無資料之err.key(key字串)，查無資料之單點或序列查詢函數之err.key與err.time，時間範圍超出資料時，訊息為'invalid timeStart: must be >= timeStartData'或'invalid timeEnd: must be <= timeEndData'(其中timeStartData與timeEndData為名稱而非值)，err.timeStart或err.timeEnd為呼叫端給予之時間，err.timeStartData或err.timeEndData為資料之起始或結束時間
 *
 * 讀取後以Map快取，同一序列重複讀取只讀檔一次，且同名序列於兩資料夾各自快取；回傳之陣列為快取內同一個陣列參照，呼叫端不得改動(增刪或修改其元素)，須改動請先複製
 *
 * @class
 * @param {String} fdOhlc 輸入儲存K線(ohlc)序列資料夾字串，須為非空且非純空白字串，否則同步拋出Error(訊息為'invalid fdOhlc: must be a non-empty string'或'invalid fdOhlc: must be a non-blank string'等，不含輸入值)；資料夾不存在時建構不拋錯，列舉(getKeysParam、getTimeSeriesFull)時才拋出Error('invalid fd: must be an existing folder')
 * @param {String} fdParam 輸入儲存指標參數序列資料夾字串，規則同fdOhlc(訊息之名稱為fdParam)
 * @returns {Object} 回傳數據提供器物件，提供getKeysParam列舉fdParam內keys函數(僅列第1層之json序列檔)，getTimeSeries(key)讀取序列函數(先找fdParam再找fdOhlc，同名時回傳fdParam者，讀取後快取，key不合或查無key時reject)，getTimeSeriesByTimeRange(key,timeStart,timeEnd)依time過濾(含頭含尾)函數(timeStart與timeEnd須為秒時間字串，否則reject)，getTimeSeriesFull讀取兩資料夾全部序列函數(回傳[{type,key,arr}]，type為'ohlc'或'param'，各依自己之資料夾讀取，兩資料夾有同名序列時各列一項、內容各為自己資料夾之資料)，getTimeSeriesFullByTimeRange(timeStart,timeEnd)依時間範圍過濾全部序列函數(timeStart不可早於資料起始時間，由各ohlc序列首筆判斷；timeEnd不可晚於資料結束時間，由全部序列末筆判斷；否則reject)，buildGetTimeSeriesByTimeRange(timeStart,timeEnd)建立序列查詢函數fun(key)(同名序列回傳後列者，即param)，buildGetTimeValueByTimeRange(timeStart,timeEnd)建立單點查詢函數fun(key,time)，後兩者查無資料時reject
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

    //fds, 兩資料夾(type為'ohlc'或'param'); 以Map查表而不以三元運算子預設為ohlc, type不是此二者時取不到資料夾即throw, 不靜默讀到另一個資料夾
    let fds = new Map([['ohlc', fdOhlc], ['param', fdParam]])

    //getFp, 序列檔路徑(type為'param'或'ohlc'), 讀檔路徑一律為`${fd}/${key}.json`, key須已通過toKey
    let getFp = (type, key) => {
        return path.resolve(fds.get(type), `${key}.json`)
    }

    //isSeriesFile, 是否為序列檔, 須為一般檔案(連結指向一般檔案者亦算, 資料夾與懸空連結不算)
    let isSeriesFile = (fp) => {
        return fsIsFile(fp, { followLink: true })
    }

    //toKey, key須為字串(isFileName亦收數字, 故另判)且為單一檔名(wsemi isFileName, 擋下'..'、'a/b'、'a\\b'、磁碟機代號等跳出資料夾之寫法), 否則回傳null
    let toKey = (key) => {
        if (typeof key !== 'string' || !isFileName(key)) {
            return null
        }
        return key
    }

    //chkKey, 回傳通過檢測之key字串, 否則throw
    let chkKey = (key) => {
        let k = toKey(key)
        if (k === null) {
            throw new Error('invalid key: must be a single file name')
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

    //getKeysJson, 列舉指定資料夾(type為'param'或'ohlc')內序列檔之keys, 序列檔皆平放於資料夾下僅列舉第1層(wsemi 1.9.80起第2參數為opt, 未給levelLimit則窮舉全部層級), 副檔名須為json, 且須為一般檔案(子資料夾、資料夾、懸空連結與非序列之檔不列入)
    let getKeysJson = (type) => {
        let vfps = fsTreeFolder(fds.get(type), { levelLimit: 1 })
        let keys = []
        each(vfps, (v) => {
            let key = getFileTrueName(v.name)
            //副檔名須為json; key須可通過toKey(例如檔名為'.json'時key為空字串, 無法以getTimeSeries讀取); 以讀檔路徑確認為一般檔案
            if (getFileNameExt(v.name) === 'json' && toKey(key) !== null && isSeriesFile(getFp(type, key))) {
                keys.push(key)
            }
        })
        return keys
    }

    let getKeysParam = () => {
        return getKeysJson('param')
    }

    //讀檔快取, 以Map儲存(key為'toString'等亦不會取到原型鏈上之值), 兩資料夾各自一份(同名序列各自之資料不互相覆蓋)
    let kpSeries = new Map([['ohlc', new Map()], ['param', new Map()]])

    //readSeries, 讀取指定資料夾(type為'param'或'ohlc')內序列檔並快取, key須已通過toKey且檔案已確認存在, 檔案無有效資料時throw
    let readSeries = (type, key) => {

        //check
        let kpc = kpSeries.get(type)
        if (kpc.has(key)) {
            return kpc.get(key)
        }

        //arr
        let arr = get(fsReadJson(getFp(type, key)), 'success')

        //check
        if (!isearr(arr)) {
            let err = new Error('time series file has no data')
            err.key = key
            throw err
        }

        //save
        kpc.set(key, arr)

        return arr
    }

    //getTimeSeries解析結果快取, 先找fdParam再找fdOhlc, 同名時以fdParam者為準, 之後不再查檔
    let kp = new Map()
    let getTimeSeries = async(key) => {

        //check
        let k = chkKey(key)
        if (kp.has(k)) {
            return kp.get(k)
        }

        //type
        let type = ''
        if (isSeriesFile(getFp('param', k))) {
            type = 'param'
        }
        else if (isSeriesFile(getFp('ohlc', k))) {
            type = 'ohlc'
        }
        else {
            let err = new Error('invalid key: must be an existing time series')
            err.key = k
            throw err
        }

        //arr
        let arr = readSeries(type, k)

        //save
        kp.set(k, arr)

        return arr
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

    let vsFull = []
    let getTimeSeriesFull = async() => {

        if (size(vsFull) > 0) {
            return vsFull
        }

        let vs = []

        //各依自己之資料夾讀取, 兩資料夾有同名序列時各為自己資料夾之資料
        let keysOhlc = getKeysJson('ohlc')
        await pmSeries(keysOhlc, async (key) => {
            let arr = readSeries('ohlc', key)
            vs.push({
                type: 'ohlc',
                key,
                arr,
            })
        })

        let keysParam = getKeysJson('param')
        await pmSeries(keysParam, async (key) => {
            let arr = readSeries('param', key)
            vs.push({
                type: 'param',
                key,
                arr,
            })
        })

        vsFull = vs

        return vs
    }

    let kpVst = new Map()
    let getTimeSeriesFullByTimeRange = async(timeStart, timeEnd) => {

        chkTimeRange(timeStart, timeEnd)

        let t = `${timeStart}:${timeEnd}`

        if (kpVst.has(t)) {
            return kpVst.get(t)
        }

        let vs = await getTimeSeriesFull()

        let ts = '1000-01-01T00:00:00'
        let te = '9999-01-01T00:00:00'
        each(vs, (v) => {
        // console.log('v.key', v.key)
            let ds = first(v.arr)
            let de = last(v.arr)
            let _ts = get(ds, 'time', '')
            // console.log('_ts', _ts)
            let _te = get(de, 'time', '')
            // console.log('_te', _te)
            if (v.type === 'ohlc' && ts < _ts) { //僅ohlc數據才能判斷起始時間, param數據時間可能會有延後(例如ma,ema等)
                ts = _ts
            }
            if (te > _te) {
                te = _te
            }
        })
        // console.log('ts', ts)
        // console.log('te', te)

        if (timeStart < ts) {
            let err = new Error('invalid timeStart: must be >= timeStartData')
            err.timeStart = timeStart
            err.timeStartData = ts
            throw err
        }
        if (timeEnd > te) {
            let err = new Error('invalid timeEnd: must be <= timeEndData')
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

        kpVst.set(t, vst)

        return vst
    }

    let buildGetTimeSeriesByTimeRange = async(timeStart, timeEnd) => {

        let vs = await getTimeSeriesFullByTimeRange(timeStart, timeEnd)

        //兩資料夾有同名序列時, 後列者(param)覆蓋先列者(ohlc), 同getTimeSeries先找fdParam之規則
        let kps = new Map()
        each(vs, (v) => {
            kps.set(v.key, v.arr)
        })

        let fun = async(key) => {
            let arr = kps.get(toKey(key))
            if (!isearr(arr)) {
                let err = new Error('can not get series by key between timeStart and timeEnd')
                err.key = key
                throw err
            }
            return arr
        }

        return fun
    }

    let buildGetTimeValueByTimeRange = async(timeStart, timeEnd) => {

        let vs = await getTimeSeriesFullByTimeRange(timeStart, timeEnd)

        let kpt = new Map()
        each(vs, (v) => {
            each(v.arr, (d) => {
                let keyTime = `${v.key}_${d.time}`
                // console.log('keyTime', keyTime, d)
                kpt.set(keyTime, d)
            })
        })
        // console.log('kpt', kpt)

        let fun = async(key, time) => {
            let k = toKey(key)
            let d = k === null ? null : kpt.get(`${k}_${time}`)
            if (!iseobj(d)) {
                let err = new Error('can not get value by key and time between timeStart and timeEnd')
                err.key = key
                err.time = time
                throw err
            }
            return d
        }

        return fun
    }

    let r = {

        getKeysParam,

        getTimeSeries,
        getTimeSeriesByTimeRange,

        getTimeSeriesFull,
        getTimeSeriesFullByTimeRange,

        buildGetTimeSeriesByTimeRange,
        buildGetTimeValueByTimeRange,

    }

    return r
}

export default WDataTdprovide
