# Pure Spoiler Blocker: network check

**✅ 0 network requests made by the extension**

Last run: 2026-12-06. Extension version: 1.5.1. Built from [qwemort/pure-spoiler-shield@1e75347](https://github.com/qwemort/pure-spoiler-shield/tree/1e753477b2b6e1423ea0bda12cb5ee53e575189c). [Run log](https://github.com/qwemort/pure-guides/actions/runs/47646888686).

How it works (every week, automatically, code: [tools/privacy-proof.mjs](../tools/privacy-proof.mjs)):

1. The extension is built from its public source and loaded into a real Chromium browser.
2. **Self-test:** the extension's background script sends one test request on purpose. The check is valid only if the detector sees it. Result: seen ✅.
3. With a spoiler shield turned on, the browser opens: YouTube, YouTube home, Reddit, X, extension popup, extension welcome page.
4. Every request started by the extension is counted: from its background script, from its code running on those pages (detected by the call stack), and from its own windows.

Requests by the extension: **0**

Word-matching tests on the same source: **238 passed, 0 failed** ([tests/words-test.mjs](https://github.com/qwemort/pure-spoiler-shield/blob/main/tests/words-test.mjs)).

Pages themselves (YouTube, Reddit, X) of course make their own requests; those are not the extension's and are not counted.
