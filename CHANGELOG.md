# Changelog

## 0.1.4 — Streamlined workspace

- Remove redundant ribbon and Local workspace label.
- Show the drop area only for an empty queue, keeping global native drop active.
- Keep two independently scrolling panes and a fixed compact HTML export footer.
- Preserve worker controls, progress and theme switching; remove the warnings option from UI and IPC.
- Separate workspace state from presentation and replace overlapping CSS with one stylesheet.

## 0.1.3 — Parallel export queue

- Add bounded concurrent job scheduling using existing Rust blocking workers.
- Add worker selector, active-job count, completion-based progress and elapsed time.
- Preserve fixed window chrome and direct binary conversion without COM.
- Test scheduling, failure isolation and sequential fallback; add Rust output collision test.

## 0.1.2 — Original-file conversion and integrated window chrome

- Remove binary publishing from both Windows backends.
- Default to compatible PowerShell metadata discovery, retain experimental native COM.
- Carry original section paths and resolve selected page GUIDs before conversion.
- Add local one2html page-selection extension and stable Rust feature workaround.
- Add fixed custom title bar, window controls, drag region and scrollable workspace; preserve native macOS window decorations.
- Add queue and renderer preparation tests and direct-path Rust tests.

## 0.1.1

- Introduced experimental native Windows COM integration.

## 0.1.0

- Initial Tauri/React GUI, file drop, queue, notebook browser and HTML export.
