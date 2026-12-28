# 經驗(experience)

> 執行時之累積經驗,留給後續嘗試、執行、判斷.最新在前.

## 2026-12-28 檔案存取與快取之修正(td1731;R-02、R-04～R-06、R-08～R-11)

- **`fsIsFile` 分不出「不存在」與「讀不到狀態」**:兩者皆回 `false`,用於列舉即成少列一檔而不報錯.改以 `fs.statSync` 自行分類:`ENOENT`、`ENOTDIR`、`ELOOP`、`ENAMETOOLONG` 為不存在,其餘拋錯.
- **`fsTreeFolder` 不跟進「本身為連結之資料夾」**:須先以 `fsRealPath` 取實際位置再列舉;`fsRealPath` 對不存在之資料夾回非字串,故保留原路徑,使其後之錯誤訊息與改前相同.
- **不分大小寫之檔案系統上,`a.JSON` 以 `a.json` 開得到**:「副檔名須為 `json`」只在列舉端判斷時,讀取端仍讀得到不被列舉之檔.狀態函數回答不了真實檔名,須以 `fs.readdirSync(夾).includes(檔名)` 核對完全相同之檔名.每次查無快取者才列一次目錄,實測 500 檔 0.3 毫秒、3,000 檔 2.3 毫秒.
- **替身須與真實一致**:只換 `fs.statSync` 使其回 `ENOENT` 而 `lstatSync` 仍回一般檔案,會觸發 wsemi 列舉之完整性核對而先拋錯,紅在夾具而不是被測行為.模擬「連結之目標不存在」須兩者一起換(`withLinkStat`).
- **同時呼叫重複列舉之根因是函數內之 `await`**:把已全為同步之讀檔包在 `pmSeries` 內,查快取與寫快取之間即有空檔.改為同步函數就沒有空檔,不必另存進行中之 Promise.
- **帳本所稱之測試涵蓋須逐項對照夾具**:R-06 稱已測時差、毫秒、不存在之日期而 `bad` 陣列沒有;R-05 稱移除副檔名判斷必轉紅,在分大小寫之檔案系統上該夾具(`UP.JSON`)因檔案不存在而本來就查無.判斷「移除 X 必轉紅」之夾具,須在各平台都只被 X 攔下(改用同主檔名之非 `json` 檔).
- **對拍之資料來源**:有效輸入之對拍以自造夾具與下游測試所產之序列資料夾進行,植入一個差異須得 1 處不同才採信 0.

## 2026-12-22 輸入檢查與錯誤訊息整理(td999;R-02～R-08)

- **修前紅與釘住分列**:對改前 src 跑最終測試,147 案中 118 轉紅、29 綠.綠者 = 既有 13 案＋`Level` 1 案＋15 個標「現行正確行為」之釘住案(釘住案於修正前即綠,證明修正沒動到它);初稿中一個釘住案(同名序列時 `buildGetTimeSeriesByTimeRange` 之 `fun(同名)` 回傳 param 者)修前反而紅,原因是修前 P2 缺陷使資料起始時間 `ts` 位移而範圍 `(T0, T4)` 被拒——釘住案之範圍須避開被修缺陷之副作用(改 `(T4, T8)`).`Level` 之 `getKeysParam` 案因新增 `deepStrictEqual(['btc_ma'])` 而修前紅(修前列出子資料夾名 `sub`,屬 P4).標「現行正確行為」而修前紅者,先查是否被別項缺陷牽連,再決定改夾具或改標.
- **本機無法建檔案符號連結**(`EPERM`,僅 junction 可建):以暫時覆寫共享 `fs` 物件之 `lstatSync`／`statSync` 模擬(`withFakeLink`;測前確認 wsemi 之 `fsTreeFolder`、`fsIsFile`、`fsReadJson` 確由該物件取 stat,測後還原).`fsIsFile(fp)` 預設不跟進連結,須 `{ followLink: true }` 才把指向一般檔案之連結算一般檔案.
- **Windows 檔案系統不分大小寫**:無法同時建 `A.JSON` 與 `a.json`,大寫副檔名之案只能單檔測;`.JSON` 經 `getFileNameExt` 為 `JSON`(不轉小寫),故大小寫敏感之判斷於不分大小寫之系統上,讀檔路徑固定為 `${key}.json` 而大寫副檔名之檔本就讀不到.〔2026-12-28 更正:末句不成立.不分大小寫之系統上 `${key}.json` 開得到 `KEY.JSON`,已改以完全相同之檔名核對,見 td1731〕
- **`isFileName` 之邊界**(wsemi 1.9.121):擋空字串、`.`、`..`、`/`、`\`、NUL、孤立代理字元,Windows 另擋 `: < > " | ? *` 與控制字元;不擋結尾點與空白、保留裝置名(`nul.json`、`con.json` 於此被當一般檔名,`fsIsFile` 為 false 而查無,無害);**接受有限數字與 BigInt**(轉字串),與輸入檢測規格對檔案路徑類參數只收原始字串不一致,已列待裁示.
- **mutcheck 首評 10 存活,兩類根因**:①`type === 'param' ? kpParam : kpOhlc`、`getFp`、`getKeysJson` 以三元運算子把「非 param」預設為 ohlc,`type` 傳 `undefined` 或判斷反轉時行為等價(6 個變異)——改成 `Map` 查表,`type` 傳錯即 `TypeError`,變異被殺;②`levelLimit` 之 4 個變異存活:R-05 之讀檔路徑判斷(`${fd}/${key}.json` 須為一般檔案)已把子層不同名之檔濾掉,窮舉看不出差別——兩道互為備援之檢查,各自須有只被自己攔下之案:補「子層與第 1 層同名」之夾具(`sub/btc.json`、`sub/btc_ma.json`),窮舉時 key 重複而被 `deepStrictEqual` 抓到.另 `get(r, 'success', null)` 之預設值 `null` 對 `isearr` 與 `undefined` 等價,去掉預設值消除該站點.二評(最終碼)166/166 被殺.
- **改訊息前先掃下游之比對形**:下游測試有以 `/timeEndData/` 比對訊息者,亦有以訊息回顯之 `timeStart[…]`／`timeEnd[…]` 值為「預設起訖時間」之觀察點者.訊息改為不回顯值後,後者必轉紅(錯誤物件屬性 `err.timeStart`／`err.timeEnd` 為其替代);前者以保留名稱字樣(`invalid timeEnd: must be <= timeEndData`)維持可比對.措辭參照 wsemi 之 `must be <= vend` 形式.
- **對拍(改前 src 對改後 src)**:改前 src 於呼叫 `getTimeSeries` 查無時以 `console.log` 輸出路徑,對拍腳本之 stdout 會被灌滿,須導檔或只看彙總列.錯誤只比 `ok` 旗標與類別(訊息本來就改).分類表:P5(起訖時間未給)、各夾具預期之函數(P4 子資料夾與非序列檔、P2 同名序列)、非預期;非預期須為 0.
- **mocha JSON 報告**:`--reporter json --reporter-option output=<檔>` 可用;離開碼等於失敗案數(上限 255),修前紅之跑法(以改前 src 之鏡像為 cwd,裸名匯入向上解析至 repo 之 `node_modules`)離開碼非 0 屬預期.

## 2026-11-26 wsemi 1.9.80 列舉函數第 2 參數改為 opt(R-01)

- **既有測試分不出第 1 層與窮舉**:`test/unit-WDataTdprovide.test.mjs` 之夾具皆平放,改成窮舉照綠.另立 `unit-WDataTdprovideLevel`,於 `fdOhlc`、`fdParam` 下放 `sub/`、`sub/deeper/` 內之合法 `.json`(各檔名互異)。
- **兩站點各由一案守住**:`getKeysParam`(114 站)看回傳之 key 清單;`getTimeSeriesFull`(200 站,`getVfpsJson` 為 `fdOhlc`、`fdParam` 共用)於窮舉時,子層 `.json` 之 key 於 `${fd}/${key}.json` 找不到而 `invalid key[...]` reject,故以回傳全等於第 1 層之兩序列斷言。兩站各自變異時只使對應之一案轉紅(passing 1／failing 1),證明站點級鑑別力。
- **修前紅形狀**:升 wsemi 1.9.80 後尚未改 src 時,省略第 2 參數為窮舉:第一案紅於「nested file nestedP must not be listed」,第二案紅於 `Error: invalid key[deepO]`。
- **變異驗證**(鏡像根 `tmp/<案名>/mirror/{src,test}`,只複製檔案,裸名匯入向上解析至 repo 根 `node_modules`;腳本於鏡像注入後以 `quiet-run --lock --cwd <鏡像根>` 跑 mocha):兩站各自:對照(原碼)綠;改回舊式數字、省略、`{ levelLimit: 2 }`、`{ levelLimit: null }`、`{}`、`{ levelLimit: 0 }` 共 6 項皆轉紅。
- **字元級差異核對**:於 `getVfpsJson` 內新增一行註解後,`git diff --word-diff` 會把 `let vfps` 前之縮排列為 `{+ +}`,是新增註解行造成之對齊,非吃掉空白;確認 `let vfps` 之縮排仍為 12 格。
