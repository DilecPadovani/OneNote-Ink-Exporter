# NoteExport 0.1.4

Cross-platform OneNote exporter built with Rust, Tauri 2, React and Fluent UI. It reads original OneNote binary files and generates HTML, including SVG ink and associated assets. No persistent note cache, Python or OneNote publishing is used.

## Run

Extract the archive into a new directory. On Windows, use **native PowerShell**, not WSL, to access desktop OneNote. Install Node.js 22+ (npm), stable Rust with the MSVC toolchain, Microsoft C++ Build Tools, Windows SDK and WebView2.

```powershell
npm.cmd install --include=dev
npm.cmd run tauri dev
```

On macOS, install the Xcode command line tools, Node.js and stable Rust, then use `npm install --include=dev` and `npm run tauri dev`. Local file conversion is cross-platform; live OneNote browsing is Windows-only. Linux requires the usual Tauri system dependencies.

Build installers on their respective platforms with `npm run tauri build` (`npm.cmd` on Windows). The included GitHub Actions workflow builds Windows and universal macOS packages. Signing and notarization are not configured.

### Renderer setup

The `pretauri` npm lifecycle automatically runs `scripts/prepare-local-renderer.mjs`. It locates the pinned one2html 2.0.1 crate (fetching dependencies if necessary), copies it into `src-tauri/vendor/one2html`, applies the page-selection extension and updates the local manifest. The registry source and original notes remain untouched. This is build-time dependency preparation, not a note cache. The copied crate retains its MIT license. Keep generated lockfiles and patched vendor sources for reproducible builds; the vendor directory is ignored by default.

For direct Cargo commands, prepare the renderer and frontend first:

```powershell
npm.cmd run prepare:renderer
npm.cmd run build
cargo test --manifest-path src-tauri/Cargo.toml
```

## Use

1. Drop `.one`, `.onetoc2` or `.onepkg` files anywhere in the window, or use **Browse files**. When the first job is added, the drop area becomes the conversion queue. Use the queue's plus button to browse for more files, its trash button to clear the queue, or drop additional files. Removing the last job restores the drop area.
2. On Windows, click **Connect to OneNote** in the right pane. Search and expand the notebook tree; add notebooks, sections or pages using the plus buttons or multi-selection. OneNote provides only names, original paths and stable page identity. Conversion never calls COM.
3. Choose an existing output folder in the fixed footer, select the number of workers and click **Export**. Each job gets a unique `Export - ...` directory. Failed jobs remove their own partial directory, not previous exports. Failed entries can be retried.
4. Open an exported job's destination using its folder button. Keep the HTML and associated assets together.

The title bar and export footer stay fixed, with independently scrolling queue and notebook tree. Light/dark switching remains in the integrated title bar; macOS keeps native window controls. The footer displays progress, elapsed time and errors. The format is labelled HTML, and warning-report output is disabled (conversion errors still appear in the queue).

## Conversion sources

| Source | Rust conversion |
| --- | --- |
| Dropped .one | Original section |
| Dropped .onetoc2 / .onepkg | Original notebook |
| Live local section | Original .one path |
| Live local page | Original section + exact page GUID; only selected page rendered |
| Live local notebook | Existing .onetoc2 or .onepkg |
| Cloud-only or missing local file | Error; obtain original binary file separately |

A live notebook directory must contain `Open Notebook.onetoc2` or a unique `.onetoc2`; otherwise select its sections. Page IDs are resolved via `GetHyperlinkToObject` when added to the queue. A zero or ambiguous GUID match fails rather than exporting the whole section. Refresh and re-add moved pages. Newly edited or unsynced content may not be present in the saved file. The app does not force a save or modify notes.

## Parallel conversion

Select one worker for sequential processing, or up to eight workers (bounded by the reported logical processor count). The default is four or fewer on small machines. The scheduler launches independent Rust blocking jobs and updates progress on completion. Output directories are reserved atomically. One notebook job or section still parses sequentially internally; multiple pages from one section may repeat parsing. More workers can increase memory usage and disk contention. No Rayon dependency is required.

## Windows discovery

PowerShell is the compatible default for metadata discovery only; the native Rust COM backend is experimental because late binding failed with `0x8002801D` on the tested Windows installation. No `Publish()` or `GetPageContent()` is called. Temporary metadata request/result files are removed on normal return. A crash may leave them in the system temp folder.

Opt into native COM only for testing:

```powershell
$env:NOTEEXPORT_ONENOTE_BACKEND = 'native'
npm.cmd run tauri dev
```

To restore the compatible default, stop the app and set the variable to `powershell` or remove it. There is no automatic retry through a different backend.

## Source layout

```text
src/
  App.tsx                 Declarative application layout and theme
  hooks/useWorkspace.ts   Selection, discovery, queue and export orchestration
  components/
    TitleBar.tsx          Window controls and theme switch
    DropZone.tsx          Empty queue and file import
    Queue.tsx             Jobs, errors and queue actions
    NotebookBrowser.tsx   Searchable notebook tree
    ExportFooter.tsx      Persistent settings, progress and export action
  api.ts                  Tauri command wrappers
  model.ts                Data model and tree utilities
  parallel.ts             Bounded worker scheduler
  styles.css              Single theme and layout stylesheet
src-tauri/
  src/main.rs             Tauri commands / blocking workers
  src/model.rs            Serialized models
  src/converter.rs        Original-file conversion
  src/onenote.rs          Metadata discovery and page GUID resolution
  src/onenote/            Windows native and PowerShell metadata backends
  capabilities/           Window and dialog permissions
  tauri.conf.json         Integrated custom window chrome
  tauri.macos.conf.json   Native macOS window decorations
scripts/                  Build-time local renderer setup
tests/                    Offline model, scheduler and renderer setup tests
```

## Verification and limits

Run `npm test` for offline model, scheduler and synthetic renderer-setup tests. `npm run build` performs a full frontend type check and production build after installation. Native tests run after renderer preparation (see above).

This revision was checked with the 11 offline tests, TypeScript syntax diagnostics, configuration parsing and CSS parsing. An isolated headless-browser layout check was attempted but timed out. The delivery environment has no Rust toolchain or dependency registry access; full frontend compilation, rendered layout, desktop build, live Windows integration, actual export and macOS visuals remain to be verified on target systems.

Suggested smoke test: drop a known local section, verify that the queue replaces the drop area, drop a second file, remove all jobs, reconnect the tree, select a single page, export, and compare the output. Fill both panes, scroll them independently, resize/maximize, and verify that the title bar and export footer never move. Try 1 versus 4 workers on independent files with fresh output directories. Check the theme switch and all window controls.

No cloud download or authentication, native PDF output or pressure-sensitive ink rendering is implemented. Unsupported/password-protected files may fail. The pinned parser is 2.1.1 and the renderer is one2html 2.0.1 with the `bin` feature workaround for indicatif.

## Upstream references

- https://github.com/msiemens/onenote.rs/tree/v2.1.1
- https://github.com/msiemens/one2html/tree/v2.0.1
- https://learn.microsoft.com/en-us/office/client-developer/onenote/application-interface-onenote
- https://v2.tauri.app/learn/window-customization/
