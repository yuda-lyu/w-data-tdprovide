import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WDataTdprovide from '../src/WDataTdprovide.mjs'


//規格來源: 本套件規則帳本 R-04、R-05、R-09~R-12
//  Q1(R-09) 資料夾於建構時解析為絕對路徑(其後變更工作目錄不影響); 資料夾本身為目錄連結者, 列舉與讀取皆跟進; 連結所指無權限取得者, 列舉同單一查詢報取不到(err.code), 不報成資料夾不存在
//  Q2(R-05) 讀取與列舉共用同一判定: key 須與資料夾內實際之檔名(含大小寫)完全相同, 不分大小寫之檔案系統亦同; key 為檔名去掉尾端之 .json, 檔名含反斜線者(POSIX)不切分; 名稱不同之檔取不到狀態時不影響該 key
//  Q3(R-05) 取不到狀態者: 不存在者不是序列而略過, 其餘錯誤拋出固定訊息(err.key、err.code), 不回傳少列檔案之清單, 亦不改用另一資料夾之同名序列
//  Q4(R-10) 序列檔之各元素須為含 time(非空字串)之物件, 否則視為無有效資料
//  Q5(R-04) 單點查詢以 key 與 time 分層查表, 兩者之不同組合不得對到同一筆
//  Q6(R-11) 同一實例之同一查詢回傳同一參照(含同時呼叫, 亦含無任何序列時); clear 清除全部快取, 之後重新讀檔
//  Q8(R-05) 逐一查詢各 key 時, 資料夾未變動則共用一次列舉; 新增、改名之檔不必呼叫 clear 即依現況判定
//  Q9(R-12) 資料之起訖由序列取得, 不設固定界限; 無 ohlc 序列者不限起始, 無任何序列者起訖皆不限
//  標註「現行正確行為」者, 改前之 src 即綠(用以釘住不得改變之行為)

//fixtures: 於 ./test/_tmp/WDataTdprovideAccess 內各案建立專屬資料夾, 結束後清除
let fdRoot = path.resolve('./test/_tmp/WDataTdprovideAccess')

let T0 = '2020-01-01T00:00:00'
let T4 = '2020-01-01T04:00:00'
let T8 = '2020-01-01T08:00:00'

//各值逐筆相異(看值即知來自哪一檔哪一筆)
let arrBtc = [
    { time: T0, Close: 101.2 },
    { time: T4, Close: 102.2 },
    { time: T8, Close: 103.2 },
]
let arrMa = [
    { time: T4, param: 201.1 },
    { time: T8, param: 202.2 },
]
let arrOther = [
    { time: T0, Close: 501.1 },
    { time: T4, Close: 502.2 },
    { time: T8, Close: 503.3 },
]
let arrOtherParam = [
    { time: T4, param: 601.1 },
    { time: T8, param: 602.2 },
]

let MSG_KEY_FORMAT = 'invalid key: must be a single file name'
let MSG_KEY_MISSING = 'invalid key: must be an existing time series'
let MSG_NO_DATA = 'time series file has no data'
let MSG_ACCESS = 'can not access time series file'
let MSG_VALUE = 'can not get value by key and time between timeStart and timeEnd'
let MSG_FD = 'invalid fd: must be an existing folder'

let nSeq = 0

let write = (fd, fn, v) => {
    fs.writeFileSync(path.resolve(fd, fn), typeof v === 'string' ? v : JSON.stringify(v), 'utf8')
}

//mkFx, 建立專屬夾具: root/ohlc(含 btc)、root/param(含 ma)
let mkFx = (name) => {
    nSeq++
    let root = path.resolve(fdRoot, `${String(nSeq).padStart(3, '0')}-${name}`)
    let fdOhlc = path.resolve(root, 'ohlc')
    let fdParam = path.resolve(root, 'param')
    fs.mkdirSync(fdOhlc, { recursive: true })
    fs.mkdirSync(fdParam, { recursive: true })
    write(fdOhlc, 'btc.json', arrBtc)
    write(fdParam, 'ma.json', arrMa)
    return { root, fdOhlc, fdParam }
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

let names = (vs) => vs.map((v) => `${v.type}:${v.key}`)

//withPatch, 執行 fn 期間以 gen(原函數) 取代 obj[name], 結束後還原
let withPatch = async(obj, name, gen, fn) => {
    let orig = obj[name]
    obj[name] = gen(orig)
    try {
        return await fn()
    }
    finally {
        obj[name] = orig
    }
}

//mkCodeErr, 帶錯誤碼與路徑之原生形式錯誤
let mkCodeErr = (code, fp) => {
    let err = new Error(`${code}: simulated, stat '${fp}'`)
    err.code = code
    return err
}

//withStatErr, 執行 fn 期間令 fp 之 statSync 以 code 失敗(真實之權限錯誤無法於各平台穩定製造, 故以替身)
let withStatErr = (fp, code, fn) => {
    return withPatch(fs, 'statSync', (orig) => function(p, ...args) {
        if (typeof p === 'string' && path.resolve(p) === fp) {
            throw mkCodeErr(code, fp)
        }
        return orig.call(this, p, ...args)
    }, fn)
}

//withLinkStat, 執行 fn 期間令 fp 之 lstatSync 回報為符號連結(配合 withStatErr 模擬所指不存在之連結; 本機無權限建立檔案符號連結者亦可測)
let withLinkStat = (fp, fn) => {
    return withPatch(fs, 'lstatSync', (orig) => function(p, ...args) {
        if (typeof p === 'string' && path.resolve(p) === fp) {
            return { isFile: () => false, isDirectory: () => false, isSymbolicLink: () => true, size: 1 }
        }
        return orig.call(this, p, ...args)
    }, fn)
}

//withCount, 執行 fn 期間計數 fdOhlc 與 fdParam 被列舉(readdirSync)之次數, 回傳 { r: fn 之結果, ns: { ohlc, param } }
let withCount = async(fx, fn) => {
    let ns = { ohlc: 0, param: 0 }
    let r = await withPatch(fs, 'readdirSync', (orig) => function(p, ...args) {
        if (p === fx.fdOhlc) {
            ns.ohlc++
        }
        if (p === fx.fdParam) {
            ns.param++
        }
        return orig.call(this, p, ...args)
    }, fn)
    return { r, ns }
}

//withPosixFs, 執行 fn 期間以記憶體內之 POSIX 檔案系統提供 files({ 絕對路徑: 內容 }, 路徑以 /tdposix/ 起首), path 之函數改為 POSIX 語意: Windows 不能建立檔名含反斜線之檔, 故以替身; 其他路徑仍走真實檔案系統
let withPosixFs = async(files, fn) => {
    let kpFile = new Map(Object.entries(files))
    let kpDir = new Map() //資料夾 → 其下第1層之名稱
    for (let fp of kpFile.keys()) {
        let fd = path.posix.dirname(fp)
        kpDir.set(fd, [...(kpDir.get(fd) || []), fp.slice(fd.length + 1)])
    }
    let isOwn = (p) => typeof p === 'string' && p.startsWith('/tdposix/')
    let stat = (p) => {
        if (!kpFile.has(p) && !kpDir.has(p)) {
            throw mkCodeErr('ENOENT', p)
        }
        return { isFile: () => kpFile.has(p), isDirectory: () => kpDir.has(p), isSymbolicLink: () => false, size: 1, mtimeMs: 1 }
    }
    let real = (p) => {
        stat(p) //不存在者拋錯
        return p
    }
    let fakes = [
        [fs, 'statSync', stat],
        [fs, 'lstatSync', stat],
        [fs, 'readdirSync', (p) => [...kpDir.get(p)]],
        [fs, 'readFileSync', (p) => kpFile.get(p)],
        [fs.realpathSync, 'native', real],
    ]
    let run = fn
    for (let [obj, name, fake] of fakes) {
        let inner = run
        run = () => withPatch(obj, name, (orig) => function(p, ...args) {
            return isOwn(p) ? fake(p) : orig.call(this, p, ...args)
        }, inner)
    }
    for (let name of ['resolve', 'join', 'basename', 'dirname', 'parse']) {
        let inner = run
        run = () => withPatch(path, name, () => path.posix[name], inner)
    }
    return run()
}


describe('WDataTdprovide (access and cache)', function() {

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


    describe('Q1: 資料夾之位置', function() {

        //mkLink, 建立目錄連結(Windows為junction, 不需權限); 無法建立者略過該案
        let mkLink = (ctx, fdTarget, fdLink) => {
            try {
                fs.symlinkSync(fdTarget, fdLink, process.platform === 'win32' ? 'junction' : 'dir')
            }
            catch (err) {
                ctx.skip()
            }
        }

        it('fdOhlc 與 fdParam 為目錄連結時, 列舉與讀取皆跟進, 結果同直接給予所指之資料夾', async function() {
            let fx = mkFx('q1-link')
            let lkOhlc = path.resolve(fx.root, 'lk-ohlc')
            let lkParam = path.resolve(fx.root, 'lk-param')
            mkLink(this, fx.fdOhlc, lkOhlc)
            mkLink(this, fx.fdParam, lkParam)
            let wdt = WDataTdprovide(lkOhlc, lkParam)
            assert.deepEqual(wdt.getKeysParam(), ['ma'])
            assert.deepEqual(await wdt.getTimeSeriesFull(), [
                { type: 'ohlc', key: 'btc', arr: arrBtc },
                { type: 'param', key: 'ma', arr: arrMa },
            ])
            assert.deepEqual(await wdt.getTimeSeries('btc'), arrBtc)
        })

        it('現行正確行為: 目錄連結所指之資料夾不存在時, 列舉報資料夾不存在', async function() {
            let fx = mkFx('q1-dangling')
            let fdGone = path.resolve(fx.root, 'gone')
            let lk = path.resolve(fx.root, 'lk-gone')
            fs.mkdirSync(fdGone)
            mkLink(this, fdGone, lk)
            fs.rmdirSync(fdGone)
            let wdt = WDataTdprovide(fx.fdOhlc, lk)
            assert.equal((await getErr(async() => wdt.getKeysParam())).message, MSG_FD)
            assert.equal((await getErr(() => wdt.getTimeSeries('ma'))).message, MSG_KEY_MISSING)
        })

        it('現行正確行為: 資料夾之實際位置無法取得(無權限)時, 列舉報該錯誤碼而不報參數無效', async function() {
            let fx = mkFx('q1-real')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = await withPatch(fs.realpathSync, 'native', () => (p) => {
                throw mkCodeErr('EPERM', p)
            }, () => withPatch(fs, 'lstatSync', (orig) => function(p, ...args) {
                if (typeof p === 'string' && path.resolve(p) === fx.fdParam) {
                    throw mkCodeErr('EPERM', p)
                }
                return orig.call(this, p, ...args)
            }, () => getErr(async() => wdt.getKeysParam())))
            assert.equal(err.message, 'operation failed (code EPERM)')
        })

        //withRealErr, 執行 fn 期間令 fp 之實際位置以 code 取不到(n 為失敗之次數, 預設每次), lstatSync 照常回報為連結
        let withRealErr = (fp, code, fn, n = Infinity) => {
            return withPatch(fs.realpathSync, 'native', (orig) => (p, ...args) => {
                if (typeof p === 'string' && path.resolve(p) === fp && n > 0) {
                    n--
                    throw mkCodeErr(code, p)
                }
                return orig(p, ...args)
            }, fn)
        }

        for (let code of ['EACCES', 'EPERM']) {

            it(`資料夾為連結而其所指無權限(${code})時, 列舉報取不到並帶該錯誤碼, 不報成資料夾不存在`, async function() {
                let fx = mkFx('q1-deny')
                let lkOhlc = path.resolve(fx.root, 'lk-ohlc')
                let lkParam = path.resolve(fx.root, 'lk-param')
                mkLink(this, fx.fdOhlc, lkOhlc)
                mkLink(this, fx.fdParam, lkParam)
                let errs = [
                    await withRealErr(lkParam, code, () => getErr(async() => WDataTdprovide(fx.fdOhlc, lkParam).getKeysParam())),
                    await withRealErr(lkParam, code, () => getErr(() => WDataTdprovide(fx.fdOhlc, lkParam).getTimeSeriesFull())),
                    await withRealErr(lkOhlc, code, () => getErr(() => WDataTdprovide(lkOhlc, fx.fdParam).getTimeSeriesFull())),
                ]
                for (let err of errs) {
                    assert.equal(err.message, MSG_ACCESS)
                    assert.equal(err.code, code)
                    assert.equal(Object.hasOwn(err, 'key'), false) //對象為資料夾, 不屬任一 key, 沒有此屬性
                    assert.ok(!String(err.stack).includes(fx.root)) //不帶原生訊息內之路徑
                }
            })

        }

        it('資料夾為連結而第一次取不到實際位置、隨即恢復時, 列舉照常', async function() {
            let fx = mkFx('q1-retry')
            let lk = path.resolve(fx.root, 'lk-param')
            mkLink(this, fx.fdParam, lk)
            let keys = await withRealErr(lk, 'EPERM', () => WDataTdprovide(fx.fdOhlc, lk).getKeysParam(), 1)
            assert.deepEqual(keys, ['ma'])
        })

        it('現行正確行為: 互相指向之連結(ELOOP)仍報資料夾不存在', async function() {
            let fx = mkFx('q1-loop')
            let lk = path.resolve(fx.root, 'lk-param')
            mkLink(this, fx.fdParam, lk)
            let err = await withRealErr(lk, 'ELOOP', () => getErr(async() => WDataTdprovide(fx.fdOhlc, lk).getKeysParam()))
            assert.equal(err.message, MSG_FD)
        })

        it('相對路徑於建構時解析: 之後變更工作目錄, 仍讀原資料夾', async function() {
            let fxA = mkFx('q1-cwd-a')
            let fxB = mkFx('q1-cwd-b')
            write(fxB.fdOhlc, 'btc.json', arrOther)
            write(fxB.fdOhlc, 'onlyB.json', arrOther)
            write(fxB.fdParam, 'onlyBParam.json', arrOtherParam)
            let cwd = process.cwd()
            try {
                process.chdir(fxA.root)
                let wdt = WDataTdprovide('./ohlc', './param')
                process.chdir(fxB.root)
                assert.deepEqual(wdt.getKeysParam(), ['ma'])
                assert.equal((await getErr(() => wdt.getTimeSeries('onlyB'))).message, MSG_KEY_MISSING)
                assert.equal((await getErr(() => wdt.getTimeSeries('onlyBParam'))).message, MSG_KEY_MISSING)
                assert.deepEqual(await wdt.getTimeSeries('btc'), arrBtc)
                assert.deepEqual(names(await wdt.getTimeSeriesFull()), ['ohlc:btc', 'param:ma'])
            }
            finally {
                process.chdir(cwd)
            }
        })

    })


    describe('Q2: 讀取與列舉共用同一判定(檔名須完全相同)', function() {

        it('副檔名為大寫之檔不是序列: 不列舉亦不可讀取', async function() {
            let fx = mkFx('q2-ext')
            write(fx.fdParam, 'UP.JSON', arrOtherParam)
            write(fx.fdOhlc, 'UQ.JSON', arrOther)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepEqual(wdt.getKeysParam(), ['ma'])
            for (let k of ['UP', 'up', 'UQ', 'uq']) {
                let err = await getErr(() => wdt.getTimeSeries(k))
                assert.equal(err.message, MSG_KEY_MISSING, k)
                assert.equal(err.key, k)
            }
        })

        it('key 之大小寫與檔名不同者查無, 與 buildGet 系之查詢函數一致', async function() {
            let fx = mkFx('q2-case')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            for (let k of ['BTC', 'Btc', 'MA']) {
                assert.equal((await getErr(() => wdt.getTimeSeries(k))).message, MSG_KEY_MISSING, k)
                assert.equal((await getErr(() => wdt.getTimeSeriesByTimeRange(k, T0, T8))).message, MSG_KEY_MISSING, k)
            }
            let fun = await wdt.buildGetTimeSeriesByTimeRange(T0, T8)
            await assert.rejects(fun('BTC'))
            assert.deepEqual(await wdt.getTimeSeries('btc'), arrBtc)
        })

        it('fdParam 內僅有大小寫不同之檔時, 改讀 fdOhlc 內同名之序列', async function() {
            let fx = mkFx('q2-fallback')
            write(fx.fdParam, 'EQ.JSON', arrOtherParam)
            write(fx.fdOhlc, 'EQ.json', arrOther)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepEqual(await wdt.getTimeSeries('EQ'), arrOther)
        })

        it('現行正確行為: 同主檔名之非 json 檔不使 key 重複列入', async function() {
            let fx = mkFx('q2-same')
            write(fx.fdParam, 'ma.txt', 'text')
            write(fx.fdOhlc, 'btc.csv', 'text')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepEqual(wdt.getKeysParam(), ['ma'])
            assert.deepEqual(names(await wdt.getTimeSeriesFull()), ['ohlc:btc', 'param:ma'])
        })

        for (let fn of ['BTC.JSON', 'Btc.json']) {

            it(`fdParam 內僅有名稱大小寫不同之 ${fn} 且取不到其狀態時, getTimeSeries('btc') 不受其影響`, async function() {
                //不分大小寫之檔案系統上, 以 btc.json 取狀態即取到該檔; 以替身使各平台皆為此情形
                let fx = mkFx('q2-deny')
                write(fx.fdParam, fn, arrOtherParam)
                await withStatErr(path.resolve(fx.fdParam, 'btc.json'), 'EACCES', async() => {
                    let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                    assert.deepEqual(await wdt.getTimeSeries('btc'), arrBtc) //改讀 fdOhlc 內同名者
                    fs.unlinkSync(path.resolve(fx.fdOhlc, 'btc.json'))
                    wdt.clear()
                    let err = await getErr(() => wdt.getTimeSeries('btc'))
                    assert.equal(err.message, MSG_KEY_MISSING)
                    assert.equal(err.key, 'btc')
                })
            })

        }

        it('POSIX 之檔名含反斜線者不是序列: 不切成另一個 key, 不使既有之 key 重複列入', async function() {
            let files = {
                '/tdposix/ohlc/btc.json': JSON.stringify(arrBtc),
                '/tdposix/ohlc/a\\btc.json': JSON.stringify(arrOther),
                '/tdposix/param/a\\ma.json': JSON.stringify(arrOtherParam),
                '/tdposix/param/ma.json': JSON.stringify(arrMa),
                '/tdposix/param/ma.json\\': JSON.stringify(arrOtherParam),
                '/tdposix/param/\\\\srv\\ma.json': JSON.stringify(arrOtherParam),
            }
            await withPosixFs(files, async() => {
                let wdt = WDataTdprovide('/tdposix/ohlc', '/tdposix/param')
                assert.deepEqual(wdt.getKeysParam(), ['ma'])
                assert.deepEqual(await wdt.getTimeSeriesFull(), [
                    { type: 'ohlc', key: 'btc', arr: arrBtc },
                    { type: 'param', key: 'ma', arr: arrMa },
                ])
                assert.deepEqual(await WDataTdprovide('/tdposix/ohlc', '/tdposix/param').getTimeSeries('ma'), arrMa)
            })
        })

    })


    describe('Q3: 取不到檔案狀態', function() {

        for (let code of ['EACCES', 'EPERM', 'EBUSY']) {

            it(`狀態讀取失敗(${code})時拋出固定訊息, 不回傳少列檔案之清單`, async function() {
                let fx = mkFx('q3-fail')
                write(fx.fdParam, 'mb.json', arrOtherParam)
                await withStatErr(path.resolve(fx.fdParam, 'mb.json'), code, async() => {
                    let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                    let errs = [
                        await getErr(async() => wdt.getKeysParam()),
                        await getErr(() => wdt.getTimeSeriesFull()),
                        await getErr(() => wdt.getTimeSeries('mb')),
                    ]
                    for (let err of errs) {
                        assert.equal(err.message, MSG_ACCESS)
                        assert.equal(err.key, 'mb')
                        assert.equal(err.code, code)
                        assert.ok(!String(err.stack).includes(fx.root)) //不帶原生訊息內之路徑
                    }
                    assert.deepEqual(await wdt.getTimeSeries('ma'), arrMa) //其他序列照常讀取
                })
            })

        }

        it('fdOhlc 之檔狀態讀取失敗時 getTimeSeriesFull 亦 reject', async function() {
            let fx = mkFx('q3-ohlc')
            await withStatErr(path.resolve(fx.fdOhlc, 'btc.json'), 'EACCES', async() => {
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let err = await getErr(() => wdt.getTimeSeriesFull())
                assert.equal(err.message, MSG_ACCESS)
                assert.equal(err.key, 'btc')
            })
        })

        it('fdParam 之檔狀態讀取失敗時, getTimeSeries 不改用 fdOhlc 之同名序列', async function() {
            let fx = mkFx('q3-dup')
            write(fx.fdParam, 'btc.json', arrOtherParam)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            await withStatErr(path.resolve(fx.fdParam, 'btc.json'), 'EACCES', async() => {
                assert.equal((await getErr(() => wdt.getTimeSeries('btc'))).message, MSG_ACCESS)
            })
            assert.deepEqual(await wdt.getTimeSeries('btc'), arrOtherParam) //狀態恢復後可讀, 失敗不留於快取
        })

        for (let code of ['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG']) {

            it(`現行正確行為: 不存在(${code})者不是序列, 列舉略過而不拋錯, 讀取報查無`, async function() {
                let fx = mkFx('q3-none')
                let fp = path.resolve(fx.fdParam, 'mb.json')
                write(fx.fdParam, 'mb.json', arrOtherParam)
                await withLinkStat(fp, () => withStatErr(fp, code, async() => {
                    let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                    assert.deepEqual(wdt.getKeysParam(), ['ma'])
                    assert.deepEqual(names(await wdt.getTimeSeriesFull()), ['ohlc:btc', 'param:ma'])
                    assert.equal((await getErr(() => wdt.getTimeSeries('mb'))).message, MSG_KEY_MISSING)
                }))
            })

        }

        it('現行正確行為: 非序列檔之狀態讀取失敗不影響列舉', function() {
            let fx = mkFx('q3-other')
            write(fx.fdParam, 'note.txt', 'text')
            return withStatErr(path.resolve(fx.fdParam, 'note.txt'), 'EACCES', async() => {
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                assert.deepEqual(wdt.getKeysParam(), ['ma'])
            })
        })

        it('資料夾內容讀不到而無法核對檔名時, getTimeSeries 拋出固定訊息', async function() {
            let fx = mkFx('q3-readdir')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let err = await withPatch(fs, 'readdirSync', (orig) => function(p, ...args) {
                if (typeof p === 'string' && path.resolve(p) === fx.fdParam) {
                    throw mkCodeErr('EACCES', p)
                }
                return orig.call(this, p, ...args)
            }, () => getErr(() => wdt.getTimeSeries('ma')))
            assert.equal(err.message, MSG_ACCESS)
            assert.equal(err.key, 'ma')
            assert.equal(err.code, 'EACCES')
        })

    })


    describe('Q4: 序列檔之各元素', function() {

        let bads = [
            ['首筆為 null', [null, { time: T4, Close: 1.1 }, { time: T8, Close: 1.2 }]],
            ['中間為 null', [{ time: T0, Close: 2.1 }, null, { time: T8, Close: 2.2 }]],
            ['末筆為 null', [{ time: T0, Close: 3.1 }, { time: T8, Close: 3.2 }, null]],
            ['末筆未含 time', [{ time: T0, Close: 4.1 }, { time: T8, Close: 4.2 }, { Close: 4.3 }]],
            ['time 為空字串', [{ time: T0, Close: 5.1 }, { time: '', Close: 5.2 }]],
            ['time 為數字', [{ time: T0, Close: 6.1 }, { time: 1577836800, Close: 6.2 }]],
            ['元素為字串', [{ time: T0, Close: 7.1 }, T8]],
        ]

        bads.forEach(([label, arr]) => {

            it(`${label}時, 各函數以固定訊息報無有效資料(err.key), 不拋原生錯誤`, async function() {
                let fx = mkFx('q4-bad')
                write(fx.fdOhlc, 'bad.json', arr)
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let funs = [
                    () => wdt.getTimeSeries('bad'),
                    () => wdt.getTimeSeriesByTimeRange('bad', T0, T8),
                    () => wdt.getTimeSeriesFull(),
                    () => wdt.getTimeSeriesFullByTimeRange(T0, T0),
                    () => wdt.buildGetTimeSeriesByTimeRange(T0, T0),
                    () => wdt.buildGetTimeValueByTimeRange(T0, T0),
                ]
                for (let fun of funs) {
                    let err = await getErr(fun)
                    assert.equal(err.message, MSG_NO_DATA)
                    assert.equal(err.key, 'bad')
                }
                assert.deepEqual(await wdt.getTimeSeries('btc'), arrBtc)
            })

        })

        it('現行正確行為: 不檢查 time 之格式, 非秒時間之字串照原樣回傳', async function() {
            let fx = mkFx('q4-day')
            let arr = [{ time: '2020-01-01', v: 8.1 }, { time: '2020-01-02', v: 8.2 }]
            write(fx.fdOhlc, 'day.json', arr)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepEqual(await wdt.getTimeSeries('day'), arr)
        })

    })


    describe('Q5: 單點查詢之 key 與 time 不混用', function() {

        it('time 含他序列名稱之後段時查無, 不回傳他序列之資料', async function() {
            let fx = mkFx('q5-mix')
            write(fx.fdParam, 'btc_ma.json', arrOtherParam)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let fun = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            let time = `ma_${T4}`
            let err = await getErr(() => fun('btc', time))
            assert.equal(err.message, MSG_VALUE)
            assert.equal(err.key, 'btc')
            assert.equal(err.time, time)
            assert.deepEqual(await fun('btc', T4), arrBtc[1])
            assert.deepEqual(await fun('btc_ma', T4), arrOtherParam[0])
        })

        it('time 非字串時查無, 不轉為字串使用', async function() {
            let fx = mkFx('q5-type')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let fun = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            for (let time of [[T4], undefined, null, 5]) {
                assert.equal((await getErr(() => fun('btc', time))).message, MSG_VALUE)
            }
        })

    })


    describe('Q6: 同一查詢回傳同一參照, clear 後重新讀檔', function() {

        it('同時呼叫 getTimeSeriesFull 得同一參照, 且各資料夾只列舉一次', async function() {
            let fx = mkFx('q6-full')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let ns = { ohlc: 0, param: 0 }
            let [r1, r2] = await withPatch(fs, 'readdirSync', (orig) => function(p, ...args) {
                let k = path.basename(String(p))
                if (k in ns) {
                    ns[k]++
                }
                return orig.call(this, p, ...args)
            }, () => Promise.all([wdt.getTimeSeriesFull(), wdt.getTimeSeriesFull()]))
            assert.ok(r1 === r2)
            assert.ok(await wdt.getTimeSeriesFull() === r1)
            assert.deepEqual(ns, { ohlc: 1, param: 1 })
        })

        it('同時以同一範圍呼叫 getTimeSeriesFullByTimeRange 得同一參照, 不同範圍各自一份', async function() {
            let fx = mkFx('q6-range')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let [v1, v2, v3] = await Promise.all([
                wdt.getTimeSeriesFullByTimeRange(T0, T8),
                wdt.getTimeSeriesFullByTimeRange(T0, T8),
                wdt.getTimeSeriesFullByTimeRange(T4, T8),
            ])
            assert.ok(v1 === v2)
            assert.ok(v1 !== v3)
            assert.ok(await wdt.getTimeSeriesFullByTimeRange(T0, T8) === v1)
            assert.deepEqual(v1, [{ key: 'btc', arr: arrBtc }, { key: 'ma', arr: arrMa }])
        })

        it('clear 後各函數皆重新讀檔; 未呼叫 clear 時維持已快取之結果', async function() {
            let fx = mkFx('q6-clear')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let read = async() => {
                return {
                    btc: await wdt.getTimeSeries('btc'),
                    ma: await wdt.getTimeSeries('ma'),
                    full: await wdt.getTimeSeriesFull(),
                    range: await wdt.getTimeSeriesFullByTimeRange(T0, T8),
                }
            }
            let r1 = await read()
            write(fx.fdOhlc, 'btc.json', arrOther)
            write(fx.fdParam, 'ma.json', arrOtherParam)
            assert.deepEqual(await read(), r1) //已快取, 改檔不影響
            assert.equal(wdt.clear(), undefined)
            let r2 = await read()
            assert.deepEqual(r2, {
                btc: arrOther,
                ma: arrOtherParam,
                full: [{ type: 'ohlc', key: 'btc', arr: arrOther }, { type: 'param', key: 'ma', arr: arrOtherParam }],
                range: [{ key: 'btc', arr: arrOther }, { key: 'ma', arr: arrOtherParam }],
            })
            assert.deepEqual(r1.btc, arrBtc) //先前已取得之結果不受影響
            assert.ok(await wdt.getTimeSeriesFull() === r2.full) //之後照常快取
        })

        it('clear 後重新判定同名序列所屬之資料夾; clear 前已建立之查詢函數照常使用', async function() {
            let fx = mkFx('q6-resolve')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            wdt.clear() //尚無快取時亦可呼叫
            let fun = await wdt.buildGetTimeValueByTimeRange(T0, T8)
            assert.deepEqual(await wdt.getTimeSeries('btc'), arrBtc)
            write(fx.fdParam, 'btc.json', arrOtherParam)
            wdt.clear()
            assert.deepEqual(await wdt.getTimeSeries('btc'), arrOtherParam)
            assert.deepEqual(await fun('btc', T4), arrBtc[1])
        })

        it('兩資料夾皆無序列時亦快取: 同一參照、各資料夾只列舉一次, clear 後才重新列舉', async function() {
            let fx = mkFx('q6-empty')
            fs.unlinkSync(path.resolve(fx.fdOhlc, 'btc.json'))
            fs.unlinkSync(path.resolve(fx.fdParam, 'ma.json'))
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let { r, ns } = await withCount(fx, async() => {
                let [r1, r2] = await Promise.all([wdt.getTimeSeriesFull(), wdt.getTimeSeriesFull()])
                assert.deepEqual(await wdt.getTimeSeriesFullByTimeRange(T0, T8), [])
                write(fx.fdOhlc, 'btc.json', arrBtc)
                return [r1, r2, await wdt.getTimeSeriesFull()]
            })
            assert.deepEqual(r[0], [])
            assert.ok(r[0] === r[1])
            assert.ok(r[0] === r[2]) //與有序列時相同: 未呼叫 clear 即維持已快取之結果
            assert.deepEqual(ns, { ohlc: 1, param: 1 })
            wdt.clear()
            assert.deepEqual(names(await wdt.getTimeSeriesFull()), ['ohlc:btc'])
        })

    })


    describe('Q8: 逐一查詢各 key 時共用一次列舉', function() {

        //mkFxMany, 夾具另含 fdOhlc 內之 s0~s9 與 fdParam 內之 t0~t9; 兩資料夾之修改時間設為過去, 使其後之增刪改名必改變修改時間
        let N = 10
        let old = new Date('2020-01-01T00:00:00Z')
        let setOld = (fx) => {
            fs.utimesSync(fx.fdOhlc, old, old)
            fs.utimesSync(fx.fdParam, old, old)
        }
        let mkFxMany = (name) => {
            let fx = mkFx(name)
            for (let i = 0; i < N; i++) {
                write(fx.fdOhlc, `s${i}.json`, [{ time: T0, Close: 700.1 + i }])
                write(fx.fdParam, `t${i}.json`, [{ time: T4, param: 800.1 + i }])
            }
            setOld(fx)
            return fx
        }

        it('資料夾未變動時, 查詢各 key 不因 key 數而重複列舉; clear 後重新列舉一次', async function() {
            let fx = mkFxMany('q8-share')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let read = async() => {
                let vs = []
                for (let i = 0; i < N; i++) {
                    vs.push((await wdt.getTimeSeries(`s${i}`))[0].Close, (await wdt.getTimeSeries(`t${i}`))[0].param)
                }
                return vs
            }
            let expect = []
            for (let i = 0; i < N; i++) {
                expect.push(700.1 + i, 800.1 + i)
            }
            let c1 = await withCount(fx, read)
            assert.deepEqual(c1.r, expect)
            assert.deepEqual(c1.ns, { ohlc: 1, param: 1 })
            wdt.clear()
            let c2 = await withCount(fx, read)
            assert.deepEqual(c2.r, expect)
            assert.deepEqual(c2.ns, { ohlc: 1, param: 1 })
        })

        it('現行正確行為: 列舉後新增之檔不必呼叫 clear 即可查得(資料夾之修改時間未變者亦同)', async function() {
            let fx = mkFxMany('q8-add')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            await wdt.getTimeSeries('s0')
            await wdt.getTimeSeries('t0')
            assert.equal((await getErr(() => wdt.getTimeSeries('newO'))).message, MSG_KEY_MISSING)
            let getMtimes = () => [fx.fdOhlc, fx.fdParam].map((fd) => fs.statSync(fd).mtimeMs)
            //修改時間之解析度較粗之檔案系統: 新增後與上列列舉時相同. 須先於修改時間改變者測: 後者會重新列舉, 其後再設回過去即成為已改變
            let ms = getMtimes()
            write(fx.fdOhlc, 'newO.json', arrOther)
            write(fx.fdParam, 'newP.json', arrOtherParam)
            setOld(fx)
            assert.deepEqual(getMtimes(), ms)
            assert.deepEqual(await wdt.getTimeSeries('newO'), arrOther)
            assert.deepEqual(await wdt.getTimeSeries('newP'), arrOtherParam)
            //修改時間改變者
            write(fx.fdOhlc, 'newO2.json', arrOther)
            write(fx.fdParam, 'newP2.json', arrOtherParam)
            assert.notDeepEqual(getMtimes(), ms)
            assert.deepEqual(await wdt.getTimeSeries('newO2'), arrOther)
            assert.deepEqual(await wdt.getTimeSeries('newP2'), arrOtherParam)
        })

        //區分大小寫之檔案系統上, 改名前之名稱已取不到檔案狀態而不核對檔名, 故本案只於不分大小寫者(Windows、macOS)驗得到修改時間之條件
        it('現行正確行為: 列舉後改名(只改大小寫)或刪除之檔, 依現況判定', async function() {
            let fx = mkFxMany('q8-rename')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            await wdt.getTimeSeries('s0')
            fs.renameSync(path.resolve(fx.fdOhlc, 's1.json'), path.resolve(fx.fdOhlc, 'S1.json'))
            fs.unlinkSync(path.resolve(fx.fdOhlc, 's2.json'))
            assert.equal((await getErr(() => wdt.getTimeSeries('s1'))).message, MSG_KEY_MISSING)
            assert.equal((await wdt.getTimeSeries('S1'))[0].Close, 701.1)
            assert.equal((await getErr(() => wdt.getTimeSeries('s2'))).message, MSG_KEY_MISSING)
        })

        it('現行正確行為: fdParam 讀不到內容而其內無該檔時, 仍查得 fdOhlc 之序列', async function() {
            let fx = mkFxMany('q8-param')
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            let arr = await withPatch(fs, 'readdirSync', (orig) => function(p, ...args) {
                if (p === fx.fdParam) {
                    throw mkCodeErr('EACCES', p)
                }
                return orig.call(this, p, ...args)
            }, () => wdt.getTimeSeries('s3'))
            assert.equal(arr[0].Close, 703.1)
        })

    })


    describe('Q9: 資料之起訖由序列取得', function() {

        //mkFxOnly, 夾具只含所給之序列
        let mkFxOnly = (name, ohlc, param) => {
            let fx = mkFx(name)
            fs.unlinkSync(path.resolve(fx.fdOhlc, 'btc.json'))
            fs.unlinkSync(path.resolve(fx.fdParam, 'ma.json'))
            for (let [k, times] of Object.entries(ohlc)) {
                write(fx.fdOhlc, `${k}.json`, times.map((time, i) => ({ time, Close: 900.1 + i })))
            }
            for (let [k, times] of Object.entries(param)) {
                write(fx.fdParam, `${k}.json`, times.map((time, i) => ({ time, param: 950.1 + i })))
            }
            return WDataTdprovide(fx.fdOhlc, fx.fdParam)
        }
        let counts = (vst) => vst.map((v) => `${v.key}:${v.arr.length}`)
        let FIRST = '0001-01-01T00:00:00'
        let LAST = '9999-12-31T23:59:59'

        it('1000 年以前之資料可依其起始時間查詢, 早於其起始時間者照常拒收', async function() {
            let wdt = mkFxOnly('q9-early', { a: ['0500-01-01T00:00:00', '0500-01-02T00:00:00'] }, {})
            assert.deepEqual(counts(await wdt.getTimeSeriesFullByTimeRange('0500-01-01T00:00:00', '0500-01-02T00:00:00')), ['a:2'])
            let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange('0499-12-31T23:59:59', '0500-01-02T00:00:00'))
            assert.equal(err.message, 'invalid timeStart: must be >= timeStartData')
            assert.equal(err.timeStartData, '0500-01-01T00:00:00')
        })

        it('9999-01-01 以後之資料可依其結束時間查詢, 晚於其結束時間者照常拒收', async function() {
            let wdt = mkFxOnly('q9-late', { a: ['9999-06-01T00:00:00', '9999-06-02T00:00:00'] }, {})
            assert.deepEqual(counts(await wdt.getTimeSeriesFullByTimeRange('9999-06-01T00:00:00', '9999-06-02T00:00:00')), ['a:2'])
            let err = await getErr(() => wdt.getTimeSeriesFullByTimeRange('9999-06-01T00:00:00', '9999-06-02T00:00:01'))
            assert.equal(err.message, 'invalid timeEnd: must be <= timeEndData')
            assert.equal(err.timeEndData, '9999-06-02T00:00:00')
        })

        it('無 ohlc 序列時不限起始(只有 ohlc 能判斷起始), 結束仍由 param 序列判斷', async function() {
            let wdt = mkFxOnly('q9-param', {}, { p: [T0, T4] })
            assert.deepEqual(counts(await wdt.getTimeSeriesFullByTimeRange(FIRST, T4)), ['p:2'])
            assert.equal((await getErr(() => wdt.getTimeSeriesFullByTimeRange(FIRST, T8))).timeEndData, T4)
        })

        it('無任何序列時起訖皆不限, 回傳空陣列', async function() {
            let wdt = mkFxOnly('q9-none', {}, {})
            assert.deepEqual(await wdt.getTimeSeriesFullByTimeRange(FIRST, LAST), [])
        })

        //序列依檔名列舉, 故以名稱次序安排最晚起始、最早結束者位於首、中、末
        for (let [label, ks] of [['首', ['a', 'b', 'c']], ['中', ['b', 'a', 'c']], ['末', ['c', 'a', 'b']]]) {

            it(`現行正確行為: 起始取各 ohlc 序列首筆之最晚者(param 不計), 結束取全部序列末筆之最早者; 該序列列於${label}時結果相同`, async function() {
                let [k1, k2, k3] = ks
                let wdt = mkFxOnly('q9-order', {
                    [k1]: ['2020-01-03T00:00:00', '2020-01-07T00:00:00'],
                    [k2]: ['2020-01-01T00:00:00', '2020-01-09T00:00:00'],
                    [k3]: ['2020-01-02T00:00:00', '2020-01-08T00:00:00'],
                }, { p: ['2020-01-05T00:00:00', '2020-01-08T12:00:00'] })
                await wdt.getTimeSeriesFullByTimeRange('2020-01-03T00:00:00', '2020-01-07T00:00:00')
                assert.equal((await getErr(() => wdt.getTimeSeriesFullByTimeRange('2020-01-02T23:59:59', '2020-01-07T00:00:00'))).timeStartData, '2020-01-03T00:00:00')
                assert.equal((await getErr(() => wdt.getTimeSeriesFullByTimeRange('2020-01-03T00:00:00', '2020-01-07T00:00:01'))).timeEndData, '2020-01-07T00:00:00')
            })

        }

    })


    describe('Q7: key 之檔名規則不依執行平台', function() {

        //Windows 不允許或會改指他檔之名稱(尾端點或空白、保留裝置名、冒號等), 各平台一律拒收
        let keys = ['a.', 'a ', 'con', 'CON', 'nul.x', 'com1', 'a:b', 'a<b', 'a?b', 'a*b', 'a|b', 'a"b', 'a\u0001b']

        for (let platform of ['win32', 'linux']) {

            it(`執行平台為 ${platform} 時, 不能作為 Windows 檔名之 key 以固定訊息拒收`, async function() {
                let fx = mkFx('q7-key')
                let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
                let desc = Object.getOwnPropertyDescriptor(process, 'platform')
                let msgs = []
                Object.defineProperty(process, 'platform', { ...desc, value: platform })
                try {
                    for (let k of keys) {
                        msgs.push((await getErr(() => wdt.getTimeSeries(k))).message)
                    }
                }
                finally {
                    Object.defineProperty(process, 'platform', desc)
                }
                assert.deepEqual(msgs, keys.map(() => MSG_KEY_FORMAT))
            })

        }

        it('主檔名不合之檔不列舉(列舉與讀取一致)', async function() {
            let fx = mkFx('q7-list')
            write(fx.fdParam, 'a .json', arrOtherParam)
            write(fx.fdParam, 'b..json', arrOtherParam)
            write(fx.fdOhlc, 'c .json', arrOther)
            let wdt = WDataTdprovide(fx.fdOhlc, fx.fdParam)
            assert.deepEqual(wdt.getKeysParam(), ['ma'])
            assert.deepEqual(names(await wdt.getTimeSeriesFull()), ['ohlc:btc', 'param:ma'])
        })

    })

})
