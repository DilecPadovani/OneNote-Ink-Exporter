// Build-time setup only. Copies one2html 2.0.1 into this project and adds page filtering.
// Never modifies the Cargo registry or user notes. No PowerShell is used for conversion.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tauri = path.join(root, 'src-tauri');
const manifest = path.join(tauri, 'Cargo.toml');
const vendor = path.join(tauri, 'vendor', 'one2html');
const marker = path.join(vendor, '.noteexport-page-filter-v1');
let toml = fs.readFileSync(manifest, 'utf8');
const dependency = /^one2html\s*=\s*\{[^\r\n]*\}\s*$/m;
if (!dependency.test(toml)) throw new Error('Cannot locate the one2html dependency in src-tauri/Cargo.toml. No files changed.');

function replaceOnce(text, pattern, replacement, label) {
  const matches = text.match(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g')) || [];
  if (matches.length !== 1) throw new Error(`Unexpected one2html 2.0.1 source: ${label} matched ${matches.length} times.`);
  return text.replace(pattern, replacement);
}

if (!fs.existsSync(marker)) {
  if (fs.existsSync(vendor)) throw new Error(`Unexpected existing ${vendor}. Move it aside first; it will not be overwritten.`);
  const registry = path.join(process.env.CARGO_HOME || path.join(os.homedir(), '.cargo'), 'registry', 'src');
  function findSource() {
    if (!fs.existsSync(registry)) return undefined;
    return fs.readdirSync(registry, {withFileTypes:true}).filter(x=>x.isDirectory())
      .map(x=>path.join(registry,x.name,'one2html-2.0.1'))
      .find(x=>fs.existsSync(path.join(x,'src','section.rs')));
  }
  let source = findSource();
  if (!source) {
    console.log('Fetching the existing Cargo dependencies...');
    execFileSync('cargo',['fetch','--manifest-path',manifest],{stdio:'inherit'});
    source = findSource();
  }
  if (!source) throw new Error('one2html 2.0.1 registry source was not found. Run cargo fetch and try again.');
  const sectionFile = path.join(source,'src','section.rs');
  const libFile = path.join(source,'src','lib.rs');
  let section = fs.readFileSync(sectionFile,'utf8').replace(/\r\n/g,'\n');
  let lib = fs.readFileSync(libFile,'utf8').replace(/\r\n/g,'\n');
  // Keep the upstream render signature for notebook/section callers. Route to a new internal method.
  section = replaceOnce(section,/\) -> Result<TypedPathBuf> \{\n\s*let section_dir =/,`) -> Result<TypedPathBuf> {
        self.render_selected(section, output_dir, options, fs, None)
    }

    pub(crate) fn render_selected(
        &mut self,
        section: &Section,
        output_dir: TypedPath,
        options: Options,
        fs: impl FileSystem,
        page_guid: Option<&str>,
    ) -> Result<TypedPathBuf> {
        fn matches_id(stored: &str, wanted: &str) -> bool {
            stored.trim_matches(|c| c == '{' || c == '}').eq_ignore_ascii_case(wanted)
        }
        if let Some(guid) = page_guid {
            let count = section.page_series().iter().flat_map(|s| s.pages().iter())
                .filter(|p| matches_id(p.link_target_id(), guid)).count();
            if count != 1 {
                return Err(color_eyre::eyre::eyre!("Expected exactly one page matching GUID {}, found {}. Check that the local section is saved and refresh the OneNote browser.", guid, count));
            }
        }
        let section_dir =`,'section renderer');
  section = replaceOnce(section,/for page in page_series\.pages\(\) \{/,`for page in page_series.pages() {
                if page_guid.is_some_and(|guid| !matches_id(page.link_target_id(), guid)) { continue; }`,'page loop');
  // Do not leak other page names through the section-wide diagnostic report when exporting one page.
  section = replaceOnce(section,/if options\.warnings && !warnings\.is_empty\(\) \{/, 'if page_guid.is_none() && options.warnings && !warnings.is_empty() {','warnings report');
  if (!/pub fn convert\(/.test(lib) || /pub fn convert_page\(/.test(lib)) throw new Error('Unexpected public converter API.');
  lib = replaceOnce(lib,/path\.extension\(\)\.map\(String::from_utf8_lossy\)\.as_deref\(\)/,
    'path.extension().map(|ext| String::from_utf8_lossy(ext).to_ascii_lowercase()).as_deref()', 'case-insensitive extension dispatch');
  lib += `
/// Parse an original section and render only the page with the supplied link-target GUID.
/// The whole section is parsed; only the selected page is rendered. Section-wide warning pages are omitted.
pub fn convert_page(
    path: TypedPath,
    output_dir: TypedPath,
    options: Options,
    fs: impl FileSystem,
    page_guid: &str,
) -> Result<()> {
    let parser = Parser::new_with_fs(fs);
    let section = parser.parse_section(path)?;
    section::Renderer::new().render_selected(&section, output_dir, options, fs, Some(page_guid))?;
    Ok(())
}
`;
  // Copy complete upstream sources and licenses; retain local copy for future development.
  fs.mkdirSync(path.dirname(vendor),{recursive:true});
  const staging = fs.mkdtempSync(path.join(path.dirname(vendor),'.prepare-'));
  try {
    fs.cpSync(source,staging,{recursive:true});
    fs.writeFileSync(path.join(staging,'src','section.rs'),section);
    fs.writeFileSync(path.join(staging,'src','lib.rs'),lib);
    fs.writeFileSync(path.join(staging,path.basename(marker)),'NoteExport page filter v1\n');
    fs.renameSync(staging,vendor);
  } finally {
    if (fs.existsSync(staging)) fs.rmSync(staging,{recursive:true,force:true});
  }
}
// Change only the relevant dependency. Keep the bin workaround for indicatif.
toml = toml.replace(dependency,'one2html = { path = "vendor/one2html", default-features = false, features = ["bin", "native-fs", "onepkg"] }');
if (!/^url\s*=/m.test(toml)) {
  if (!/^\[dependencies\]\s*$/m.test(toml)) throw new Error('Missing dependencies table.');
  toml = toml.replace(/^\[dependencies\]\s*$/m,'[dependencies]\nurl = "2"');
}
fs.writeFileSync(manifest,toml);
console.log('Local renderer ready. Run npm.cmd run tauri dev.');
