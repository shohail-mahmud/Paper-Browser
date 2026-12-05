# Paper for Android — project reference

`README.md` is the short introduction. This file describes how the app is built, for whoever
works on it next. Everything here matches the code in this repository.

## 1. What it is

| | |
|---|---|
| Package | `dev.browser.app` (app name "Paper") |
| Language | Kotlin, no Compose, no XML layouts |
| Pages | Android system WebView |
| Interface | HTML, CSS and JavaScript in `assets/chrome`, shown in its own WebView |
| SDK | min 26, target 36, compile 37.1 |
| Version | 1.0.0 (versionCode 1) |
| Licence | GNU GPL v3; based on WishyBrowser (see `NOTICE.md`) |

## 2. Layers

One activity, `MainActivity`, with three layers inside a single root view, bottom to top:

1. **Interface WebView** — `ui/ChromeHost`, loads `file:///android_asset/chrome/index.html`.
2. **Page layer** — `ui/PageLayer`, a `FrameLayout` that holds one WebView per tab. It is placed
   over the interface's content area. The interface reports that area, and every rectangle it
   floats over a page (a popover, the address list, a dialog, the tools panel on a narrow screen,
   the open menu sheet, a toast), in each `layout` message. Those rectangles are cut out of the
   layer's drawing and ignore touches, so the interface shows through them.
3. **Fullscreen video** — the view handed over by `onCustomView`, above both.

`MainActivity.applyLayout` turns the reported CSS pixels into device pixels with the `dpr` the
interface sends. When the active tab shows no web page, the page layer is hidden.

## 3. Interface and application

The interface calls `window.browserBridge.send(json)` and gets a JSON answer; the application
calls `window.__hostEvent(json)`. `MainActivity.dispatch` handles the messages, `boot()` answers
`ready` with everything the interface needs to draw itself.

Interface to application:

- Start-up and layout: `ready`, `ui.ready`, `layout`, `log`, `back.pressed`
- Tabs and navigation: `tab.new` (asks for a WebView, answers `{id}`), `tab.close{id}`, `nav{id,url,upgrade}`,
  `back`, `fwd`, `reload`, `stop`, `focus`, `focus.page`, `open` (from a page, handled in the engine)
- Search: `suggest{q,engine}`, `search.recent{q}`
- Data: `bookmarks.toggle{url,title}` (answers `{saved}`), `bookmarks.remove{url}`, `history.clear`,
  `site.clear`, `session.save{tabs,active}`, `settings.set{key,value}`, `settings.reset{keys}`
- Downloads: `download.start{url,name}`, `download.openFolder`,
  `download.{pause,resume,retry,cancel,remove,open}{id}`
- Tools: `tool.run{tool}`
- Calendar and alarms: `task.add{date,title,time}`, `task.toggle{id}`, `task.clearDone`,
  `alarm.add{time,label}`, `alarm.toggle{id}`, `alarm.test{id}`, `alarm.snooze{id}`, `alarm.dismiss{id}`
- Files and clipboard: `data.ics`, `data.saveIcs{ics}`, `data.saveText{name,text}`, `clipboard{text}`
- Dialogs: `ask.reply{id,ok}`

Application to interface: `tab{tab}`, `tab.new{tab}`, `tab.closed{id}`, `progress{id,value,done}`,
`suggest{q,items}`, `downloads{items}`, `tasks{tasks}`, `alarms{items}`, `alarm.ring{alarm}`,
`toast{msg}`, `shortcut{name}`, `open{url}`, `blocked{id,count}`, `tool.result{tool,data}`,
`ask{id,title,text,yes,no}`, `page.touch`.

The phone's Back button goes to the interface first (`back.pressed`): it closes a dialog, a
popover, a suggestion list, the menu sheet or the tools panel, and only when none is open does the
application go back in the page.

## 4. Pages and the application

A page has no bridge object. `assets/scripts/page-start.js` runs in every page at document start
and points a hidden frame at `browser-host://<command>?<parameters>`; `TabManager` cancels that
navigation and reads it as a message. Every message carries `mid`, a number the page script
increments. The application remembers the last 2,000 ids as `tab:page:mid` and ignores a repeat.

Commands: `icon{u}`, `download{u,name}`, `upgrade{u}`, `blob{name,mime,seq,of,data}`, `blocked{n}`,
`tool{tool,run,seq,of,data}`, `pick{on}`. Long messages are split into numbered parts.

The six page tools are started with `window.__browserTool(name)` and stopped with
`window.__browserToolCancel()`: `text`, `shot`, `color`, `font`, `element`, `asset`. The first
three pickers report `pick{on:1}` so that Back cancels them. `shot` is answered by the
application: it lays the WebView out at the page's full height (at most 16,000 px), draws it into
a bitmap and saves a PNG to `Pictures/Paper`.

## 5. Privacy

- `WebViewCompat.addDocumentStartJavaScript` injects three scripts, each with its settings in
  front of it: `privacy.js` (`__wyCfg`), `adblock.js` (`__wyAd`), `scripts/page-start.js`
  (`__browserConfig`). Without document-start support they are injected as early as possible.
- `shouldInterceptRequest` blocks hosts in `assets/blocklist.txt` and applies `AdRules`.
- Levels: `standard` (trackers and ads), `strict` (also every cross-site request from a script,
  third-party cookies, fingerprint protection), `custom` (cross-site frames only).
- Global Privacy Control and HTTPS-Only mode follow the settings. Safe Browsing stays off.

## 6. Stored data

JSON files in the app's private files directory, written by `store/JsonFile` (debounced):
`settings.json`, `history.json`, `bookmarks.json`, `searches.json`, `calendar.json`,
`alarms.json`, `session.json`. Nothing is uploaded or synced.

## 7. Downloads and alarms

- Downloads: OkHttp, one foreground service (`DownloadService`). Files go to the Downloads
  collection through MediaStore on Android 10 and later, and to the public Downloads folder
  before that. Retries after 2, 4, 8 and 16 seconds; manual redirects; an HTML page is never
  saved in place of a file.
- Alarms: `AlarmManager.setExactAndAllowWhileIdle`, two notification channels (`alarms`,
  `alarms_silent`), `BootReceiver` schedules them again after a restart. They need
  `POST_NOTIFICATIONS` on Android 13 and later and the "alarms and reminders" permission on
  Android 12 and later.

## 8. Build

Needs JDK 21 and the Android SDK (platform 37.1, build-tools 37).

```
./gradlew assembleDebug
./gradlew assembleRelease   # signed with the debug key unless WISHY_KEYSTORE and friends are set
```

The APK is copied to `output/` and `dist/`. On a machine with little memory (2 GB) the debug
build needs:

```
./gradlew assembleDebug --no-daemon --max-workers=1 \
  -Pkotlin.compiler.execution.strategy=in-process \
  -Dorg.gradle.jvmargs="-Xmx820m -XX:MaxMetaspaceSize=384m" -Dorg.gradle.parallel=false
```

## 9. What was and was not checked

Checked: both builds compile and package; the interface and the page scripts were run outside
Android against a stand-in for the application (every message in section 3 and 4, the Back
button, the cut-outs, the phone layout).

Not checked: the app has not been run on a phone or an emulator, because the build machine has
none. Layout on a real screen, the download service, notifications and alarms need a device.

## 10. Known limits

- Search-engine suggestions appear in the search box on the home page; the address bar suggests
  recent sites.
- Site permissions (camera, microphone, location) are always refused.
- Every tab keeps its WebView in memory while the app is open.
