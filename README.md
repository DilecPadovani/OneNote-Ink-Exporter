<p align="center">
  <img src="src-tauri/icons/icon.png" alt="NoteExport logo" width="128" />
</p>

<h1 align="center">NoteExport</h1>

<p align="center">
  <strong>Your notes. Beyond OneNote.</strong>
</p>

<p align="center">
  <a href="https://github.com/DilecPadovani/OneNote-Ink-Exporter/releases/latest"><img src="https://img.shields.io/github/v/release/DilecPadovani/OneNote-Ink-Exporter?label=Release&color=742774" alt="Latest release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue.svg" alt="GPL-3.0 license" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS-lightgrey" alt="Windows and macOS" />
</p>

NoteExport is a free, open-source desktop application for exporting Microsoft OneNote notebooks, sections and pages to HTML. NoteExport is built upon the excellent work of [msiemens](https://github.com/msiemens) and the following open-source Rust libraries:
- [onenote.rs](https://github.com/msiemens/onenote.rs) — Parsing and extracting the binary content from Microsoft OneNote proprietary files.
- [one2html](https://github.com/msiemens/one2html) — Converting OneNote content into HTML to preserve handwritten ink, drawings, images, text formatting and the original page layout, making your notes accessible outside OneNote. Exported HTML can also be printed to PDF using a web browser.


<h2>Demonstrations</h2>

<table>
    <tr>  
      <td align="center" width="50%">
        <b>The app can connect to onenote to retrieve user's Notebooks</b>
        <br>
        <i align="center" style="color: gray;">it is required for OneNote to be installed</i>    
      </td>
      <td align="center" width="50%">
        <b>Indipendent .one files can be Drag and Dropped</b>
      </td>
  </tr>
  <tr>  
      <td align="center" width="50%">
        <video src="https://github.com/user-attachments/assets/74c2e1f2-c73b-4291-a0b8-32aede55df5d" controls></video>
      </td>
      <td align="center" width="50%">
        <video src="https://github.com/user-attachments/assets/cbd9c9eb-7ea4-4f99-9831-683d732f71ce" controls></video>
      </td>
        
  </tr>
</tr>
   <td align="center" width="50%">
      <b>Each page of a Notebook has it's own HTML. In addition, as seen in the video below, it is possible to have an HTML with a sidebar to select the pages</b>
    </td>
    <tr>
  </tr>
    <td align="center" width="50%">
      <video src="https://github.com/user-attachments/assets/5be126c6-62b8-43c7-9cc5-9fec82ad7e2e" controls></video>
    </td>
  </tr>
</table>



## Installation

### Option 1 — GitHub Releases (Windows, maybe macOS in the future)

1. Visit the [GitHub Releases page](https://github.com/DilecPadovani/OneNote-Ink-Exporter/releases/latest).
2. Download the installer for your operating system:
   - **Windows:** `.msi` .
   <!-- - **macOS:** `.dmg` (when available). -->
3. Run the installer and launch NoteExport.

### Option 2 — WinGet (Windows)

Once the package is published in the WinGet catalog, open PowerShell or Windows Terminal and run:

```powershell
winget install --id org.NoteExport.desktop --exact
```

To update NoteExport:

```powershell
winget upgrade --id org.NoteExport.desktop --exact
```

> WinGet availability is currently pending. Follow the [package submission](https://github.com/microsoft/winget-pkgs/pull/507502) for its status. In the meantime, install via GitHub Releases.

## License

NoteExport is licensed under the [GNU General Public License v3.0](LICENSE).

NoteExport is an independent project and is not affiliated with or endorsed by Microsoft.
