# <img src="icon128.png" width="36" align="absmiddle" alt="" /> 提瓦特日常

中文 | [English](README.en.md)

《原神》的 Chrome 擴充功能，可以查看即時便箋、每日簽到、自動尋找和兌換兌換碼，也能查詢玩家公開的資料。使用你瀏覽器現有的登入狀態，不需要在擴充功能中輸入帳號密碼。

僅支援國際服（HoYoverse 帳號），不支援中國大陸伺服器。

> [!IMPORTANT]
> 這是玩家自製的非官方工具，與 HoYoverse 無關，也未獲其認可。自動簽到、自動兌換和匯出角色資料是否符合服務條款由官方認定，使用前請自行評估帳號風險。

## 畫面

| 便箋 | 活動 | 簽到 |
|:---:|:---:|:---:|
| <img src="docs/notes.png" width="260" alt="便箋分頁：原粹樹脂、洞天寶錢、參數質變儀、每日委託、週本減半與探索派遣" /> | <img src="docs/events.png" width="260" alt="活動頁：魔神任務、礪行修遠、限時活動與祝聖移湧等項目的進度和剩餘時間，分成未完成和已完成" /> | <img src="docs/checkin.png" width="260" alt="簽到分頁：今天的簽到狀態與獎勵、自動簽到開關、簽到紀錄與立即簽到按鈕" /> |

| 兌換 | 兌換紀錄 |
|:---:|:---:|
| <img src="docs/redeem.png" width="260" alt="兌換分頁：下次檢查倒數、自動兌換開關、手動輸入欄、兌換紀錄與立即檢查新碼按鈕" /> | <img src="docs/history.png" width="260" alt="兌換紀錄：目前角色每組兌換碼的結果與獲得的物品" /> |

| 玩家 | 玩家資料 |
|:---:|:---:|
| <img src="docs/players.png" width="260" alt="玩家分頁：輸入 UID 的查詢欄、自己的角色，以及收藏的玩家與備註" /> | <img src="docs/player.png" width="260" alt="自己的玩家資料：等級、成就、深境螺旋、真境劇詩、幽境危戰、展示角色與匯出角色資料按鈕" /> |

## 功能

- **即時便箋**：顯示原粹樹脂、洞天寶錢、參數質變儀、每日委託、週本減半和探索派遣
- **活動**：顯示魔神任務、礪行修遠、幻想真境劇詩、危戰勛望、淵月螺旋、幽境危戰和祝聖移湧的進度與剩餘時間，以及有原石獎勵的限時活動
- **每日簽到**：一鍵簽到或自動簽到，並可查看官方的簽到紀錄
- **兌換碼**：自動尋找並兌換新的碼，也可以手動貼上，並記錄每組碼的結果和獎勵
- **玩家查詢**：輸入 UID，查看玩家公開的等級、成就、深境螺旋、真境劇詩、幽境危戰和展示角色
- **收藏玩家**：最多 30 位，可以加備註和拖曳排序
- **匯出角色資料**：把自己所有角色的等級、命座、天賦、武器、面板數值和聖遺物存成 CSV，可以用 Excel 開啟
- **通知**：簽到、兌換成功或需要你處理時提醒，可以調整或關閉
- **多帳號與多角色**：可以切換帳號和角色，並記住每個帳號上次選的角色
- **介面**：中文／English、亮／暗模式，UID 預設隱藏

自動簽到和自動兌換預設關閉。

## 安裝

需要 Chrome 123 以上版本。

1. 到 [Releases](https://github.com/YangMak/teyvat-daily/releases/latest) 下載 `teyvat-daily-v版本號.zip`，並解壓縮。
2. 在 Chrome 開啟 `chrome://extensions`，打開右上角的「開發人員模式」。
3. 按「載入未封裝項目」，選擇含有 `manifest.json` 的資料夾。

請保留該資料夾，刪除後擴充功能就無法使用。

## 使用方式

### 登入

便箋和簽到使用 HoYoLAB，兌換使用官方兌換頁。兩邊是同一個 HoYoverse 帳號，但要分開登入。

1. 點擴充功能圖示，上方會顯示「簽到」和「兌換」的登入狀態。
2. 點「尚未登入」會開啟對應的官方頁面，登入後重新打開擴充功能。
3. 選擇角色。這是便箋顯示的角色，也是自動兌換的對象。

登入過期或需要人機驗證時，工具列圖示會出現紅色的「!」，對應的分頁也會有紅點。

自動簽到或自動兌換成功後，對應的分頁會有黃點，紀錄按鈕上會顯示「New!」。切到分頁後黃點消失，打開紀錄後「New!」消失。

### 便箋

打開擴充功能時會查詢一次，5 分鐘內重複打開會沿用上次的結果，按「重新整理」可以立即更新。要先在 HoYoLAB 的戰績設定開啟即時便箋。

按「活動」可以查看進行中的活動，分成「未完成」和「已完成」，依結束時間排列，結束後不再顯示。「已完成」平常是收起的，按一下可以展開，會記住你的選擇。

限時活動只顯示可以獲得的原石總數，官方沒有提供進度，所以會一直放在「未完成」。幽境危戰有通關紀錄就算完成。

有新的一期或新的魔神任務時，按鈕上會顯示「New!」，打開後消失。為了知道有沒有新活動，打開擴充功能時每個角色一天最多查詢一次，有活動結束或切換語言後會再查一次，不會在背景查詢。

### 簽到

按「立即簽到」，或打開「自動簽到」。簽到是整個帳號一天一次，不分伺服器。

官方要求人機驗證時，擴充功能會停下來，按鈕會變成「前往 HoYoLAB 簽到」。簽完後重新打開擴充功能，提示就會消失。

<details>
<summary><b>自動簽到如何運作</b></summary>

1. 每天 00:01 到 00:02（UTC+8）之間，以及每次開啟 Chrome 時，查詢今天是否已簽到。
2. 還沒簽到才送出，並重新查詢，確認官方有記錄。
3. 連線失敗時 5 分鐘後重試，間隔會逐漸拉長到最多 3 小時。當天持續失敗約 2.5 小時後會提醒你手動簽到，一天最多一次。
4. 官方要求人機驗證時，當天不再送出。
5. 登入過期時會提醒你。重新登入後打開擴充功能，就會立刻補簽。

</details>

### 兌換

- **自動**：打開「自動兌換」，擴充功能會立刻檢查並兌換新的碼，之後每 3 小時及每次開啟 Chrome 時自動執行。
- **手動**：按「立即檢查新碼」兌換目前所有新的碼，也可以貼上兌換碼或官方兌換網址。

已兌換、過期或無效的碼會記住，不再重試。

簽到和兌換的獎勵都會寄到遊戲內信箱：

<img src="docs/mailbox.jpg" width="320" alt="遊戲內信箱收到兌換碼獎勵" />

<details>
<summary><b>自動兌換如何運作</b></summary>

1. 從兩個兌換碼 API 取得清單，合併並去除重複。其中一個無法連線時，會使用另一個。
2. 排除這個角色已處理過的碼。
3. 逐一兌換，每組間隔 6 秒，每次最多 20 組。沒試過的碼優先，上次沒有確定結果的排在後面。
4. 記錄結果。碼尚未生效或冒險等階不足時，會繼續試下一組。遇到登入過期、連線失敗、官方回應太頻繁或連續兩次結果不明時會暫停，留待下次檢查。

</details>

### 玩家

輸入 UID 或貼上 Enka 的玩家網址後按「查詢」，也可以點自己的角色。不需要登入。

第一次查詢時，Chrome 會詢問是否允許連線到 `enka.network`。如果小視窗因此關閉，允許後重新打開就會繼續查詢。

想讓展示角色出現，要先在遊戲內的個人資料公開角色展示櫃。沒有公開或還沒玩過的項目會顯示「—」。

在玩家資料的右上角按星星就能收藏，收藏後可以在下方寫備註（最多 20 字）。在清單上：

- 拖曳左邊的點點可以調整順序，也可以選取點點後按上下鍵。
- 再按一次星星會取消收藏。離開「玩家」分頁或關閉小視窗前，再按一次可以連同備註一起恢復。

清單顯示的是上次查詢的結果，點那位玩家才會更新。

#### 匯出角色資料

點自己的角色，再按下方的「匯出角色資料」，就會下載一個 CSV 檔案，每個角色一列。只能匯出目前登入的 HoYoLAB 帳號自己的角色。

- 檔案的語言和擴充功能目前的語言相同，切換語言後可以再匯出一份。
- 匯出時請不要關閉小視窗，關閉就會取消，不會留下檔案。
- 成功後要等 1 分鐘才能再匯出，避免太頻繁地向官方查詢。
- 檔案不包含你的 UID 和暱稱。

### 更新

擴充功能不會自動更新。版本號旁出現「有新版」時：

1. 點版本號開啟下載頁，下載新版 ZIP 並解壓縮。
2. 用裡面的檔案覆蓋原本的資料夾。
3. 到 `chrome://extensions`，按這個擴充功能卡片右下角的重新載入（下圖黃圈處）。

<img src="docs/reload.png" width="416" alt="Chrome 擴充功能頁的卡片，右下角的重新載入按鈕以黃圈標示" />

> [!WARNING]
> 不要按「移除」，否則兌換紀錄、收藏的玩家和設定會被刪除。

從 v0.6.1 或更舊的版本（原名「原神兌換碼小幫手」）更新時，兌換紀錄和設定會重新開始，需要重新開啟自動兌換。停用的舊擴充功能可以移除。

## 隱私

- 不會讀取或儲存你的密碼和 cookie 內容。登入狀態由瀏覽器附在請求中，只會送往 HoYoverse（包含 HoYoLAB）。
- 角色 UID 只會在兌換、查詢便箋和活動，以及匯出角色資料時送往 HoYoverse，兌換碼只會在兌換時送出。
- 查詢玩家時，會把那個 UID 送往 Enka.Network，不含你的登入狀態。只有在你按「查詢」、點自己的角色或收藏的玩家時才會送出，不會在背景查詢。
- 兌換紀錄、設定、自己角色的查詢結果，以及收藏的玩家和備註，只存在你的電腦上，沒有任何追蹤或統計。沒有收藏的玩家，資料只暫存到 Chrome 關閉為止。
- 匯出的角色資料直接存成檔案，不會上傳，擴充功能也不會留下副本。只有在你按「匯出角色資料」時才會讀取。
- 其他第三方網站只用來下載公開資料，但和瀏覽一般網站一樣，對方看得到你的 IP 位址。

<details>
<summary><b>會連線的網站</b></summary>

| 網站 | 用途 |
|---|---|
| `api-account-os.hoyoverse.com` | 查詢帳號下的角色 |
| `public-operation-hk4e.hoyoverse.com` | 兌換 |
| `sg-hk4e-api.hoyolab.com` | 簽到、簽到狀態與紀錄 |
| `api-account-os.hoyolab.com` | 比對簽到和兌換是否為同一個帳號，匯出前確認是自己的角色 |
| `sg-public-api.hoyolab.com` | 即時便箋、活動、匯出角色資料 |
| `hoyo-codes.seria.moe` | 兌換碼與獎勵清單 |
| `api.ennead.cc` | 兌換碼與獎勵清單 |
| `gi.yatta.moe` | 物品與角色的名稱、圖示 |
| `enka.network` | 查詢玩家公開的資料，第一次使用時才要求權限 |
| `raw.githubusercontent.com` | 下載 Enka 的玩家頭像對照表 |
| `api.github.com` | 查詢是否有新版，打開擴充功能時一天最多一次 |
| `genshin.hoyoverse.com` | 小視窗顯示的原神圖示 |
| 其他 `hoyoverse.com` 圖片網址 | 簽到獎勵、派遣角色、週本與活動的圖示 |
| 其他 `hoyolab.com` 圖片網址 | 每日委託與活動的圖示 |

</details>

<details>
<summary><b>權限</b></summary>

| 權限 | 用途 |
|---|---|
| `storage` | 儲存設定、兌換紀錄、收藏的玩家，以及物品和角色名稱 |
| `alarms` | 定時簽到和檢查新的兌換碼 |
| `notifications` | 顯示桌面通知 |
| `declarativeNetRequestWithHostAccess` | 查詢玩家時，依 Enka 的要求標明這個工具的名稱和版本，不影響你瀏覽的網頁 |

</details>

## 已知限制

- Chrome 沒有開啟時不會簽到或檢查兌換碼，下次開啟時才會補上。
- 便箋的資料由官方提供，可能比遊戲內稍慢。
- 玩家資料由 Enka.Network 提供，可能比遊戲內稍慢，短時間內重新查詢會得到相同的結果。
- 效期很短的碼（例如前瞻直播）和活動的限量碼，可能來不及自動兌換。建議看到時先手動兌換，不要等自動檢查。
- API 尚未收錄的碼需要手動貼上。
- 物品內容來自第三方清單，實際獎勵以遊戲內信箱為準。
- 使用的官方端點沒有公開文件，官方改版後可能失效。

## 專案結構

使用原生 JavaScript，沒有相依套件，也不需要建置。

<details>
<summary><b>檔案說明</b></summary>

| 檔案 | 內容 |
|---|---|
| `manifest.json` | 擴充功能設定與權限 |
| `background.js` | 排程、自動簽到與兌換、紀錄與通知 |
| `hoyo.js` | 角色與兌換的請求、結果判斷 |
| `hoyolab.js` | HoYoLAB 簽到 |
| `notes.js` | 即時便箋 |
| `events.js` | 活動的進度與圖示 |
| `records.js` | 讀取自己的角色資料，匯出用 |
| `csv.js` | 把角色資料整理成 CSV |
| `players.js` | 玩家查詢、角色名稱與圖示 |
| `sources.js` | 兌換碼來源 |
| `items.js` | 物品名稱與圖示 |
| `popup.html`、`popup.css`、`popup.js` | 小視窗介面 |
| `theme.js` | 亮／暗模式 |
| `i18n.js` | 中文與英文的介面文字 |
| `_locales` | Chrome 擴充功能頁顯示的名稱與說明 |

</details>

## 致謝

- <a href="https://github.com/seriaati/hoyo-codes"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [hoyo-codes](https://github.com/seriaati/hoyo-codes) 與 <a href="https://github.com/torikushiii/hoyoverse-api"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [hoyoverse-api](https://github.com/torikushiii/hoyoverse-api)：兌換碼清單
- <a href="https://gi.yatta.moe"><img src="https://gi.yatta.moe/images/apple-touch-icon.png" width="16" height="16" align="absmiddle" alt="" /></a> [Project Amber](https://gi.yatta.moe)：物品與角色的名稱、圖示
- <a href="https://enka.network"><img src="https://enka.network/favicon.png" width="16" height="16" align="absmiddle" alt="" /></a> [Enka.Network](https://enka.network)：玩家資料與頭像對照表
- <a href="https://github.com/seriaati/genshin.py"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [genshin.py](https://github.com/seriaati/genshin.py)：API 參數與錯誤代碼的參考
- <a href="https://github.com/Axyss/HoYo.Daily"><img src="https://raw.githubusercontent.com/Axyss/HoYo.Daily/main/public/icon128.png" width="16" height="16" align="absmiddle" alt="" /></a> [HoYo.Daily](https://github.com/Axyss/HoYo.Daily)：啟發了這個擴充功能的做法與介面風格

## 授權與版權

本專案的程式碼採用 [MIT 授權](LICENSE)，不適用於第三方資料與遊戲素材。

《原神》、遊戲內物品名稱與圖示的著作權和商標權均屬 HoYoverse 所有。擴充功能本身不包含遊戲圖片，圖示在使用時從 HoYoverse 的網站與 Project Amber 載入；`docs` 資料夾的截圖含有遊戲畫面，僅用於說明，不適用 MIT 授權。

如果你是相關資料的權利人或網站維護者，希望調整使用方式，請開 Issue 告知。
