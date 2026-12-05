<<<<<<< HEAD
# Paper

A simple browser for Android, written in Kotlin. Pages are shown by the Android system WebView;
around them sits an interface with a tab strip, a menu sheet, page tools, a calendar with tasks
and alarms.

It is built on [WishyBrowser](https://github.com/wishissue/WishyBrowser) (GPL-3.0). From there
come the download manager (pause, resume, retry), the ad and tracker rules, the block list and
the privacy script. The interface, the tabs, the tools, the calendar, the alarms and the search
engines are this project's own.

## What it does

- **Tabs**: a tab strip, new tabs, the phone's Back button closes what is open and then goes back.
- **Address bar**: suggests recent sites; the search box on the home page also suggests recent
  searches and, when turned on, the search engine. Ten search engines, DuckDuckGo by default.
- **Bookmarks, history, downloads**: kept on the device. Downloads can be paused, resumed,
  cancelled, retried, removed and opened.
- **Tools** for the open page: Text Extractor, Full Page Screenshot, Color Picker, Font
  Inspector, Element Inspector, Asset Extractor.
- **Calendar** with tasks per day, and **alarms** with snooze; alarms ring in the app and, when
  the app is closed, as a notification.
- **Settings**: 13 panes (home, menu, tools, calendar, alarms, local data, general, search,
  privacy, appearance, downloads, accessibility, about). Nothing is synced or uploaded.
- **Privacy**: tracker and ad blocking, cookie-banner hiding, Global Privacy Control, HTTPS-Only
  mode with fallback, tracking-link cleaning, optional strict mode.
- **Session restore** and **local data export** (calendar as an `.ics` file, page text as
  Markdown).

## Build

Needs JDK 21 and the Android SDK (platform 37.1, build-tools 37).

```
./gradlew assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/` and copied to `output/`. For a signed
release build set `WISHY_KEYSTORE`, `WISHY_KEYSTORE_PASSWORD`, `WISHY_KEY_ALIAS` and
`WISHY_KEY_PASSWORD` (environment or `~/.gradle/gradle.properties`) and run
`./gradlew assembleRelease`; without them the release is signed with the debug key.

## Layout of the code

```
app/src/main/java/dev/browser/app/
  MainActivity.kt      the one activity: layers, messages from the interface, alarms, Back button
  BrowserHost.kt       what the engine, download and alarm code may ask of the activity
  AdBlock.kt           ad rules for hosts that cannot be blocked outright (from WishyBrowser)
  Privacy.kt           block list, request headers, protection switches (from WishyBrowser)
  engine/              Tab, TabManager (WebViews, page clients, messages from pages), Favicons
  ui/                  ChromeHost (the interface WebView), PageLayer (pages above the interface)
  downloads/           Downloads.kt (transfers, from WishyBrowser), DownloadBridge (the list)
  alarms/              AlarmScheduler, AlarmReceiver, BootReceiver
  search/              SearchEngines, Suggestions
  store/               Settings, History, Bookmarks, RecentSearches, CalendarStore, AlarmStore
  util/                Json, Js, SaveFile
app/src/main/assets/
  chrome/              the interface: index.html, chrome.css, six scripts
  scripts/page-start.js  runs in every page: downloads, privacy signal, the page tools
  adblock.js, privacy.js, blocklist.txt   from WishyBrowser
  fonts/               Plus Jakarta Sans, Tinos
design/                the interface reference: mockup, tokens, icons, licences
```

The interface is a WebView that loads `assets/chrome`. It talks to the app through
`window.browserBridge.send(json)` and receives events through `window.__hostEvent(json)`. Web
pages are WebViews in a layer above the interface, placed over the interface's content area;
whatever the interface floats over a page is cut out of that layer.

## Licence

GNU General Public License v3. See `LICENSE` and `NOTICE.md`.
=======
# Paper-Browser
>>>>>>> 0c992d2e546129f0f6abb13afa0d41728199163f
