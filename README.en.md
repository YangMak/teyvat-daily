# <img src="icon128.png" width="36" align="absmiddle" alt="" /> Teyvat Daily

[中文](README.md) | English

A Chrome extension for Genshin Impact with real-time notes, daily check-in, automatic code redemption, a wish log, and player lookup. It uses your browser's existing sign-in, so you never enter your account or password in the extension.

Only the global version (HoYoverse accounts) is supported. Mainland China servers are not.

> [!IMPORTANT]
> This is an unofficial, player-made tool. It is not affiliated with or endorsed by HoYoverse. Whether automatic check-in, automatic redemption, reading wish history, and character data export comply with the terms of service is for HoYoverse to decide, so consider the risk to your account before using it.

## Screenshots

| Notes | Events | Check-in |
|:---:|:---:|:---:|
| <img src="docs/notes-en.png" width="260" alt="Notes tab with Original Resin, Realm Currency, transformer, commissions, weekly bosses and expeditions" /> | <img src="docs/events-en.png" width="260" alt="Events page with progress and time left for Archon Quests, To Temper Thyself, limited-time events, Overflowing Favor and more, split into In progress and Completed" /> | <img src="docs/checkin-en.png" width="260" alt="Check-in tab with today's status and reward, auto check-in switch, history button and check in button" /> |

| Redeem | Redeem history |
|:---:|:---:|
| <img src="docs/redeem-en.png" width="260" alt="Redeem tab with the next check countdown, auto redeem switch, code field, history button and check button" /> | <img src="docs/history-en.png" width="260" alt="Redeem history with the result and items received for each of the selected character's codes" /> |

| Players | Player |
|:---:|:---:|
| <img src="docs/players-en.png" width="260" alt="Players tab with a UID field, your own character, and favorite players with notes" /> | <img src="docs/player-en.png" width="260" alt="Your own player details with levels, achievements, Spiral Abyss, Theater, Stygian, showcased characters and the export button" /> |

**Wish log**

<img src="docs/wishes-en.png" width="800" alt="Wish log home page with the current pity of each banner type, wishes per 5-star, 50/50 results, totals and recent banners" />

## Features

- **Real-time notes**: shows Original Resin, Realm Currency, the Parametric Transformer, commissions, weekly boss discounts and expeditions
- **Events**: shows progress and time left for Archon Quests, To Temper Thyself, Imaginarium Theater, Dire Prestige, Spiral Abyss, Stygian Onslaught and Overflowing Favor, plus limited-time events that reward Primogems
- **Daily check-in**: check in with one click or automatically, and see your official check-in history
- **Codes**: finds and redeems new codes automatically, or paste one yourself, and records each result and its rewards
- **Player lookup**: enter a UID to see a player's public level, achievements, Spiral Abyss, Imaginarium Theater, Stygian Onslaught and showcased characters
- **Favorite players**: save up to 30 players, add a note to each, and drag to reorder them
- **Character export**: save the level, constellation, talents, weapon, stats and artifacts of all your characters as a CSV file that opens in Excel
- **Wish log**: keeps your own wish history and shows your pity, whether the next 5★ is guaranteed, wishes per 5★, 50/50 results and what you got on each banner. Imports and exports UIGF files
- **Notifications**: tells you when a check-in or redemption succeeds or needs your attention. You can limit these or turn them off
- **Multiple accounts and characters**: switch between them, and the extension remembers the character you last chose for each account
- **Interface**: English and Chinese, light and dark mode, with your UID hidden by default

Auto check-in and auto redeem are off by default.

## Installation

Requires Chrome 123 or later.

1. Download `teyvat-daily-v<version>.zip` from [Releases](https://github.com/YangMak/teyvat-daily/releases/latest) and unzip it.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode** at the top right.
3. Click **Load unpacked** and choose the folder that contains `manifest.json`.

Keep that folder. The extension stops working if you delete it.

## Usage

### Signing in

Notes and check-in use HoYoLAB, and redeeming uses the official redemption page. Both use the same HoYoverse account, but you sign in to each separately.

1. Click the extension icon. The top of the popup shows the sign-in status for **Check-in** and **Redeem**.
2. Click **Not signed in** to open the matching official page, sign in, then open the extension again.
3. Choose a character. Notes and auto redeem use this character.

When a sign-in expires or human verification is needed, a red "!" appears on the toolbar icon and a red dot on the matching tab.

After a successful auto check-in or auto redeem, a yellow dot appears on the matching tab and **New!** on its history button. Opening the tab clears the dot, and opening the history clears **New!**.

### Notes

Notes are requested when you open the extension. Opening it again within 5 minutes reuses the last result, and **Refresh** updates it right away. Real-Time Notes must be turned on in your Battle Chronicle settings on HoYoLAB.

Click **Events** to see what is running now, split into **In progress** and **Completed** and ordered by end time. Events disappear when they end. **Completed** is folded at first. Click it to open it, and your choice is remembered.

Limited-time events show only the total Primogems you can earn. HoYoLAB gives no progress for them, so they always stay in **In progress**. Stygian Onslaught counts as completed once you have a clear record.

When a new period starts or new Archon Quests appear, the button shows **New!** until you open the page. To find new events, the extension checks at most once a day per character when you open it, and once more after an event ends or you switch the language. It never checks in the background.

### Check-in

Click **Check in now**, or turn on **Auto check-in**. Check-in is once a day for the whole account, on any server.

If HoYoLAB asks for human verification, the extension stops and the button changes to **Check in on HoYoLAB**. After checking in there, open the extension again and the alert goes away.

<details>
<summary><b>How auto check-in works</b></summary>

1. Between 00:01 and 00:02 (UTC+8) each day, and each time Chrome starts, it looks up whether you have checked in today.
2. It checks in only if you haven't, then looks again to confirm that HoYoLAB recorded it.
3. If the connection fails, it retries after 5 minutes, then at growing intervals of up to 3 hours. If it keeps failing for about 2.5 hours, it reminds you to check in yourself, at most once a day.
4. If HoYoLAB asks for human verification, it doesn't try again that day.
5. If your sign-in has expired, it reminds you. Sign in again and open the extension, and it checks in right away.

</details>

### Redeeming

- **Automatically**: turn on **Auto redeem**. The extension checks for new codes and redeems them right away, then again every 3 hours and each time Chrome starts.
- **Manually**: click **Check for new codes** to redeem every new code, or paste a code or an official redeem link.

Codes that are already redeemed, expired or invalid are remembered and not tried again.

Check-in and code rewards are both sent to your in-game mail:

<img src="docs/mailbox.jpg" width="320" alt="In-game mailbox with code redemption rewards" />

<details>
<summary><b>How auto redeem works</b></summary>

1. Gets code lists from two APIs, then merges them and removes duplicates. If one is unavailable, it uses the other.
2. Skips codes already handled for the selected character.
3. Redeems codes one at a time, 6 seconds apart, up to 20 per check. New codes go first, and codes without a clear result last time go last.
4. Records the results. If a code isn't active yet or your Adventure Rank is too low for it, it moves on to the next one. It stops until the next check if your sign-in has expired, the connection fails, the server reports too many attempts, or two results in a row are unclear.

</details>

### Players

Enter a UID or paste an Enka player link and click **Look up**, or click your own character. You don't need to sign in.

On your first lookup, Chrome asks to allow access to `enka.network`. If the popup closes when that happens, allow access and open the extension again to continue the lookup.

For showcased characters to appear, the player must make their Character Showcase public in the game. Anything that isn't shared or hasn't been played shows as "—".

Click the star at the top right of a player's details to add them to your favorites. You can then write a note of up to 20 characters at the bottom. In the list:

- Drag the dots on the left to reorder players, or select the dots and press the up and down arrow keys.
- Click the star again to remove a player. Until you leave the Players tab or close the popup, clicking it once more brings the player and note back.

The list shows the results of the last lookup. Click a player to update them.

#### Exporting your characters

Click your own character, then **Export characters** at the bottom, to download a CSV file with one row per character. You can only export characters on the HoYoLAB account you're signed in to.

- The file uses the extension's current language. Switch languages to export another copy.
- Keep the popup open while exporting. Closing it cancels the export and leaves no file.
- After a successful export, wait a minute before the next one. This avoids querying HoYoLAB too often.
- The file doesn't include your UID or nickname.

### Wish log

Click **Wish log** on the Players tab to open it in a new tab. It uses your sign-in on the official redemption page, so there is no link to paste.

Click **Update** to read your history from the official site. The first time takes about a minute, and later updates only read new wishes. On the first update, Chrome asks to allow access to the official wish history and news sites.

- Your history doesn't update by itself. The official data is about an hour behind and only covers the past year, so update at least every few months. Saved wishes are kept.
- "≥" means at least. Earlier wishes are no longer available, so the real count may be higher and is left out of averages.
- Keep the tab open while it updates.

Click **?** next to the character menu for help.

#### Managing your history

Click **Manage history** at the bottom left:

- **Export**: saves a [UIGF](https://uigf.org) v4.2 JSON file as a backup or for other tools. The file contains your UID, so be careful when sharing it.
- **Import a file**: adds wishes from a backup or another tool. It reads UIGF v2.0 to v4.2 and skips duplicates, and can bring back older wishes that the official site no longer has.
- **Delete history**: deletes your wishes from this computer. You can save a backup first.

### Updating

The extension does not update itself. When **Update** appears next to the version number:

1. Click the version number to open the download page, then download and unzip the new ZIP.
2. Replace the files in your existing folder with the new ones.
3. Open `chrome://extensions` and click the reload button at the bottom right of the extension's card (circled in yellow below).

<img src="docs/reload-en.png" width="416" alt="The extension's card on Chrome's extensions page, with the reload button at the bottom right circled in yellow" />

> [!WARNING]
> Don't click **Remove**, which deletes your redeem history, wish history, favorite players and settings. Export your wish history before changing computers or removing the extension.

When you update from v0.6.1 or earlier (then called "Genshin Code Redeemer"), your redeem history and settings start over, so turn auto redeem on again. You can remove the old extension, which is turned off.

## Privacy

- The extension never reads or stores your password or the contents of your cookies. Your browser attaches your sign-in to requests, and only to those sent to HoYoverse, including HoYoLAB.
- Your character's UID is sent to HoYoverse only when redeeming, looking up notes and events, updating your wish history, and exporting characters. Codes are sent only when redeeming.
- Looking up a player sends that UID to Enka.Network, without your sign-in. This happens only when you click **Look up**, your own character or a favorite player, never in the background.
- Your history, settings, your own character's lookup results, and your favorite players and notes stay on your computer. There is no tracking or analytics. Data for players you haven't added to favorites is kept only until Chrome closes.
- Exported character data goes straight into a file. It isn't uploaded, and the extension keeps no copy. It is read only when you click **Export characters**.
- Your wish history stays on your computer and isn't uploaded. It is read only when you click **Update**. The key used to read it is kept in memory and never saved.
- Other third-party sites are used only to download public data. As with any website you visit, they can see your IP address.

<details>
<summary><b>Sites it connects to</b></summary>

| Site | Purpose |
|---|---|
| `api-account-os.hoyoverse.com` | Looks up the characters on your account and gets the key for reading wish history |
| `public-operation-hk4e.hoyoverse.com` | Redeems codes |
| `public-operation-hk4e-sg.hoyoverse.com` | Reads wish history. Access is requested on the first update |
| `sg-public-api-static.hoyoverse.com` | Official news, for the names, dates and pictures of new banners. Access is requested together with wish history |
| `sg-hk4e-api.hoyolab.com` | Check-in, its status and history |
| `api-account-os.hoyolab.com` | Compares the check-in and redeem accounts, and confirms the characters are yours before an export |
| `sg-public-api.hoyolab.com` | Real-time notes, events, character export |
| `hoyo-codes.seria.moe` | Codes and rewards |
| `api.ennead.cc` | Codes and rewards, and new banners when the official news can't be read |
| `gi.yatta.moe` | Item, character and weapon names and icons |
| `enka.network` | Looks up public player data. Access is requested on first use |
| `raw.githubusercontent.com` | Downloads Enka's list of profile pictures |
| `api.github.com` | Looks up the latest version when you open the extension, at most once a day |
| `fastcdn.hoyoverse.com` | The Genshin Impact icon in the popup and banner pictures in the wish log |
| Other `hoyoverse.com` image addresses | Icons for check-in rewards, expedition characters, weekly bosses and events, and banner pictures in the wish log |
| Other `hoyolab.com` image addresses | Icons for commissions and events, and banner pictures in the wish log |

</details>

<details>
<summary><b>Permissions</b></summary>

| Permission | Purpose |
|---|---|
| `storage` | Saves settings, redeem and wish history, favorite players, and item and character names |
| `alarms` | Checks in and looks for new codes on a schedule |
| `notifications` | Shows desktop notifications |
| `declarativeNetRequestWithHostAccess` | Tells Enka this tool's name and version when looking up players, as Enka asks. It doesn't affect the pages you visit |

</details>

## Known limitations

- Check-in and code checks don't run while Chrome is closed. The extension catches up the next time Chrome starts.
- Notes come from HoYoLAB and may be slightly behind the game.
- Player data comes from Enka.Network and may be slightly behind the game. Looking up the same player again within a short time gives the same result.
- The official wish history doesn't say who won or lost a 50/50, so this is worked out from your wishes and past banners. The oldest 5★ and incomplete parts can't be judged, so numbers may differ from other tools.
- Short-lived codes, such as those from preview livestreams, and event codes with a limited number of uses may run out before they are redeemed automatically. Redeem these manually as soon as you see them.
- Codes the APIs don't list yet must be pasted manually.
- Reward details come from third-party lists. Your in-game mail shows what you actually received.
- The official endpoints it uses are undocumented and may stop working if HoYoverse changes them.

## Project structure

Plain JavaScript with no dependencies and no build step.

<details>
<summary><b>Files</b></summary>

| File | Contents |
|---|---|
| `manifest.json` | Extension settings and permissions |
| `background.js` | Scheduling, auto check-in and redeem, history and notifications |
| `_locales` | Name and description shown on Chrome's extensions page |
| `wishlog.html` | Sends the old v0.14.0 address to the wish log |
| **`popup/`** | **Popup** |
| `popup.html`, `popup.js` | Popup interface |
| **`wish/`** | **Wish log** |
| `wishlog.html`, `wishlog.css`, `wishlog.js`, `wishview.js` | Wish log page |
| `wishes.js` | Reads wish history from the official site |
| `wishdata.js` | Merges, exports and imports wish history |
| `wishitems.js` | Character and weapon names and icons for the wish log |
| `pity.js` | Works out pity, guarantees and averages |
| `banners.js`, `banners.json` | Past banners, and finding new ones |
| **`features/`** | **Reads and handles the data of each feature** |
| `sources.js` | Code sources |
| `hoyolab.js` | HoYoLAB check-in |
| `notes.js` | Real-time notes |
| `events.js` | Event progress and icons |
| `players.js` | Player lookup, character names and icons |
| `records.js` | Reads your own characters for the export |
| `csv.js` | Turns character data into CSV |
| **`shared/`** | **Shared by several pages or features** |
| `hoyo.js` | Character and redemption requests, result handling |
| `i18n.js` | Chinese and English interface text |
| `items.js` | Item names and icons |
| `theme.js` | Light and dark mode |
| `common.css` | Shared styles |

</details>

## Credits

- <a href="https://github.com/seriaati/hoyo-codes"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [hoyo-codes](https://github.com/seriaati/hoyo-codes) and <a href="https://github.com/torikushiii/hoyoverse-api"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [hoyoverse-api](https://github.com/torikushiii/hoyoverse-api): code lists
- <a href="https://gi.yatta.moe"><img src="https://gi.yatta.moe/images/apple-touch-icon.png" width="16" height="16" align="absmiddle" alt="" /></a> [Project Amber](https://gi.yatta.moe): item and character names and icons
- <a href="https://enka.network"><img src="https://enka.network/favicon.png" width="16" height="16" align="absmiddle" alt="" /></a> [Enka.Network](https://enka.network): player data and profile picture list
- <a href="https://github.com/MadeBaruna/paimon-moe"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [paimon.moe](https://github.com/MadeBaruna/paimon-moe): past banners and item names
- <a href="https://uigf.org"><img src="https://uigf.org/favicon.ico" width="16" height="16" align="absmiddle" alt="" /></a> [UIGF](https://uigf.org): file format for wish history
- <a href="https://lucide.dev"><picture><source media="(prefers-color-scheme: dark)" srcset="https://lucide.dev/logo.dark.svg" /><img src="https://lucide.dev/logo.light.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [Lucide](https://lucide.dev): some of the icons in the wish log
- <a href="https://github.com/seriaati/genshin.py"><picture><source media="(prefers-color-scheme: dark)" srcset="https://github.githubassets.com/favicons/favicon-dark.svg" /><img src="https://github.githubassets.com/favicons/favicon.svg" width="16" height="16" align="absmiddle" alt="" /></picture></a> [genshin.py](https://github.com/seriaati/genshin.py): reference for API parameters and error codes
- <a href="https://github.com/Axyss/HoYo.Daily"><img src="https://raw.githubusercontent.com/Axyss/HoYo.Daily/main/public/icon128.png" width="16" height="16" align="absmiddle" alt="" /></a> [HoYo.Daily](https://github.com/Axyss/HoYo.Daily): inspired the approach and interface style

## License and copyright

The code in this project is released under the [MIT License](LICENSE). The license does not cover third-party data or game assets. Banner data comes from paimon.moe ([LICENSE-paimon-moe.txt](LICENSE-paimon-moe.txt)), and some icons in the wish log come from Lucide ([LICENSE-lucide.txt](LICENSE-lucide.txt)).

Genshin Impact, its item names and its icons are the copyright and trademarks of HoYoverse. The extension itself contains no game images. Icons are loaded from HoYoverse sites and Project Amber when you use it. Screenshots in the `docs` folder show game content for illustration only and are not covered by the MIT License.

If you own any of this material or run one of these sites and would like something changed, please open an issue.
