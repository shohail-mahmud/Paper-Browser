# Design — UI mockup

A static, self-contained mockup of the Browser shell with **search as the
centrepiece**, a **Settings tab** and **working controls**. It replaces the
earlier rough prototype.

| File | What it is |
|---|---|
| `mockup/index.html` | The mockup. Open it in any browser. No network, no build step. |
| `tokens.json` | Every colour, size, type and motion value, marked `sampled` or `derived`. |
| `checks/` | Four Playwright scripts that press every control and assert a visible change. |
| `licenses/` | Licence texts for the code and icons inlined in the mockup. |

## What this is not

It is a design mockup, not the browser. There is no Gecko, no real navigation and
no real data. Search does not leave the page; submitting shows a results tab with
a placeholder. The duck mark and the brand mark are placeholder drawings.

Everything is sample data held in memory: reloading the page resets it. These
things are simulated and say so on screen: downloads, the update, the alarm
sound, alarms that ring while the window is closed, and saving the calendar
file.

The real implementation is described in
[`../documentation/phase0-implementation-report.md`](../documentation/phase0-implementation-report.md):
the homepage as a privileged `about:` page registered in JavaScript (§5.4), the
sidebar as a built-in panel (§5.3), and the Tools panel as a separate right-side
panel (§7).

## Layout

- **Top bar:** the tab strip only, across the full width, with the window
  controls at the right.
- **Below it:** the sidebar on the left. It collapses to icons and can be hidden
  item by item, except **Settings**, which is always shown.
- **To the right of the sidebar:** the toolbar (back, forward, reload, address
  bar, Bookmarks, Downloads, Tools, Calendar, Alarms) and the page.

At 1280×720 the tab strip is 38 px high and spans 1280 px; the sidebar
(240 px) and the toolbar start at y = 38.

## Every control does something

There are no decorative buttons. Each control below changes what is on screen.

| Area | Control | What happens |
|---|---|---|
| Tab strip | Tab | Shows that tab's page. |
| | × on a tab | Closes the tab. |
| | + | Opens a tab: the home page or a blank page, as set in Settings. |
| | − □ × | Minimise (a small bar with **Restore**), restore or maximise (the window shrinks to 1100×700 or fills the viewport), close (a "Browser is closed" screen with **Open Browser**). |
| Sidebar | Collapse button | The sidebar shrinks to icons. |
| | New tab, Bookmarks, History, Downloads | Open a tab or a list. |
| | Tools, Calendar, Alarms | Open the Tools panel, or the popover beside the side panel, level with the row. |
| | Settings | Opens Settings. It sits above See more, is always shown and has no switch to hide it. |
| | See more | Expands to show About Browser. |
| | Items under TODAY | Open the Calendar or Alarms popover. |
| Toolbar | Back, Forward, Reload | Move through the tab's history; reload replays the load bar. |
| | Address bar | Focus lists recent sites. Typing adds a search row, matching sites and Settings. Enter opens a page, searches, or opens Settings. |
| | Lock or shield | Site information: connection, tracking protection, "do not sell or share", HTTPS-Only Mode, cookies, zoom (−, +, Reset) and **Clear cookies and site data**. |
| | Bookmarks, Downloads, Tools, Calendar, Alarms | Open the matching view. The Calendar and Alarms popovers open under their button. |
| Home | Search box | Suggestions as you type (Recent, Suggestions, and a "Search … for …" footer). Arrow keys move, Enter picks, Escape closes. |
| | Engine button | Menu of the enabled engines. Picking one changes the logo and the engine used. |
| | Arrow button | Searches. |
| | Bookmarks, History, Downloads, Today's plan, Settings | Open the matching view or popover. |
| Results | Search box | Searches again. |
| Tools panel | A tool | Selects it and shows what it does. The × closes the panel. |
| Calendar | ‹ › Today, a day, a task's circle | Change month, select a date, mark a task done or not done. |
| | Add task | Adds a task with an optional time to the selected day. |
| Alarms | Bell | Rings the alarm now: a dialog with **Snooze** and **Dismiss**. Snooze moves the alarm by the default snooze. |
| | Switch | Turns the alarm on or off. |
| | + New alarm, Add, Cancel | Adds an alarm. |
| Downloads | Simulate a download | Starts a sample file with a progress bar. One is already running when the mockup opens. |
| | Cancel, Retry, Remove | Act on that row. |
| Bookmarks, History | A row | Opens the site as a placeholder page. |
| Banner | Show alarms, Dismiss | Opens Alarms; hides the banner. |
| Dialogs | Save as, Clear browsing data, Export calendar (Copy), Manage search engines, Update | Each completes its task and reports it in a toast. |

**Keyboard:** Ctrl+L, Ctrl+T, Ctrl+W, Ctrl+Shift+W, Ctrl+Tab and Ctrl+Shift+Tab,
arrow keys, Enter, Escape.

## Settings

The page is modelled on Mozilla's `about:preferences`: a category list on the
left, the selected pane on the right, and a "Find in Settings" field that filters
the rows. Escape clears the filter.

| Group | Categories |
|---|---|
| Browser (this product) | Home, Sidebar, Tools, Calendar, Alarms, Local data |
| Mozilla (inherited) | General, Search, Privacy & Security, Appearance, Downloads, Accessibility, About Browser |

| Category | Control | What changes |
|---|---|---|
| Home | Bookmarks, History, Downloads, Today's plan, Settings | Shows or hides that row under the search box. The count reads "n of 5 rows shown"; **Reset to defaults** restores them. |
| | Show the search engine | Shows or hides the engine logo and name in the search box. |
| | New tabs open | The + button opens the home page or a blank page. |
| Sidebar | The nine items | Show or hide each sidebar entry: New tab, Bookmarks, History, Downloads, Tools, Calendar, Alarms, See more and today's tasks. The count reads "n of 9 items shown"; **Reset to defaults** restores them and the Today list. Settings is not on the list: it is always shown. |
| | Show today's tasks and alarms | Shows or hides the list under the sidebar items. |
| | Sidebar position | Moves the sidebar to the left or the right. |
| Tools | The six tools | Add or remove tools in the Tools panel. |
| | Panel position | Moves the Tools panel to the right or the left of the page. |
| Calendar | First day of the week | Reorders the calendar's weekday row. |
| | Time format | Switches every time in the sidebar, calendar and alarms between 24-hour and 12-hour. |
| | Default reminder | The reminder shown next to an open task in the calendar. |
| | Show completed tasks | Shows or hides completed tasks in the sidebar and the calendar. |
| | Delete completed tasks | Removes them. |
| Alarms | Default snooze | The Snooze button's duration and the amount an alarm moves when snoozed. |
| | Alarm sound | The ring dialog shows "Sound: Default" or "Sound: None" and stops shaking. |
| | Missed alarms | Close the window and open it again: a banner lists the alarms that were due, or nothing is shown. |
| | Run alarms while Browser is closed *(Planned)* | On reopening: a toast instead of the banner. |
| Local data | Export… | Shows the calendar and tasks as a calendar file, with **Copy**. |
| | Clear… | Empties History, the recent sites in the address bar and recent searches. |
| | Send usage data, Send crash reports | The status line above them says what is sent. |
| General | Open Browser with | What the **Open Browser** button shows: the home page, a blank page, or the previous tabs. |
| | Ctrl+Tab order | Recently used order, or the order of the tab strip. |
| | Install updates automatically *(Planned)* | A pending update is installed when the window is reopened. |
| | Check for updates *(Planned)* | Finds version 0.2, installs it, offers **Restart now**; About then shows 0.2. |
| Search | Default search engine | Used by the search box and the address bar. |
| | Show search suggestions | Turns the suggestions list in the search box on or off. |
| | Search from the address bar | Off: words typed in the address bar show a notice page instead of results. |
| | Manage search engines… | Choose which engines are in the menu and which is the default. |
| Privacy & Security | Protection level | Site information shows Standard, Strict or Custom; the shield icon fills on Strict. |
| | Tell sites not to sell or share my data | Shown in site information. |
| | HTTPS-Only Mode | Shown in site information. |
| | Delete cookies and site data when Browser is closed | Shown in site information. |
| Appearance | Density | Compact reduces the height of the tabs, toolbar, sidebar items, rows and lists. |
| | Show window controls in the tab strip | Hides or shows − □ ×. Ctrl+Shift+W still closes the window. |
| Downloads | Save files to | The folder named in each download row. |
| | Always ask where to save files | Opens a **Save as** dialog before each download. |
| Accessibility | Page zoom | Scales the page from 50% to 200%. |
| | Always show focus indicators | Draws a ring around the focused control. |
| | Reduce motion | Turns off every animation and transition in the mockup, and stops one that is already running. The system's own reduce-motion setting does the same. |
| | Pop-up animation | How popovers and dialogs appear: Fade in (default), Grow from the button, or No animation. |

Three rows are tagged **Planned**. They work in the mockup as simulations, but
the product feature behind them is not built: alarms while the browser is closed
needs a Windows background task, and the updater comes after the first release.

Three rows are read-only values, not controls: Theme (Dark), "On the home page"
in Tools (Unavailable), and the facts in About Browser.

**How to reach Settings.** The Settings row on the home page, the sidebar's
Settings row (always visible, even when every other item is hidden or the
sidebar is collapsed), or by typing `about:preferences` (or `settings`) in the
address bar. The address bar route works even if every other entry is hidden.

### How this maps to Mozilla's code

Checked in the Firefox tree at `main` @ `49f8ea81` on 2026-12-03:

- `browser/components/preferences/preferences.xhtml` — the category list, one
  `moz-page-nav-button` per category.
- `browser/components/preferences/preferences.js` — pane registration.
- `browser/components/preferences/main.inc.xhtml` — pane content.
- `browser/components/preferences/searchResults.inc.xhtml` — the search results
  view.

These are XHTML, JavaScript and Fluent files, so adding Browser's own categories
is compatible with an artifact build. Nothing in this mockup has been built.

## Motion

The mockup moves, and the motion is part of the design rather than decoration.
Two libraries are inlined in `mockup/index.html`:

- **Motion** (motion.dev) 14.14.0 for anything that moves or resizes: popovers,
  dialogs, the Tools panel, pages, the sliding highlight, the window frame.
- **anime.js** 5.0.0 for the small things: button presses, icons, staggered
  rows, numbers, text.

**Motion Primitives** (motion-primitives.com) is a React component set, and this
mockup is plain HTML. Its interaction patterns were followed and written again
on the two libraries above; no code from it is in the mockup.

| Pattern from Motion Primitives | Where it is in the mockup | Library |
|---|---|---|
| Morphing Popover | Popovers grow out of the control that opened them. This is the "Grow from the button" choice in Pop-up animation; the default is a short fade | Motion |
| Morphing Dialog | Save as, Clear browsing data, Export calendar, Manage search engines, Update and the alarm ring grow out of the button that opened them, with the same choices | Motion |
| Animated Background | One highlight slides from the old item to the new one behind the active tab and the Settings category; hovering a category moves it there and back | Motion |
| Transition Panel | Pages and Settings panes slide in from the side they were reached from | Motion |
| Accordion | See more and the New alarm form open with a height animation | Motion |
| Animated Group | Suggestion rows, menu rows and homepage rows rise one after another | anime.js |
| Text Effect | The homepage heading rises one character at a time | anime.js |
| Animated Number | The "n of 9 items shown" counts and the zoom percentage count up or down | anime.js |

**Pop-up animation.** Settings → Accessibility → Pop-up animation has three
choices:

- **Fade in** (default): a 160 ms fade with a small scale, from the point
  nearest the control that opened it.
- **Grow from the button**: the full morph described above.
- **No animation**: popovers and dialogs appear and disappear at once, with no
  fading copy.

Reduce motion overrides all three.

Other motion: every button shrinks slightly while pressed and settles back
(anime.js); the reload icon spins; a ticked task pops; an alarm switch nudges;
the calendar grid slides when the month changes; toasts, the missed-alarm
banner and the Tools panel slide in; maximise and restore grow or shrink the
window frame.

Two rules apply everywhere:

- **Closing never waits.** A popover, menu, dialog or panel is hidden at once
  and a copy fades out in an overlay (`#fx`), so nothing is clickable while it
  disappears.
- **Nothing is left behind.** When an animation ends, the element returns to
  its plain styles, so layout and the reduce-motion switch are never affected
  by leftovers.

**Reduce motion stops all of it.** Settings → Accessibility → **Reduce motion**
and the system setting `prefers-reduced-motion` each switch off every CSS
transition, the alarm bell's shake and the whole motion layer. Switching it on
while something is moving stops that too and puts the element back to its plain
styles, so a half-open dialog, a held button or a count in progress never stays
frozen.

## Icons

The icons are **Phosphor Icons** 2.1.1 (MIT), 36 of them, in place of the
hand-drawn set the mockup had before. They are in the regular weight, with
three exceptions: the check mark is bold, the ringing bell in the alarm dialog
is duotone, and the tracking-protection shield has a regular and a filled form
(filled on Strict). They take the text colour of their row. The Calendar icon
is `calendar-blank` and the Alarms icon is `bell-simple`: Phosphor's plain
`calendar` shows a fixed 12, which reads as a wrong date, and its plain `bell`
fills in at 16 px. The engine logos in the search box are still placeholder
drawings, not the owners' marks.

## Decisions made without confirmation

The design questions were skipped, so these are the agent's calls. Each is easy
to change in the mockup.

1. The heading is the browser name (working name "Browser"). The reference showed
   a question instead.
2. The rows under the search box are quick actions, not personalised suggestions.
   The specification asks the homepage to avoid recommendations.
3. Sidebar items: New tab, Bookmarks, History, Downloads, Tools, Calendar, Alarms,
   See more, then TODAY with today's tasks and enabled alarms.
4. The search engine logo sits in the lower row of the search box, with a submit
   button on the right.
5. The engine menu also offers Bing, Google and Wikipedia. The specification names
   DuckDuckGo as the default and says the product should not be heavily
   customisable, so this one is worth a second look: it could be a fixed indicator.
6. The address bar searches with the selected engine when the text is not URL-like.
7. The window controls work: minimise, restore, maximise, close and reopen. This
   is here to show the states; the product will use the system title bar.
8. Settings shows seven of the fifteen categories in Mozilla's navigation. Not
   shown: Sync, Home (replaced by Browser's Home), Passwords & Autofill, Tabs
   Browsing, Languages, AI Features, Permissions & Data, Experimental Features
   and More from Mozilla. Passwords & Autofill and Languages were in the previous
   round and were removed because the mockup had nothing to show for them. Whether
   the product keeps them is an open decision.
9. Browser's categories sit above Mozilla's under a "Browser" heading.
10. "Reset to defaults" in Sidebar also restores the Today list, which sits in the
    next group.
11. Pop-up animation defaults to Fade in. The grow-from-the-button morph was
    reported as too much, so it is a choice in Settings instead of the default.
12. A popover opens beside the control that opened it. The side panel's Calendar
    and Alarms used to open theirs under the toolbar button, across the page.
13. The Calendar and Alarms icons are `calendar-blank` and `bell-simple` for the
    reason given under Icons.
14. Clicking the control that opened a popover again switches the popover off.
    A double click counts as one click, so it does not switch the popover off and
    straight back on. Before this, the side panel's Calendar and Alarms could not
    be switched off at all: the press closed the popover and the click reopened
    it.

## How it was checked

`checks/run-checks.sh` drives the mockup in headless Chromium and asserts a
visible change for each control. It needs Playwright with Chromium.

| Script | Checks | Covers |
|---|---|---|
| `verify-controls.js` | 76 | Layout, window states, startup, missed alarms, new tabs, sidebar and Tools positions, where each popover opens and that its button switches it off again, calendar, alarms, search, privacy, zoom, downloads, local data, updates, keyboard, overflow, script errors, the pinned Settings row, and 23 of the 52 settings. |
| `verify-layout.js` | 22 | No overflow at 1280×720 and 900×640, the restored window fits, the See more chevron and list, the pinned Settings row, the icon pack and motion libraries, and two audits: every `data-act` in the file has a handler, and no button in 27 visited states is without one. |
| `verify-settings.js` | 46 | The other 29 settings: homepage rows, sidebar items, tools, first day of the week, time format, diagnostics, HTTPS-Only Mode, cookies on exit, page zoom, pop-up animation, automatic updates. |
| `verify-motion.js` | 55 | What moves and what it starts from: the title characters, the sliding highlights, the three pop-up animation choices for popovers and dialogs, immediate closing with a fading copy, press feedback, no leftover inline styles, every drawn icon coming from the Phosphor table, and no network requests. Then a tour of everything that animates, run three ways: with Reduce motion on, with the system's reduce-motion setting on, and with motion on. In the first two nothing may start or run; in the third the same tour must animate. It also switches reduce motion on mid-dialog, mid-press and mid-count, and changes the system setting mid-animation. |

All 199 passed on 2026-12-03.

The checks wait for the motion to settle before they measure or count.
`REDUCED=1 design/checks/run-checks.sh` runs the first three again with the
system's "reduce motion" setting on; all 144 passed that way too. The motion
timings were checked in headless Chromium only. It has **not** been opened in
Firefox or Gecko. On Linux the fonts fall back, so Windows will show Times New
Roman and Segoe UI instead.

## Accessibility note

The placeholder colour (`#6c6a66` on `#2c2b28`) has a contrast ratio of about
2.6:1. That matches the reference but is below WCAG AA for text. Primary text is
about 13.5:1 and secondary text about 8.7:1. The Accessibility category adds a
focus ring and a reduce-motion switch; the product's real behaviour must be
tested with a screen reader, which has not been done here.
