import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import { inspect } from 'util'
import WDataTdprovide from '../src/WDataTdprovide.mjs'


//規格來源: 本套件規則帳本 R-08、R-10、R-13、R-14
//  K1(R-13) opt.keys 給了只讀取並回傳所列之序列(依所列之次序, 重複者一次), 資料之起訖亦只由其判斷; 結果不留快取, 亦不影響未給 opt.keys 者之快取
//  K2(R-13) opt.keys 給了而無效者於讀檔之前拒絕; 不存在之 key 拒絕; 空陣列為不取任何序列; 未給(undefined、null)者為全部序列
//  K3(R-14) 列舉之次序依 key 之字碼單元由小至大, 與檔案系統之列舉次序無關
//  K4(R-13) opt.skipMissing 為 true 時, opt.keys 內查無序列檔者(含為字串而不可作為檔名者)略過而不拒絕, 其餘情形照舊拒絕; 未給為 false, 給了而非布林值者於讀檔之前拒絕
//  K5(R-08) 查無 key 之 err.code 為 E_KEY_MISSING(附 err.key), key 不可作為檔名者為 E_KEY_INVALID(不附 err.key, 不回顯); 兩 buildGet* 之查詢函數以 key 查無或 key 不合時代碼相同, 並附 err.key(呼叫端給予之原值); key 有序列而所給範圍內無資料或查無該時間者不給代碼
//  K6(R-08) 時間範圍超出資料之錯誤附 err.key, 為決定該端起訖之序列
//  K7(R-10) 讀不到(err.code 為系統錯誤碼)與內容不是合法 JSON 者各有固定訊息而與無有效資料者分開, 皆附 err.key 且不快取; 讀檔時已不存在者同無有效資料

//fixtures: 於 ./test/_tmp/WDataTdprovideKeys 內各案建立專屬資料夾, 結束後清除
let fdRoot = path.resolve('./test/_tmp/WDataTdprovideKeys')

let T0 = '2020-01-01T00:00:00'
let TPRE = '2019-12-31T20:00:00' //早於全部序列之首筆
let T4 = '2020-01-01T04:00:00'
let T8 = '2020-01-01T08:00:00'

//各值逐筆相異; eth 起始較晚, short 結束較早, 兩者使全部序列之共同範圍為 T4 至 T4
let SER = {
    ohlc: {
        btc: [{ time: T0, Close: 101.2 }, { time: T4, Close: 102.2 }, { time: T8, Close: 103.2 }],
        eth: [{ time: T4, Close: 301.1 }, { time: T8, Close: 302.2 }],
    },
    param: {
        ma: [{ time: T4, param: 201.1 }, { time: T8, param: 202.2 }],
        short: [{ time: T0, param: 401.1 }, { time: T4, param: 402.2 }],
    },
}

let nSeq = 0

//mkFx, 建立專屬夾具並回傳兩資料夾之路徑
let mkFx = (name, ser = SER) => {
    nSeq++
    let r = {}
    for (let type of ['ohlc', 'param']) {
        r[type] = path.resolve(fdRoot, `${name}-${nSeq}`, type)
        fs.mkdirSync(r[type], { recursive: true })
        for (let [k, v] of Object.entries(ser[type])) {
            fs.writeFileSync(path.resolve(r[type], `${k}.json`), JSON.stringify(v), 'utf8')
        }
    }
    return r
}

let mk = (name, ser) => {
    let fx = mkFx(name, ser)
    return WDataTdprovide(fx.ohlc, fx.param)
}

let getErr = async(fun) => {
    try {
        await fun()
    }
    catch (err) {
        return err
    }
    return null
}

//withPatch, 執行期間以 wrap(原函數) 取代 fs 之同步函數, 結束必還原
let withPatch = async(name, wrap, fun) => {
    let orig = fs[name]
    fs[name] = wrap(orig)
    try {
        return await fun()
    }
    finally {
        fs[name] = orig
    }
}

//countRead, 執行 fun 期間讀取之檔名(依序)
let countRead = async(fun) => {
    let names = []
    let res = await withPatch('readFileSync', (orig) => function(p, ...args) {
        if (String(p).startsWith(fdRoot)) {
            names.push(path.basename(String(p)))
        }
        return orig.call(this, p, ...args)
    }, fun)
    return { res, names }
}


describe('WDataTdprovide (opt.keys and listing order)', function() {

    before(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true })
    })

    after(function() {
        fs.rmSync(fdRoot, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    })

    describe('K1: 只取所列之序列', function() {

        it('依所列之次序回傳而重複者只列一次, 只讀所列之檔', async function() {
            let wdt = mk('k1-order')
            let { res, names } = await countRead(() => wdt.getTimeSeriesFullByTimeRange(T4, T8, { keys: ['ma', 'btc', 'ma'] }))
            assert.deepEqual(res, [
                { key: 'ma', arr: SER.param.ma },
                { key: 'btc', arr: SER.ohlc.btc.slice(1) },
            ])
            assert.deepEqual(names, ['ma.json', 'btc.json'])
        })

        it('資料之起訖只由所列之序列判斷: 全部序列之共同範圍不足而所列者足夠時可查詢', async function() {
            let wdt = mk('k1-range')
            assert.equal((await getErr(() => wdt.buildGetTimeSeriesByTimeRange(T0, T4))).timeStartData, T4) //eth 之首筆
            assert.equal((await getErr(() => wdt.buildGetTimeSeriesByTimeRange(T4, T8))).timeEndData, T4) //short 之末筆
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T0, T8, { keys: ['btc', 'ma'] })
            assert.deepEqual(await fun('btc'), SER.ohlc.btc)
            assert.deepEqual(await fun('ma'), SER.param.ma)
        })

        it('所列之序列範圍不足時照常拒絕, 附資料之起訖', async function() {
            let wdt = mk('k1-lack')
            let e1 = await getErr(() => wdt.buildGetTimeSeriesByTimeRange(T0, T8, { keys: ['btc', 'eth'] }))
            assert.equal(e1.message, 'invalid timeStart: must be >= timeStartData')
            assert.equal(e1.timeStartData, T4)
            let e2 = await getErr(() => wdt.buildGetTimeSeriesByTimeRange(T0, T8, { keys: ['btc', 'short'] }))
            assert.equal(e2.message, 'invalid timeEnd: must be <= timeEndData')
            assert.equal(e2.timeEndData, T4)
        })

        it('未列入之序列檔內容毀損者不影響', async function() {
            let fx = mkFx('k1-broken')
            fs.writeFileSync(path.resolve(fx.param, 'bad.json'), '{', 'utf8')
            let wdt = WDataTdprovide(fx.ohlc, fx.param)
            assert.equal((await getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, T4))).key, 'bad')
            assert.equal((await wdt.getTimeSeriesFullByTimeRange(T0, T8, { keys: ['btc'] })).length, 1)
        })

        it('兩資料夾有同名序列時取 param 者, 起始之判斷依所取者之資料夾', async function() {
            let wdt = mk('k1-same', { ohlc: { a: SER.ohlc.eth }, param: { a: SER.param.short } })
            //param 之 a 首筆不作為起始之判斷, 故其首筆 T0 之前亦可; 若取 ohlc 之 a, 或把所取者誤認為 ohlc, 則起始早於首筆而拒絕
            for (let ts of [TPRE, T0]) {
                assert.deepEqual(await wdt.getTimeSeriesFullByTimeRange(ts, T4, { keys: ['a'] }), [{ key: 'a', arr: SER.param.short }])
            }
        })

        it('單點查詢函數亦只含所列之序列, 其餘 key 以查無拒絕', async function() {
            let wdt = mk('k1-value')
            let fun = await wdt.buildGetTimeValueByTimeRange(T0, T8, { keys: ['btc'] })
            assert.deepEqual(await fun('btc', T8), SER.ohlc.btc[2])
            let err = await getErr(() => fun('ma', T8))
            assert.equal(err.message, 'can not get value by key and time between timeStart and timeEnd')
            let funS = await wdt.buildGetTimeSeriesByTimeRange(T0, T8, { keys: ['btc'] })
            assert.equal((await getErr(() => funS('ma'))).message, 'can not get series by key between timeStart and timeEnd')
        })

        it('結果不留快取, 且不影響未給 opt.keys 者之結果與其快取', async function() {
            let wdt = mk('k1-cache')
            let opt = { keys: ['btc', 'ma'] }
            let v1 = await wdt.getTimeSeriesFullByTimeRange(T4, T4, opt)
            let v2 = await wdt.getTimeSeriesFullByTimeRange(T4, T4, opt)
            assert.ok(v1 !== v2)
            assert.deepEqual(v1, v2)
            let f1 = await wdt.getTimeSeriesFullByTimeRange(T4, T4)
            assert.deepEqual(f1.map((v) => v.key), ['btc', 'eth', 'ma', 'short'])
            await wdt.getTimeSeriesFullByTimeRange(T4, T4, opt)
            assert.ok(await wdt.getTimeSeriesFullByTimeRange(T4, T4) === f1)
            //序列檔本身之讀取照常快取
            assert.deepEqual((await countRead(() => wdt.getTimeSeriesFullByTimeRange(T4, T8, opt))).names, [])
        })

    })

    describe('K2: opt.keys 之檢測', function() {

        let MSG_ARR = 'invalid opt.keys: must be an array of keys'
        let msgAt = (i) => `invalid opt.keys[${i}]: must be a single file name`
        for (let [name, keys, msg] of [
            ['字串', 'btc', MSG_ARR],
            ['物件', { 0: 'btc', length: 1 }, MSG_ARR],
            ['Set', new Set(['btc']), MSG_ARR],
            ['false', false, MSG_ARR],
            ['含數字', ['btc', 1], msgAt(1)],
            ['含空字串', [''], msgAt(0)],
            ['含 null', ['btc', null], msgAt(1)],
            ['含空位', [, 'btc'], msgAt(0)], // eslint-disable-line no-sparse-arrays
            ['含上層路徑', ['btc', 'ma', '../ohlc/btc'], msgAt(2)],
        ]) {

            it(`${name} -> 於讀檔之前拒絕, 訊息不含輸入值`, async function() {
                let wdt = mk('k2-bad')
                for (let fn of ['getTimeSeriesFullByTimeRange', 'buildGetTimeSeriesByTimeRange', 'buildGetTimeValueByTimeRange']) {
                    let { res, names } = await countRead(() => getErr(() => wdt[fn](T4, T4, { keys })))
                    assert.equal(res?.message, msg, fn)
                    assert.deepEqual(names, [], fn)
                }
            })

        }

        it('opt 給了而非一般物件 -> 拒絕, 不當成未給', async function() {
            let wdt = mk('k2-opt')
            for (let opt of [['btc'], 'btc', 5, true, new Map()]) {
                assert.equal((await getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, T4, opt)))?.message, 'invalid opt: must be a readable object')
            }
        })

        it('不存在之 key -> 拒絕並附 err.key, 不略過', async function() {
            let wdt = mk('k2-missing')
            let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, T4, { keys: ['btc', 'nokey'] }))
            assert.equal(err.message, 'invalid key: must be an existing time series')
            assert.equal(err.key, 'nokey')
        })

        it('空陣列為不取任何序列: 起訖不限, 回傳空陣列, 查詢函數一律查無', async function() {
            let wdt = mk('k2-empty')
            assert.deepEqual(await wdt.getTimeSeriesFullByTimeRange('0001-01-01T00:00:00', '9999-12-31T23:59:59', { keys: [] }), [])
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T0, T8, { keys: [] })
            assert.equal((await getErr(() => fun('btc'))).message, 'can not get series by key between timeStart and timeEnd')
        })

        it('未給(opt 或 opt.keys 為 undefined、null)-> 全部序列, 與不傳 opt 者同一參照', async function() {
            let wdt = mk('k2-absent')
            let v = await wdt.getTimeSeriesFullByTimeRange(T4, T4)
            for (let opt of [undefined, null, {}, { keys: undefined }, { keys: null }]) {
                assert.ok(await wdt.getTimeSeriesFullByTimeRange(T4, T4, opt) === v)
            }
        })

        it('起訖時間之檢測先於 opt.keys', async function() {
            let wdt = mk('k2-prior')
            assert.equal((await getErr(() => wdt.getTimeSeriesFullByTimeRange('x', T4, { keys: 'btc' }))).message, 'invalid timeStart: must be a time string YYYY-MM-DDTHH:mm:ss')
        })

    })

    describe('K3: 列舉之次序', function() {

        it('檔案系統以任意次序列出時, getKeysParam 與 getTimeSeriesFull 皆依字碼單元排序', async function() {
            let names = ['_c', 'a10', 'a2', 'B', 'b1', 'Z', '中', '甲']
            let expect = ['B', 'Z', '_c', 'a10', 'a2', 'b1', '中', '甲']
            let ser = { ohlc: {}, param: {} }
            for (let k of names) {
                ser.ohlc[k] = SER.ohlc.btc
                ser.param[`p${k}`] = SER.param.short
            }
            for (let order of [(vs) => [...vs].reverse(), (vs) => [...vs.filter((v, i) => i % 2), ...vs.filter((v, i) => i % 2 === 0)]]) {
                let wdt = mk('k3', ser)
                await withPatch('readdirSync', (orig) => function(p, ...args) {
                    let vs = orig.call(this, p, ...args)
                    return String(p).startsWith(fdRoot) ? order(vs) : vs
                }, async() => {
                    assert.deepEqual(wdt.getKeysParam(), expect.map((k) => `p${k}`))
                    assert.deepEqual((await wdt.getTimeSeriesFull()).map((v) => v.key), [...expect, ...expect.map((k) => `p${k}`)])
                })
            }
        })

    })

    describe('K4: opt.skipMissing', function() {

        let FNS = ['getTimeSeriesFullByTimeRange', 'buildGetTimeSeriesByTimeRange', 'buildGetTimeValueByTimeRange']

        it('查無序列檔者與不可作為檔名之字串略過: 依所列之次序回傳其餘者, 重複者一次, 只讀其餘者之檔', async function() {
            let wdt = mk('k4-skip')
            let keys = ['nokey', 'short', '../ohlc/eth', 'btc', '', 'con', 'btc', 'nokey', 'a:b']
            let { res, names } = await countRead(() => wdt.getTimeSeriesFullByTimeRange(T0, T4, { keys, skipMissing: true }))
            assert.deepEqual(res, [
                { key: 'short', arr: SER.param.short },
                { key: 'btc', arr: SER.ohlc.btc.slice(0, 2) },
            ])
            assert.deepEqual(names, ['short.json', 'btc.json'])
        })

        it('不可作為檔名之字串不去取檔案狀態, 查無者則會取', async function() {
            let wdt = mk('k4-stat')
            let names = []
            let rec = (orig) => function(p, ...args) {
                names.push(path.basename(String(p)))
                return orig.call(this, p, ...args)
            }
            let keys = ['../ohlc/eth', 'nokey', 'con', 'btc']
            let vs = await withPatch('lstatSync', rec, () => withPatch('statSync', rec, () => wdt.getTimeSeriesFullByTimeRange(T0, T8, { keys, skipMissing: true })))
            assert.deepEqual(vs.map((v) => v.key), ['btc'])
            assert.ok(names.includes('nokey.json')) //對照: 替身有收到
            assert.deepEqual(names.filter((v) => v === 'eth.json' || v === 'con.json'), [])
        })

        it('兩查詢函數可查其餘之 key, 以略過之 key 查詢時拒絕並附 err.key', async function() {
            let wdt = mk('k4-fun')
            let opt = { keys: ['nokey', 'btc'], skipMissing: true }
            let funS = await wdt.buildGetTimeSeriesByTimeRange(T0, T8, opt)
            let funV = await wdt.buildGetTimeValueByTimeRange(T0, T8, opt)
            assert.deepEqual(await funS('btc'), SER.ohlc.btc)
            assert.deepEqual(await funV('btc', T4), SER.ohlc.btc[1])
            let errS = await getErr(() => funS('nokey'))
            assert.equal(errS.message, 'can not get series by key between timeStart and timeEnd')
            assert.equal(errS.key, 'nokey')
            let errV = await getErr(() => funV('nokey', T4))
            assert.equal(errV.message, 'can not get value by key and time between timeStart and timeEnd')
            assert.equal(errV.key, 'nokey')
        })

        it('資料之起訖只由其餘者判斷; 全部略過者同空陣列, 起訖不限而回傳空陣列', async function() {
            let wdt = mk('k4-range')
            let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange(TPRE, T4, { keys: ['nokey', 'btc'], skipMissing: true }))
            assert.equal(err.message, 'invalid timeStart: must be >= timeStartData')
            assert.equal(err.timeStartData, T0)
            assert.deepEqual(await wdt.getTimeSeriesFullByTimeRange('0001-01-01T00:00:00', '9999-12-31T23:59:59', { keys: ['nokey', 'x/y'], skipMissing: true }), [])
        })

        it('略過者不留紀錄: 其後放入序列檔即取得', async function() {
            let fx = mkFx('k4-late')
            let wdt = WDataTdprovide(fx.ohlc, fx.param)
            let opt = { keys: ['late', 'btc'], skipMissing: true }
            assert.deepEqual((await wdt.getTimeSeriesFullByTimeRange(T0, T8, opt)).map((v) => v.key), ['btc'])
            fs.writeFileSync(path.resolve(fx.param, 'late.json'), JSON.stringify([{ time: T4, param: 501.1 }, { time: T8, param: 502.2 }]), 'utf8')
            assert.deepEqual((await wdt.getTimeSeriesFullByTimeRange(T0, T8, opt)).map((v) => v.key), ['late', 'btc'])
        })

        it('序列檔存在而無有效資料者照舊拒絕, 不當成查無', async function() {
            let wdt = mk('k4-nodata', { ohlc: { btc: SER.ohlc.btc }, param: { bad: [] } })
            let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange(T0, T8, { keys: ['btc', 'bad'], skipMissing: true }))
            assert.equal(err.message, 'time series file has no data')
            assert.equal(err.key, 'bad')
        })

        it('取不到序列檔之狀態者照舊拒絕, 不當成查無', async function() {
            let wdt = mk('k4-denied')
            let deny = (orig) => function(p, ...args) {
                if (path.basename(String(p)) === 'ma.json') {
                    throw Object.assign(new Error('denied'), { code: 'EACCES' })
                }
                return orig.call(this, p, ...args)
            }
            let err = await withPatch('lstatSync', deny, () => withPatch('statSync', deny, () => getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, T4, { keys: ['btc', 'ma'], skipMissing: true }))))
            assert.equal(err.message, 'can not access time series file')
            assert.equal(err.key, 'ma')
            assert.equal(err.code, 'EACCES')
        })

        it('元素不是字串、opt.keys 不是陣列 -> 照舊於讀檔之前拒絕', async function() {
            let wdt = mk('k4-type')
            for (let [keys, msg] of [
                [['btc', 1], 'invalid opt.keys[1]: must be a string'],
                [[null], 'invalid opt.keys[0]: must be a string'],
                [['btc', Object('ma')], 'invalid opt.keys[1]: must be a string'],
                [[, 'btc'], 'invalid opt.keys[0]: must be a string'], // eslint-disable-line no-sparse-arrays
                ['btc', 'invalid opt.keys: must be an array of keys'],
            ]) {
                for (let fn of FNS) {
                    let { res, names } = await countRead(() => getErr(() => wdt[fn](T4, T4, { keys, skipMissing: true })))
                    assert.equal(res?.message, msg, fn)
                    assert.deepEqual(names, [], fn)
                }
            }
        })

        it('opt.skipMissing 給了而非布林值 -> 於讀檔之前拒絕, 未給 opt.keys 者亦同', async function() {
            let wdt = mk('k4-bad')
            for (let skipMissing of [1, 0, 'true', '', {}, []]) {
                for (let opt of [{ keys: ['btc'], skipMissing }, { skipMissing }]) {
                    for (let fn of FNS) {
                        let { res, names } = await countRead(() => getErr(() => wdt[fn](T4, T4, opt)))
                        assert.equal(res?.message, 'invalid opt.skipMissing: must be a boolean', fn)
                        assert.deepEqual(names, [], fn)
                    }
                }
            }
        })

        it('未給(undefined、null)或 false -> 查無者與不可作為檔名者照舊拒絕', async function() {
            let wdt = mk('k4-off')
            for (let skipMissing of [undefined, null, false]) {
                let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, T4, { keys: ['btc', 'nokey'], skipMissing }))
                assert.equal(err.message, 'invalid key: must be an existing time series')
                let errName = await getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, T4, { keys: ['x/y'], skipMissing }))
                assert.equal(errName.message, 'invalid opt.keys[0]: must be a single file name')
            }
        })

        it('未給 opt.keys 者無作用: 全部序列, 與不傳 opt 者同一參照', async function() {
            let wdt = mk('k4-nokeys')
            let v = await wdt.getTimeSeriesFullByTimeRange(T4, T4)
            assert.equal(v.length, 4)
            for (let opt of [{ skipMissing: true }, { keys: null, skipMissing: true }, { skipMissing: false }]) {
                assert.ok(await wdt.getTimeSeriesFullByTimeRange(T4, T4, opt) === v)
            }
        })

    })

    describe('K5: 錯誤之代碼', function() {

        it('查無 key: err.code 為 E_KEY_MISSING 並附 err.key, 三個入口相同', async function() {
            let wdt = mk('k5-missing')
            for (let fun of [
                () => wdt.getTimeSeries('nokey'),
                () => wdt.getTimeSeriesByTimeRange('nokey', T4, T4),
                () => wdt.getTimeSeriesFullByTimeRange(T4, T4, { keys: ['btc', 'nokey'] }),
            ]) {
                let err = await getErr(fun)
                assert.equal(err.message, 'invalid key: must be an existing time series')
                assert.equal(err.code, 'E_KEY_MISSING')
                assert.equal(err.key, 'nokey')
            }
        })

        it('key 不可作為檔名或非字串: err.code 為 E_KEY_INVALID, 不附 err.key', async function() {
            let wdt = mk('k5-invalid')
            for (let key of ['../x', '', 'con', 1, null, undefined]) {
                for (let fun of [() => wdt.getTimeSeries(key), () => wdt.getTimeSeriesByTimeRange(key, T4, T4)]) {
                    let err = await getErr(fun)
                    assert.equal(err.message, 'invalid key: must be a single file name')
                    assert.equal(err.code, 'E_KEY_INVALID')
                    assert.ok(!('key' in err))
                }
            }
        })

        it('兩 buildGet* 之查詢函數: 查無 key 為 E_KEY_MISSING, key 不合為 E_KEY_INVALID, 訊息與 err.key、err.time 照舊', async function() {
            let wdt = mk('k5-fun')
            let msgS = 'can not get series by key between timeStart and timeEnd'
            let msgV = 'can not get value by key and time between timeStart and timeEnd'
            for (let opt of [undefined, { keys: ['btc'] }]) {
                let funS = await wdt.buildGetTimeSeriesByTimeRange(T4, T4, opt)
                let funV = await wdt.buildGetTimeValueByTimeRange(T4, T4, opt)
                for (let [key, code] of [
                    ['nokey', 'E_KEY_MISSING'],
                    ['toString', 'E_KEY_MISSING'],
                    ['../x', 'E_KEY_INVALID'],
                    ['', 'E_KEY_INVALID'],
                    ['con', 'E_KEY_INVALID'],
                    [1, 'E_KEY_INVALID'],
                    [null, 'E_KEY_INVALID'],
                    [undefined, 'E_KEY_INVALID'],
                ]) {
                    let errS = await getErr(() => funS(key))
                    assert.deepEqual([errS.message, errS.code, errS.key, 'time' in errS], [msgS, code, key, false])
                    let errV = await getErr(() => funV(key, T4))
                    assert.deepEqual([errV.message, errV.code, errV.key, errV.time], [msgV, code, key, T4])
                }
            }
        })

        it('查詢函數只含 opt.keys 所列者: 有序列檔而未列之 key 亦為 E_KEY_MISSING', async function() {
            let wdt = mk('k5-fun-keys')
            let opt = { keys: ['btc'] }
            let funS = await wdt.buildGetTimeSeriesByTimeRange(T0, T8, opt)
            let funV = await wdt.buildGetTimeValueByTimeRange(T0, T8, opt)
            assert.equal((await getErr(() => funS('ma'))).code, 'E_KEY_MISSING')
            assert.equal((await getErr(() => funV('ma', T4))).code, 'E_KEY_MISSING')
        })

        it('key 有序列而範圍內無資料, 或查無該時間 -> 不給代碼, 不當成查無 key', async function() {
            let T6 = '2020-01-01T06:00:00'
            let wdt = mk('k5-fun-nodata')
            let funS = await wdt.buildGetTimeSeriesByTimeRange(T6, T6, { keys: ['btc'] })
            let funV = await wdt.buildGetTimeValueByTimeRange(T6, T6, { keys: ['btc'] })
            for (let err of [await getErr(() => funS('btc')), await getErr(() => funV('btc', T6))]) {
                assert.equal(err.key, 'btc')
                assert.ok(!('code' in err))
            }
            let funV8 = await wdt.buildGetTimeValueByTimeRange(T0, T8, { keys: ['btc'] })
            let err = await getErr(() => funV8('btc', T6))
            assert.deepEqual([err.key, err.time, 'code' in err], ['btc', T6, false])
        })

    })

    describe('K6: 時間範圍超出資料之 err.key', function() {

        let FNS = ['getTimeSeriesFullByTimeRange', 'buildGetTimeSeriesByTimeRange', 'buildGetTimeValueByTimeRange']

        it('為決定該端起訖之序列: 起始為首筆最晚之 ohlc, 結束為末筆最早者; 訊息與其餘屬性照舊', async function() {
            let wdt = mk('k6-range')
            for (let fn of FNS) {
                let e1 = await getErr(() => wdt[fn](T0, T4))
                assert.deepEqual([e1.message, e1.key, e1.timeStart, e1.timeStartData], ['invalid timeStart: must be >= timeStartData', 'eth', T0, T4], fn)
                let e2 = await getErr(() => wdt[fn](T4, T8))
                assert.deepEqual([e2.message, e2.key, e2.timeEnd, e2.timeEndData], ['invalid timeEnd: must be <= timeEndData', 'short', T8, T4], fn)
                assert.ok(!('code' in e1) && !('code' in e2), fn)
            }
        })

        it('給了 opt.keys 者只由所列之序列判斷, 與所列之次序無關; 首筆或末筆相同者為先列者', async function() {
            let wdt = mk('k6-keys', {
                ohlc: { ...SER.ohlc, eth2: SER.ohlc.eth },
                param: { ...SER.param, short2: SER.param.short },
            })
            for (let [keys, kStart] of [[['btc'], 'btc'], [['btc', 'eth'], 'eth'], [['eth', 'btc'], 'eth'], [['ma', 'btc'], 'btc'], [['eth', 'eth2'], 'eth'], [['eth2', 'eth'], 'eth2']]) {
                let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange(TPRE, T4, { keys }))
                assert.equal(err.key, kStart, keys.join())
            }
            let TPOST = '2020-01-01T12:00:00'
            for (let [keys, kEnd] of [[['ma'], 'ma'], [['btc', 'short'], 'short'], [['short', 'btc'], 'short'], [['short2', 'short'], 'short2'], [['short', 'short2'], 'short']]) {
                let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange(T4, TPOST, { keys }))
                assert.equal(err.key, kEnd, keys.join())
            }
        })

    })

    describe('K7: 讀不到、毀損與無有效資料之分辨', function() {

        let MSG_ACCESS = 'can not access time series file'
        let MSG_JSON = 'invalid time series file: must be a valid JSON text'
        let MSG_NO_DATA = 'time series file has no data'

        //denyRead, 讀取bad.json之內容時拋出指定錯誤碼之原生形式錯誤(訊息含路徑)
        let denyRead = (code) => (orig) => function(p, ...args) {
            if (path.basename(String(p)) === 'bad.json') {
                throw Object.assign(new Error(`${code}: secret, open '${p}'`), { code, path: String(p) })
            }
            return orig.call(this, p, ...args)
        }

        //entries, 會讀取bad.json之各入口
        let entries = (wdt) => [
            () => wdt.getTimeSeries('bad'),
            () => wdt.getTimeSeriesByTimeRange('bad', T4, T4),
            () => wdt.getTimeSeriesFull(),
            () => wdt.getTimeSeriesFullByTimeRange(T4, T4),
            () => wdt.buildGetTimeSeriesByTimeRange(T4, T4, { keys: ['bad'] }),
            () => wdt.buildGetTimeValueByTimeRange(T4, T4, { keys: ['btc', 'bad'], skipMissing: true }),
        ]

        for (let code of ['EACCES', 'EPERM', 'EBUSY', 'EIO']) {
            it(`狀態正常而讀取內容失敗(${code}): 固定訊息, 附 err.key 與 err.code, 不含原文; 其後可讀即取得`, async function() {
                let wdt = mk('k7-unreadable', { ohlc: SER.ohlc, param: { bad: SER.param.ma } })
                await withPatch('readFileSync', denyRead(code), async() => {
                    for (let fun of entries(wdt)) {
                        let err = await getErr(fun)
                        assert.deepEqual([err.message, err.key, err.code], [MSG_ACCESS, 'bad', code])
                        assert.ok(!inspect(err, { depth: 8, showHidden: true }).includes('secret'))
                    }
                })
                assert.deepEqual(await wdt.getTimeSeries('bad'), SER.param.ma)
            })
        }

        for (let [name, text] of [['截斷', '[{"time":"2020-01-01T04:00:00","param":2'], ['空檔', ''], ['非 JSON', 'secret-text']]) {
            it(`內容不是合法 JSON(${name}): 固定訊息, 附 err.key, 無 err.code, 不含內容; 修正檔案後即取得`, async function() {
                let fx = mkFx('k7-corrupt', { ohlc: SER.ohlc, param: { bad: 0 } })
                let fp = path.resolve(fx.param, 'bad.json')
                fs.writeFileSync(fp, text, 'utf8')
                let wdt = WDataTdprovide(fx.ohlc, fx.param)
                for (let fun of entries(wdt)) {
                    let err = await getErr(fun)
                    assert.deepEqual([err.message, err.key, 'code' in err], [MSG_JSON, 'bad', false])
                    assert.ok(!inspect(err, { depth: 8, showHidden: true }).includes('secret'))
                }
                fs.writeFileSync(fp, JSON.stringify(SER.param.ma), 'utf8')
                assert.deepEqual(await wdt.getTimeSeries('bad'), SER.param.ma)
            })
        }

        it('合法 JSON 而無有效資料, 與讀檔時已不存在者: 維持 time series file has no data, 附 err.key, 無 err.code', async function() {
            for (let v of [[], { a: 1 }, null, 'x', [{ param: 1 }]]) {
                let wdt = mk('k7-nodata', { ohlc: SER.ohlc, param: { bad: v } })
                for (let fun of entries(wdt)) {
                    let err = await getErr(fun)
                    assert.deepEqual([err.message, err.key, 'code' in err], [MSG_NO_DATA, 'bad', false], JSON.stringify(v))
                }
            }
            for (let code of ['ENOENT', 'ENOTDIR']) {
                let wdt = mk('k7-gone', { ohlc: SER.ohlc, param: { bad: SER.param.ma } })
                await withPatch('readFileSync', denyRead(code), async() => {
                    for (let fun of entries(wdt)) {
                        let err = await getErr(fun)
                        assert.deepEqual([err.message, err.key, 'code' in err], [MSG_NO_DATA, 'bad', false], code)
                    }
                })
            }
        })

    })

})
