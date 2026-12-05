# Third-party notices

`../mockup/index.html` is self-contained: the code and icons listed here are inlined in it so the
mockup opens offline. The licence texts in this folder are copied unchanged from the npm packages
named below.

| Inlined in the mockup | Version | Licence | Copyright | Licence text |
|---|---|---|---|---|
| anime.js | 5.0.0 | MIT | (c) 2025 Julian Garnier | `animejs-5.0.0-LICENSE.md` |
| Motion | 14.14.0 | MIT | (c) 2024 Motion B.V. | `motion-14.14.0-LICENSE.md` |
| framer-motion (bundled inside the Motion build) | 14.14.0 | MIT | (c) 2018 Framer B.V. | `framer-motion-14.14.0-LICENSE.md` |
| motion-dom (bundled inside the Motion build) | 14.14.0 | MIT | (c) 2024 Motion B.V. | `motion-dom-14.14.0-LICENSE.md` |
| motion-utils (bundled inside the Motion build) | 14.7.0 | MIT | (c) 2024 Motion B.V. | `motion-utils-14.7.0-LICENSE.md` |
| Phosphor Icons (`@phosphor-icons/core`) | 2.1.1 | MIT | (c) 2023 Phosphor Icons | `phosphor-icons-2.1.1-LICENSE` |

How they were built:

- anime.js and Motion were installed from npm, bundled with esbuild 0.24 into one script each
  (`anime.iife.min.js`, `motion.iife.min.js`), and pasted into the mockup. The Motion bundle
  contains the four Motion packages above; nothing else.
- The Phosphor icons were taken from `assets/<weight>/<name>.svg` in the package. Only the 36 icons
  the mockup uses are included, as path data in a `PH` table.
- Motion Primitives (motion-primitives.com) is **not** included. It is a React component set and the
  mockup is plain HTML, so only its interaction patterns were followed, and those were written again
  on top of Motion and anime.js. No file from that project is copied into the mockup, so no licence
  text for it is kept here.

The mockup's own code and the Browser design are project work. The engine logos shown in the search
box (DuckDuckGo, Google, Wikipedia) are placeholders drawn for the mockup and are not the
respective owners' marks.
