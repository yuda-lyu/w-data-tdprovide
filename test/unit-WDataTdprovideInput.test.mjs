import assert from 'assert'
import fs from 'fs'
import path from 'path'
import WDataTdprovide from '../src/WDataTdprovide.mjs'


//規格來源: 輸入參數之檢測機制(跨套件規格)之 K2(一般參數必給)、V19(訊息格式)、V20(不回顯輸入值), 與本套件規則帳本 R-02~R-08
//  P1(R-02) key 須為單一檔名(wsemi isFileName), 不符 reject `invalid key: must be a single file name`, 不得讀到兩資料夾之外之檔
//  P2(R-03) getTimeSeriesFull 與其衍生函數依各自資料夾讀取, 兩資料夾有同名序列時各為自己資料夾之資料; getTimeSeries(key) 同名回傳 fdParam 者
//  P3(R-04) 快取與查表一律用 Map, key 為 toString 等原型鏈上名稱時不得取到原型鏈上之值
//  P4(R-05) 序列檔之認定: 第1層, 一般檔(連結指向一般檔者亦算), 副檔名 json; 子資料夾、資料夾、懸空連結、非 json 檔不是序列
//  P5(R-06) getTimeSeriesByTimeRange 之 timeStart、timeEnd 須為秒時間字串(同 getTimeSeriesFullByTimeRange), 否則 reject
//  P6(R-07) 建構時 fdOhlc、fdParam 須為非空且非純空白字串, 否則同步 throw; 資料夾不存在之處置維持現況
//  P7(R-08) 錯誤訊息為固定詞彙, 不含 key、時間、路徑與資料, 套件內不輸出 console; 需要知道原因者讀錯誤物件之屬性(err.key 等)
//  標註「現行正確行為」者, 改前之 src 即綠(用以釘住不得改變之行為)

//fixtures: 於 ./test/_tmp/WDataTdprovideInput 內各案建立專屬資料夾(root/ohlc、root/param), 結束後清除
let fdRoot = path.resolve('./test/_tmp/WDataTdprovideInput')

let T0 = '2020-01-01T00:00:00'
let T4 = '2020-01-01T04:00:00'
let T8 = '2020-01-01T08:00:00'

//各值逐筆相異(看值即知來自哪一檔哪一筆)
let arrBtc = [
    { time: T0, Open: 101.1, Close: 101.2 },
    { time: T4, Open: 102.1, Close: 102.2 },
    { time: T8, Open: 103.1, Close: 103.2 },
]
let arrMa = [
    { time: T4, param: 201.1 },
    { time: T8, param: 202.2 },
]
let arrDupOhlc = [
    { time: T0, Open: 311.1 },
    { time: T4, Open: 312.2 },
    { time: T8, Open: 313.3 },
]
let arrDupParam = [
    { time: T4, param: 421.1 },
    { time: T8, param: 422.2 },
]
let arrOutside = [
    { time: T0, secret: 999.1 },
    { time: T8, secret: 999.2 },
]

let nSeq = 0

//mkFx, 建立專屬夾具: root/ohlc、root/param, 並於 root 下放資料夾之外之序列檔 outside.json
let mkFx = (name) => {
    nSeq++
    let root = path.resolve(fdRoot, `${String(nSeq).padStart(3, '0')}-${name}`)
    let fdOhlc = path.resolve(root, 'ohlc')
    let fdParam = path.resolve(root, 'param')
    fs.mkdirSync(fdOhlc, { recursive: true })
    fs.mkdirSync(fdParam, { recursive: true })
    fs.writeFileSync(path.resolve(root, 'outside.json'), JSON.stringify(arrOutside), 'utf8')
    let write = (fd, fn, v) => {
        fs.writeFileSync(path.resolve(fd, fn), typeof v === 'string' ? v : JSON.stringify(v), 'utf8')
    }
    return { root, fdOhlc, fdParam, write }
}

//mkFxBase, 夾具含 btc(ohlc)與 ma(param)
let mkFxBase = (name) => {
    let fx = mkFx(name)
    fx.write(fx.fdOhlc, 'btc.json', arrBtc)
    fx.write(fx.fdParam, 'ma.json', arrMa)
    return fx
}

//mkFxDup, 夾具另含兩資料夾同名序列 dup(內容各異)
let mkFxDup = (name) => {
    let fx = mkFxBase(name)
    fx.write(fx.fdOhlc, 'dup.json', arrDupOhlc)
    fx.write(fx.fdParam, 'dup.json', arrDupParam)
    return fx
}

let getErr = async(fn) => {
    let err = null
    try {
        await fn()
    }
    catch (e) {
        err = e
    }
    assert.ok(err !== null, 'must reject or throw')
    return err
}

let getErrSync = (fn) => {
    let err = null
    try {
        fn()
    }
    catch (e) {
        err = e
    }
    assert.ok(err !== null, 'must throw')
    return err
}

//captureConsole, 執行 fn 期間擷取全部 console 輸出, 回傳擷取到之呼叫
let captureConsole = async(fn) => {
    let names = ['log', 'info', 'warn', 'error', 'debug', 'trace']
    let origs = {}
    let logs = []
    names.forEach((n) => {
        origs[n] = console[n]
        console[n] = (...args) => {
            logs.push({ n, args })
        }
    })
    try {
        await fn()
    }
    finally {
        names.forEach((n) => {
            console[n] = origs[n]
        })
    }
    return logs
}

//withFakeLink, 執行 fn 期間, 令 fp 之 lstatSync 回報為符號連結(isFile 為 false, 實檔仍為一般檔), statSync 則由 statFake 決定(未給為原行為, 即連結所指為一般檔); 本機(Windows)無權限建立檔案符號連結, 故以替身驗連結之認定
let withFakeLink = async(fp, fn, statFake = null) => {
    let origLstat = fs.lstatSync
    let origStat = fs.statSync
    let target = path.resolve(fp)
    let isTarget = (p) => typeof p === 'string' && path.resolve(p) === target
    fs.lstatSync = function(p, ...args) {
        if (isTarget(p)) {
            return { isFile: () => false, isDirectory: () => false, isSymbolicLink: () => true, size: 1 }
        }
        return origLstat.call(this, p, ...args)
    }
    fs.statSync = function(p, ...args) {
        if (statFake !== null && isTarget(p)) {
            return statFake(origStat, p, ...args)
        }
        return origStat.call(this, p, ...args)
    }
    try {
        return await fn()
    }
    finally {
        fs.lstatSync = origLstat
        fs.statSync = origStat
    }
}

let MSG_KEY_FORMAT = 'invalid key: must be a single file name'
let MSG_KEY_MISSING = 'invalid key: must be an existing time series'


describe('WDataTdprovide (input checks)', function() {

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
        try {
            fs.rmdirSync(path.resolve('./test/_tmp')) //僅於已無其他測試之中介資料夾時刪除
        }
        catch (err) {}
    })


    describe('P1: key 須為單一檔名, 不得讀到資料夾之外', function() {

        //可跳出 fdOhlc、fdParam 之寫法(root/outside.json 為兩資料夾之外之序列檔)
        let keysEscape = [
            '../outside',
            '..\\outside',
            '../param/ma',
            '..',
            '.',
            '',
            'a/b',
            'a\\b',
            '/outside',
            '\\outside',
            'x\u0000y',
            'C:outside', //磁碟機代號與冒號: 固定套 Windows 規則, 各平台皆拒收
            'C:',
            'a:b',
        ]

        keysEscape.forEach((k) => {
            let label = JSON.stringify(k)

            it(`getTimeSeries(${label}) reject 固定訊息`, async function() {
                let fx = mkFxBase('p1-ts')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeries(k))
                assert.strictEqual(err.message, MSG_KEY_FORMAT)
                assert.strictEqual(err.key, undefined)
            })

            it(`getTimeSeriesByTimeRange(${label}) reject 固定訊息`, async function() {
                let fx = mkFxBase('p1-tsr')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeriesByTimeRange(k, T0, T8))
                assert.strictEqual(err.message, MSG_KEY_FORMAT)
            })

        })

        it('絕對路徑(帶磁碟機代號與 /, 指向資料夾之外之檔)亦 reject', async function() {
            let fx = mkFxBase('p1-abs')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let k = path.resolve(fx.root, 'outside').replaceAll('\\', '/')
            let err = await getErr(() => wdt.getTimeSeries(k))
            assert.strictEqual(err.message, MSG_KEY_FORMAT)
        })

        it('非字串之 key(含數字與 BigInt)皆 reject 固定訊息', async function() {
            let fx = mkFxBase('p1-nonstr')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let vs = [null, undefined, {}, [], ['btc'], new String('btc'), Symbol('btc'), true, NaN, Infinity, 123, 123n] // eslint-disable-line no-new-wrappers
            for (let k of vs) {
                let err = await getErr(() => wdt.getTimeSeries(k))
                assert.strictEqual(err.message, MSG_KEY_FORMAT, `key type ${typeof k}`)
            }
        })

        it('key 與時間皆無效時先報 key(依參數次序檢測)', async function() {
            let fx = mkFxBase('p1-order')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = await getErr(() => wdt.getTimeSeriesByTimeRange('../outside', undefined, undefined))
            assert.strictEqual(err.message, MSG_KEY_FORMAT)
        })

        it('現行正確行為: 合法 key(含點、底線、空白、數字)照常讀取', async function() {
            let fx = mkFxBase('p1-ok')
            fx.write(fx.fdOhlc, 'a.b.json', arrDupOhlc)
            fx.write(fx.fdOhlc, 'x_y z.json', arrDupParam)
            fx.write(fx.fdOhlc, '123.json', arrOutside)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepStrictEqual(await wdt.getTimeSeries('btc'), arrBtc)
            assert.deepStrictEqual(await wdt.getTimeSeries('a.b'), arrDupOhlc)
            assert.deepStrictEqual(await wdt.getTimeSeries('x_y z'), arrDupParam)
            assert.deepStrictEqual(await wdt.getTimeSeries('123'), arrOutside)
        })

        it('數字 key 於 123.json 存在時亦 reject, 建立之查詢函數同, 不轉為字串使用', async function() {
            let fx = mkFxBase('p1-num')
            fx.write(fx.fdOhlc, '123.json', arrOutside)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            for (let k of [123, 123n]) {
                assert.strictEqual((await getErr(() => wdt.getTimeSeries(k))).message, MSG_KEY_FORMAT)
                assert.strictEqual((await getErr(() => wdt.getTimeSeriesByTimeRange(k, T0, T8))).message, MSG_KEY_FORMAT)
            }
            assert.deepStrictEqual(await wdt.getTimeSeries('123'), arrOutside)
        })

    })


    describe('P2: 兩資料夾同名序列各依自己資料夾讀取', function() {

        it('getTimeSeriesFull: ohlc 項為 fdOhlc 之資料, param 項為 fdParam 之資料', async function() {
            let fx = mkFxDup('p2-full')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let vs = await wdt.getTimeSeriesFull()
            assert.deepStrictEqual(vs, [
                { type: 'ohlc', key: 'btc', arr: arrBtc },
                { type: 'ohlc', key: 'dup', arr: arrDupOhlc },
                { type: 'param', key: 'dup', arr: arrDupParam },
                { type: 'param', key: 'ma', arr: arrMa },
            ])
        })

        it('先呼叫 getTimeSeries(同名回 param)再呼叫 getTimeSeriesFull, ohlc 項仍為 fdOhlc 之資料', async function() {
            let fx = mkFxDup('p2-order')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let arr = await wdt.getTimeSeries('dup')
            assert.deepStrictEqual(arr, arrDupParam)
            let vs = await wdt.getTimeSeriesFull()
            let o = vs.find((v) => v.type === 'ohlc' && v.key === 'dup')
            let p = vs.find((v) => v.type === 'param' && v.key === 'dup')
            assert.deepStrictEqual(o.arr, arrDupOhlc)
            assert.deepStrictEqual(p.arr, arrDupParam)
        })

        it('現行正確行為: getTimeSeries(同名)回傳 fdParam 者', async function() {
            let fx = mkFxDup('p2-ts')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepStrictEqual(await wdt.getTimeSeries('dup'), arrDupParam)
        })

        it('getTimeSeriesFullByTimeRange: 同名兩項各為自己資料夾過濾後之資料', async function() {
            let fx = mkFxDup('p2-range')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let vst = await wdt.getTimeSeriesFullByTimeRange(T0, T4)
            assert.deepStrictEqual(vst, [
                { key: 'btc', arr: arrBtc.slice(0, 2) },
                { key: 'dup', arr: arrDupOhlc.slice(0, 2) },
                { key: 'dup', arr: arrDupParam.slice(0, 1) },
                { key: 'ma', arr: arrMa.slice(0, 1) },
            ])
        })

        it('現行正確行為: buildGetTimeSeriesByTimeRange 之 fun(同名)回傳 param 者', async function() {
            let fx = mkFxDup('p2-bts')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T4, T8) //起點取 T4: 各 ohlc 序列之起點不晚於它
            assert.deepStrictEqual(await fun('dup'), arrDupParam)
            assert.deepStrictEqual(await fun('btc'), arrBtc.slice(1))
        })

        it('buildGetTimeValueByTimeRange 之 fun(同名, time): param 有該時間回 param 者, 僅 ohlc 有該時間回 ohlc 者', async function() {
            let fx = mkFxDup('p2-btv')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let fun = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            assert.deepStrictEqual(await fun('dup', T4), arrDupParam[0]) //兩者皆有, param 優先
            assert.deepStrictEqual(await fun('dup', T0), arrDupOhlc[0]) //僅 ohlc 有
        })

        it('兩資料夾各自快取: 同名序列各讀檔一次, 讀後改檔不影響已快取者', async function() {
            let fx = mkFxDup('p2-cache')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let aParam = await wdt.getTimeSeries('dup') //讀 fdParam 之 dup 並快取
            fx.write(fx.fdParam, 'dup.json', arrOutside) //改檔
            fx.write(fx.fdOhlc, 'dup.json', arrBtc) //於讀取前改 fdOhlc 之 dup
            let vs = await wdt.getTimeSeriesFull()
            let o = vs.find((v) => v.type === 'ohlc' && v.key === 'dup')
            let p = vs.find((v) => v.type === 'param' && v.key === 'dup')
            assert.deepStrictEqual(o.arr, arrBtc) //fdOhlc 之 dup 此時才首次讀取
            assert.strictEqual(p.arr, aParam) //fdParam 之 dup 為已快取之同一陣列, 不重讀
            assert.deepStrictEqual(p.arr, arrDupParam)
            fx.write(fx.fdOhlc, 'dup.json', arrOutside) //再改檔
            let vs2 = await wdt.getTimeSeriesFull()
            assert.strictEqual(vs2, vs)
            assert.deepStrictEqual(await wdt.getTimeSeries('dup'), arrDupParam)
        })

        it('現行正確行為: 同一序列重複讀取回傳快取內同一個陣列參照(各函數共用)', async function() {
            let fx = mkFxBase('p2-ref')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let a1 = await wdt.getTimeSeries('btc')
            let a2 = await wdt.getTimeSeries('btc')
            assert.strictEqual(a1, a2)
            let vs = await wdt.getTimeSeriesFull()
            assert.strictEqual(vs.find((v) => v.key === 'btc').arr, a1)
            assert.strictEqual(vs.find((v) => v.key === 'ma').arr, await wdt.getTimeSeries('ma'))
        })

        it('現行正確行為: getTimeSeries 已解析之 key 不再查檔(之後新增同名 param 檔不影響)', async function() {
            let fx = mkFxBase('p2-resolved')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let a1 = await wdt.getTimeSeries('btc') //fdParam 無 btc, 解析為 ohlc
            fx.write(fx.fdParam, 'btc.json', arrOutside) //之後 fdParam 才出現同名檔
            let a2 = await wdt.getTimeSeries('btc')
            assert.strictEqual(a2, a1)
            assert.deepStrictEqual(a2, arrBtc)
        })

        it('現行正確行為: getTimeSeriesFullByTimeRange 同一範圍重複查詢回傳快取之同一結果', async function() {
            let fx = mkFxBase('p2-vst')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let v1 = await wdt.getTimeSeriesFullByTimeRange(T4, T8)
            let v2 = await wdt.getTimeSeriesFullByTimeRange(T4, T8)
            assert.strictEqual(v1, v2)
            let v3 = await wdt.getTimeSeriesFullByTimeRange(T0, T8)
            assert.notStrictEqual(v3, v1)
        })

    })


    describe('P3: 快取與查表不取到原型鏈上之值', function() {

        let namesProto = ['toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__', '__defineGetter__', 'isPrototypeOf']

        namesProto.forEach((k) => {

            it(`getTimeSeries(${JSON.stringify(k)}) 查無序列時 reject(不回傳原型鏈上之值)`, async function() {
                let fx = mkFxBase('p3-ts')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeries(k))
                assert.strictEqual(err.message, MSG_KEY_MISSING)
                assert.strictEqual(err.key, k)
            })

            it(`getTimeSeriesByTimeRange(${JSON.stringify(k)}) 查無序列時 reject`, async function() {
                let fx = mkFxBase('p3-tsr')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeriesByTimeRange(k, T0, T8))
                assert.strictEqual(err.message, MSG_KEY_MISSING)
            })

            it(`buildGetTimeSeriesByTimeRange 之 fun(${JSON.stringify(k)}) 與 buildGetTimeValueByTimeRange 之 fun 查無時 reject`, async function() {
                let fx = mkFxBase('p3-build')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let fs1 = await wdt.buildGetTimeSeriesByTimeRange(T4, T8)
                let err1 = await getErr(() => fs1(k))
                assert.strictEqual(err1.message, 'can not get series by key between timeStart and timeEnd')
                let fv = await wdt.buildGetTimeValueByTimeRange(T4, T8)
                let err2 = await getErr(() => fv(k, T4))
                assert.strictEqual(err2.message, 'can not get value by key and time between timeStart and timeEnd')
            })

        })

        it('名為原型鏈名稱之序列檔照常讀取(__proto__.json、constructor.json、toString.json)', async function() {
            let fx = mkFxBase('p3-files')
            fx.write(fx.fdParam, '__proto__.json', arrDupParam)
            fx.write(fx.fdOhlc, 'constructor.json', arrDupOhlc)
            fx.write(fx.fdOhlc, 'toString.json', arrOutside)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepStrictEqual(await wdt.getTimeSeries('__proto__'), arrDupParam)
            assert.deepStrictEqual(await wdt.getTimeSeries('__proto__'), arrDupParam) //第二次走快取
            assert.deepStrictEqual(await wdt.getTimeSeries('constructor'), arrDupOhlc)
            assert.deepStrictEqual(await wdt.getTimeSeries('toString'), arrOutside)
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T0, T8)
            assert.deepStrictEqual(await fun('__proto__'), arrDupParam)
            assert.deepStrictEqual(await fun('constructor'), arrDupOhlc)
            assert.deepStrictEqual(await fun('toString'), arrOutside)
            let funV = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            assert.deepStrictEqual(await funV('__proto__', T4), arrDupParam[0])
            assert.deepStrictEqual(await funV('constructor', T0), arrDupOhlc[0])
        })

        it('現行正確行為: buildGet 系之 fun 對含點之 key 照常查詢, 不存在之 key 與時間 reject', async function() {
            let fx = mkFxBase('p3-dot')
            fx.write(fx.fdOhlc, 'a.b.json', arrDupOhlc)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T0, T8)
            assert.deepStrictEqual(await fun('a.b'), arrDupOhlc)
            await assert.rejects(fun('a'))
            await assert.rejects(fun('btc.length'))
            let funV = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            assert.deepStrictEqual(await funV('a.b', T4), arrDupOhlc[1])
            await assert.rejects(funV('a.b', '2020-01-01T05:00:00'))
            await assert.rejects(funV('a', T4))
        })

        it('buildGetTimeValueByTimeRange 之 fun: key 無效(null)不會對到名為 null 之序列', async function() {
            let fx = mkFxBase('p3-null')
            fx.write(fx.fdOhlc, 'null.json', arrDupOhlc)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let funV = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            assert.deepStrictEqual(await funV('null', T4), arrDupOhlc[1])
            await assert.rejects(funV(null, T4))
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T0, T8)
            await assert.rejects(fun(null))
        })

    })


    describe('P4: 序列檔之認定(第1層、一般檔、副檔名 json)', function() {

        it('getKeysParam 只列 json 序列檔: 不含 note.txt、無副檔名之檔、資料夾與 .json 檔', async function() {
            let fx = mkFxBase('p4-keys')
            fx.write(fx.fdParam, 'a.b.json', arrDupParam)
            fx.write(fx.fdParam, 'note.txt', 'text')
            fx.write(fx.fdParam, 'readme', 'text')
            fx.write(fx.fdParam, 'UP.JSON', arrDupParam) //副檔名大小寫比照現行判定(只認小寫 json)
            fx.write(fx.fdParam, '.json', arrDupParam) //key 為空字串, 無法讀取
            fs.mkdirSync(path.resolve(fx.fdParam, 'subdir'))
            fs.mkdirSync(path.resolve(fx.fdParam, 'dir.json'))
            fs.mkdirSync(path.resolve(fx.fdParam, 'sub2'))
            fx.write(path.resolve(fx.fdParam, 'sub2'), 'inner.json', arrDupParam)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let keys = wdt.getKeysParam()
            assert.deepStrictEqual([...keys].sort(), ['a.b', 'ma'])
        })

        it('現行正確行為: getKeysParam 之回傳為新陣列, 改動不影響下次呼叫', function() {
            let fx = mkFxBase('p4-keys-new')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let k1 = wdt.getKeysParam()
            k1.push('zzz')
            assert.deepStrictEqual(wdt.getKeysParam(), ['ma'])
        })

        it('getTimeSeriesFull: fdOhlc 與 fdParam 下名為 x.json 之資料夾不是序列, 不使其整個 reject', async function() {
            let fx = mkFxBase('p4-dirjson')
            fs.mkdirSync(path.resolve(fx.fdOhlc, 'x.json'))
            fs.mkdirSync(path.resolve(fx.fdParam, 'y.json'))
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let vs = await wdt.getTimeSeriesFull()
            assert.deepStrictEqual(vs, [
                { type: 'ohlc', key: 'btc', arr: arrBtc },
                { type: 'param', key: 'ma', arr: arrMa },
            ])
        })

        it('getTimeSeriesFull: .json 檔(key 為空字串)不列入', async function() {
            let fx = mkFxBase('p4-dotjson')
            fx.write(fx.fdOhlc, '.json', arrDupOhlc)
            fx.write(fx.fdParam, '.json', arrDupParam)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let vs = await wdt.getTimeSeriesFull()
            assert.deepStrictEqual(vs.map((v) => `${v.type}:${v.key}`), ['ohlc:btc', 'param:ma'])
        })

        it('現行正確行為: getTimeSeriesFull 不列入非 json 檔、子資料夾內之檔與大寫副檔名之檔', async function() {
            let fx = mkFxBase('p4-full-ext')
            fx.write(fx.fdOhlc, 'note.txt', 'text')
            fx.write(fx.fdOhlc, 'UP.JSON', arrDupOhlc)
            fx.write(fx.fdParam, 'bak.json.txt', arrDupParam)
            fs.mkdirSync(path.resolve(fx.fdOhlc, 'sub'))
            fx.write(path.resolve(fx.fdOhlc, 'sub'), 'inner.json', arrDupOhlc)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let vs = await wdt.getTimeSeriesFull()
            assert.deepStrictEqual(vs.map((v) => `${v.type}:${v.key}`), ['ohlc:btc', 'param:ma'])
        })

        it('getTimeSeries(x): x.json 為資料夾時 reject(不是序列)', async function() {
            let fx = mkFxBase('p4-dirjson-ts')
            fs.mkdirSync(path.resolve(fx.fdOhlc, 'x.json'))
            fs.mkdirSync(path.resolve(fx.fdParam, 'y.json'))
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let e1 = await getErr(() => wdt.getTimeSeries('x'))
            let e2 = await getErr(() => wdt.getTimeSeries('y'))
            assert.strictEqual(e1.message, MSG_KEY_MISSING)
            assert.strictEqual(e2.message, MSG_KEY_MISSING)
        })

        it('目錄連結(junction)名為 lnk.json 者不是序列: 不列入 getKeysParam 與 getTimeSeriesFull', async function() {
            let fx = mkFxBase('p4-junction')
            let fdTarget = path.resolve(fx.root, 'target')
            fs.mkdirSync(fdTarget)
            fx.write(fdTarget, 'inner.json', arrDupParam)
            try {
                fs.symlinkSync(fdTarget, path.resolve(fx.fdParam, 'lnk.json'), 'junction')
                fs.symlinkSync(fdTarget, path.resolve(fx.fdOhlc, 'lnk2.json'), 'junction')
            }
            catch (err) {
                this.skip()
            }
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepStrictEqual(wdt.getKeysParam(), ['ma'])
            let vs = await wdt.getTimeSeriesFull()
            assert.deepStrictEqual(vs.map((v) => `${v.type}:${v.key}`), ['ohlc:btc', 'param:ma'])
            await assert.rejects(wdt.getTimeSeries('lnk'))
        })

        it('連結指向一般檔者亦算序列(以替身令 lstat 回報為連結): 列入 getKeysParam、getTimeSeriesFull 且可讀取', async function() {
            let fx = mkFxBase('p4-link')
            fx.write(fx.fdParam, 'lk.json', arrDupParam) //實為一般檔, 由替身令其 lstat 回報為符號連結
            fx.write(fx.fdOhlc, 'lk2.json', arrDupOhlc)
            let fpLink = path.resolve(fx.fdParam, 'lk.json')
            let fpLink2 = path.resolve(fx.fdOhlc, 'lk2.json')
            await withFakeLink(fpLink, () => withFakeLink(fpLink2, async() => {
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                assert.deepStrictEqual([...wdt.getKeysParam()].sort(), ['lk', 'ma'])
                assert.deepStrictEqual(await wdt.getTimeSeries('lk'), arrDupParam)
                assert.deepStrictEqual(await wdt.getTimeSeries('lk2'), arrDupOhlc)
                let vs = await wdt.getTimeSeriesFull()
                assert.deepStrictEqual(vs.map((v) => `${v.type}:${v.key}`), ['ohlc:btc', 'ohlc:lk2', 'param:lk', 'param:ma'])
            }))
        })

        it('懸空連結(連結所指不存在, 以替身令 stat 失敗)不是序列: 不列入且不使 getTimeSeriesFull reject', async function() {
            let fx = mkFxBase('p4-dangling')
            fx.write(fx.fdParam, 'dg.json', arrDupParam)
            fx.write(fx.fdOhlc, 'dg2.json', arrDupOhlc)
            let fpLink = path.resolve(fx.fdParam, 'dg.json')
            let fpLink2 = path.resolve(fx.fdOhlc, 'dg2.json')
            let statFail = () => {
                let err = new Error('ENOENT')
                err.code = 'ENOENT'
                throw err
            }
            await withFakeLink(fpLink, () => withFakeLink(fpLink2, async() => {
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                assert.deepStrictEqual(wdt.getKeysParam(), ['ma'])
                let vs = await wdt.getTimeSeriesFull()
                assert.deepStrictEqual(vs.map((v) => `${v.type}:${v.key}`), ['ohlc:btc', 'param:ma'])
                let err = await getErr(() => wdt.getTimeSeries('dg'))
                assert.strictEqual(err.message, MSG_KEY_MISSING)
            }, statFail), statFail)
        })

    })


    describe('P5: getTimeSeriesByTimeRange 之起訖時間須為秒時間字串', function() {

        //末 4 項依序為帶時差(±hh:mm 與 Z)、毫秒、不存在之日期
        let bad = [undefined, null, '', '2020-01-01', '2020-01-01 04:00:00', 5, {}, [], true, '2020-01-01T04:00:00+08:00', '2020-01-01T04:00:00Z', '2020-01-01T04:00:00.000', '2020-02-30T00:00:00']

        bad.forEach((v, i) => {

            it(`timeStart 為無效值(#${i} ${typeof v === 'string' ? JSON.stringify(v) : typeof v})時 reject invalid timeStart`, async function() {
                let fx = mkFxBase('p5-start')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeriesByTimeRange('btc', v, T8))
                assert.strictEqual(err.message, 'invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
            })

            it(`timeEnd 為無效值(#${i} ${typeof v === 'string' ? JSON.stringify(v) : typeof v})時 reject invalid timeEnd`, async function() {
                let fx = mkFxBase('p5-end')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeriesByTimeRange('btc', T0, v))
                assert.strictEqual(err.message, 'invalid timeEnd: must be a time string YYYY-MM-DDTHH:mm:ss')
            })

        })

        it('兩者皆未給時先報 timeStart(依參數次序檢測)', async function() {
            let fx = mkFxBase('p5-both')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = await getErr(() => wdt.getTimeSeriesByTimeRange('btc'))
            assert.strictEqual(err.message, 'invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
        })

        it('檢測次序為 key 之格式、起訖時間、再查檔: key 合法但不存在時, 時間無效報時間, 時間有效才報查無 key', async function() {
            let fx = mkFxBase('p5-key-missing')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = await getErr(() => wdt.getTimeSeriesByTimeRange('nope', T0, T8))
            assert.strictEqual(err.message, MSG_KEY_MISSING)
            let err2 = await getErr(() => wdt.getTimeSeriesByTimeRange('nope', undefined, T8))
            assert.strictEqual(err2.message, 'invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
        })

        it('現行正確行為: 有效之起訖時間依 time 過濾(含頭含尾), 範圍外為空陣列', async function() {
            let fx = mkFxBase('p5-ok')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepStrictEqual(await wdt.getTimeSeriesByTimeRange('btc', T4, T8), arrBtc.slice(1))
            assert.deepStrictEqual(await wdt.getTimeSeriesByTimeRange('btc', '2021-01-01T00:00:00', '2021-01-02T00:00:00'), [])
        })

        it('現行正確行為: getTimeSeriesFullByTimeRange 與 build 系之起訖時間檢查不變', async function() {
            let fx = mkFxBase('p5-full')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.strictEqual((await getErr(() => wdt.getTimeSeriesFullByTimeRange(undefined, T8))).message, 'invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
            assert.strictEqual((await getErr(() => wdt.getTimeSeriesFullByTimeRange(T0, undefined))).message, 'invalid timeEnd: must be a time string YYYY-MM-DDTHH:mm:ss')
            assert.strictEqual((await getErr(() => wdt.buildGetTimeSeriesByTimeRange(undefined, T8))).message, 'invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
            assert.strictEqual((await getErr(() => wdt.buildGetTimeValueByTimeRange(T0, ''))).message, 'invalid timeEnd: must be a time string YYYY-MM-DDTHH:mm:ss')
        })

    })


    describe('P6: 建構時 fdOhlc、fdParam 之檢查', function() {

        let cases = [
            ['', 'invalid NAME: must be a non-empty string'],
            [undefined, 'invalid NAME: must be a non-empty string'],
            [null, 'invalid NAME: must be a non-empty string'],
            [5, 'invalid NAME: must be a non-empty string'],
            [{}, 'invalid NAME: must be a non-empty string'],
            ['   ', 'invalid NAME: must be a non-blank string'],
            ['\u3000', 'invalid NAME: must be a non-blank string'],
            ['a\u0000b', 'invalid NAME: must not contain a NUL character'],
        ]

        cases.forEach(([v, msg], i) => {

            it(`fdOhlc 為無效值(#${i})時同步 throw`, function() {
                let fx = mkFxBase('p6-ohlc')
                let err = getErrSync(() => WDataTdprovide(v, fx.fdParam))
                assert.strictEqual(err.message, msg.replace('NAME', 'fdOhlc'))
            })

            it(`fdParam 為無效值(#${i})時同步 throw`, function() {
                let fx = mkFxBase('p6-param')
                let err = getErrSync(() => WDataTdprovide(fx.fdOhlc, v))
                assert.strictEqual(err.message, msg.replace('NAME', 'fdParam'))
            })

        })

        it('兩者皆無效時先報 fdOhlc(依參數次序檢測); 兩者皆未給亦同', function() {
            assert.strictEqual(getErrSync(() => WDataTdprovide('', '')).message, 'invalid fdOhlc: must be a non-empty string')
            assert.strictEqual(getErrSync(() => WDataTdprovide()).message, 'invalid fdOhlc: must be a non-empty string')
        })

        it('無效時不回顯輸入值, 且無 console 輸出', async function() {
            let secret = 'a\u0000secret-name-xyz'
            let logs = await captureConsole(async() => {
                let err = getErrSync(() => WDataTdprovide(secret, './x'))
                assert.ok(!err.message.includes('secret-name-xyz'))
            })
            assert.deepStrictEqual(logs, [])
        })

        it('現行正確行為: 資料夾不存在時建構不 throw; getKeysParam 與 getTimeSeriesFull 才報不存在, getTimeSeries 報查無 key', async function() {
            let fx = mkFxBase('p6-missing')
            let wdt = WDataTdprovide(path.resolve(fx.root, 'no-ohlc'), path.resolve(fx.root, 'no-param'))
            let e1 = getErrSync(() => wdt.getKeysParam())
            assert.strictEqual(e1.message, 'invalid fd: must be an existing folder')
            let e2 = await getErr(() => wdt.getTimeSeriesFull())
            assert.strictEqual(e2.message, 'invalid fd: must be an existing folder')
            let e3 = await getErr(() => wdt.getTimeSeries('btc'))
            assert.ok(e3.message.startsWith('invalid key'))
        })

        it('現行正確行為: 一般路徑(相對與絕對)皆可建構並讀取', async function() {
            let fx = mkFxBase('p6-ok')
            let wdt1 = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepStrictEqual(await wdt1.getTimeSeries('btc'), arrBtc)
            let wdt2 = WDataTdprovide(path.relative(process.cwd(), fx.fdOhlc), path.relative(process.cwd(), fx.fdParam))
            assert.deepStrictEqual(await wdt2.getTimeSeries('ma'), arrMa)
        })

    })


    describe('P7: 錯誤訊息為固定詞彙, 不回顯 key、路徑、時間與資料, 不輸出 console', function() {

        it('查無 key: 訊息固定、不含 key 與路徑, err.key 為該 key, 無 console 輸出', async function() {
            let fx = mkFxBase('p7-missing')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = null
            let logs = await captureConsole(async() => {
                err = await getErr(() => wdt.getTimeSeries('secretKey123'))
            })
            assert.strictEqual(err.message, MSG_KEY_MISSING)
            assert.strictEqual(err.key, 'secretKey123')
            assert.ok(!err.message.includes('secretKey123'))
            assert.ok(!err.message.includes(fx.root))
            assert.deepStrictEqual(logs, [])
        })

        it('key 不合: 訊息固定、不含 key, 無 console 輸出', async function() {
            let fx = mkFxBase('p7-format')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = null
            let logs = await captureConsole(async() => {
                err = await getErr(() => wdt.getTimeSeries('../secretKey123'))
            })
            assert.strictEqual(err.message, MSG_KEY_FORMAT)
            assert.deepStrictEqual(logs, [])
        })

        it('檔案無有效資料(空陣列、非陣列)與 JSON 損毀: 訊息各自固定、不含路徑與 key, err.key 為該 key', async function() {
            let fx = mkFxBase('p7-nodata')
            fx.write(fx.fdParam, 'emptyArr.json', [])
            fx.write(fx.fdParam, 'notArr.json', { a: 1 })
            fx.write(fx.fdOhlc, 'badJson.json', '{bad')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            for (let [k, msg] of [
                ['emptyArr', 'time series file has no data'],
                ['notArr', 'time series file has no data'],
                ['badJson', 'invalid time series file: must be a valid JSON text'],
            ]) {
                let err = null
                let logs = await captureConsole(async() => {
                    err = await getErr(() => wdt.getTimeSeries(k))
                })
                assert.strictEqual(err.message, msg)
                assert.strictEqual(err.key, k)
                assert.ok(!err.message.includes(fx.root))
                assert.deepStrictEqual(logs, [])
            }
        })

        it('getTimeSeriesFull 遇無有效資料之檔: 訊息固定、err.key 為該 key', async function() {
            let fx = mkFxBase('p7-full-nodata')
            fx.write(fx.fdParam, 'emptyArr.json', [])
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = await getErr(() => wdt.getTimeSeriesFull())
            assert.strictEqual(err.message, 'time series file has no data')
            assert.strictEqual(err.key, 'emptyArr')
        })

        it('現行正確行為: 無有效資料之檔不被快取, 修正檔案後再次讀取成功', async function() {
            let fx = mkFxBase('p7-retry')
            fx.write(fx.fdParam, 'later.json', [])
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            await assert.rejects(wdt.getTimeSeries('later'))
            fx.write(fx.fdParam, 'later.json', arrDupParam)
            assert.deepStrictEqual(await wdt.getTimeSeries('later'), arrDupParam)
        })

        it('時間範圍超出資料: 訊息固定、不含時間值, err.timeStart/timeEnd 為給予之時間, err.timeStartData 與 err.timeEndData 為資料之起訖時間', async function() {
            let fx = mkFxBase('p7-range')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let e1 = await getErr(() => wdt.getTimeSeriesFullByTimeRange('2019-12-31T00:00:00', T8))
            assert.strictEqual(e1.message, 'invalid timeStart: must be >= timeStartData')
            assert.strictEqual(e1.timeStart, '2019-12-31T00:00:00')
            assert.strictEqual(e1.timeStartData, T0)
            assert.strictEqual(e1.timeEnd, undefined)
            assert.strictEqual(e1.timeEndData, undefined)
            let e2 = await getErr(() => wdt.getTimeSeriesFullByTimeRange(T0, '2020-01-03T00:00:00'))
            assert.strictEqual(e2.message, 'invalid timeEnd: must be <= timeEndData')
            assert.strictEqual(e2.timeEnd, '2020-01-03T00:00:00')
            assert.strictEqual(e2.timeEndData, T8)
            assert.strictEqual(e2.timeStart, undefined)
            assert.strictEqual(e2.timeStartData, undefined)
            for (let e of [e1, e2]) {
                assert.ok(!e.message.includes('2019'))
                assert.ok(!e.message.includes('2020'))
            }
        })

        it('build 系之 fun 查無資料: 訊息固定、不含 key 與時間, err.key 與 err.time 為該次查詢之值', async function() {
            let fx = mkFxBase('p7-build')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let fs1 = await wdt.buildGetTimeSeriesByTimeRange(T4, T8)
            let e1 = await getErr(() => fs1('secretKey123'))
            assert.strictEqual(e1.message, 'can not get series by key between timeStart and timeEnd')
            assert.strictEqual(e1.key, 'secretKey123')
            assert.strictEqual(e1.time, undefined)
            let fv = await wdt.buildGetTimeValueByTimeRange(T4, T8)
            let e2 = await getErr(() => fv('ma', '2020-01-01T05:05:05'))
            assert.strictEqual(e2.message, 'can not get value by key and time between timeStart and timeEnd')
            assert.strictEqual(e2.key, 'ma')
            assert.strictEqual(e2.time, '2020-01-01T05:05:05')
            for (let e of [e1, e2]) {
                assert.ok(!e.message.includes('secretKey123'))
                assert.ok(!e.message.includes('2020'))
            }
        })

        it('各函數之正常與錯誤路徑皆無 console 輸出', async function() {
            let fx = mkFxDup('p7-silent')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let logs = await captureConsole(async() => {
                wdt.getKeysParam()
                await wdt.getTimeSeries('btc')
                await wdt.getTimeSeriesByTimeRange('btc', T0, T8)
                await wdt.getTimeSeriesFull()
                await wdt.getTimeSeriesFullByTimeRange(T0, T8)
                let f1 = await wdt.buildGetTimeSeriesByTimeRange(T0, T8)
                await f1('btc')
                let f2 = await wdt.buildGetTimeValueByTimeRange(T0, T8)
                await f2('btc', T0)
                await getErr(() => wdt.getTimeSeries('nope'))
                await getErr(() => wdt.getTimeSeries('../outside'))
                await getErr(() => f1('nope'))
                await getErr(() => f2('nope', T0))
                await getErr(() => wdt.getTimeSeriesFullByTimeRange('2019-01-01T00:00:00', T8))
            })
            assert.deepStrictEqual(logs, [])
        })

    })

})
