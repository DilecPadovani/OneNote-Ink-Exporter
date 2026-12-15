import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// A structural fixture exercises the build-time patch without registry/network access.
// This is not a test of Rust compilation or actual page rendering.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('renderer setup copies upstream locally, preserves registry and is idempotent',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'noteexport-setup-'));
  try {
    const root=path.join(temp,'app'), home=path.join(temp,'cargo');
    const source=path.join(home,'registry','src','index-test','one2html-2.0.1');
    const manifest=path.join(root,'src-tauri','Cargo.toml');
    fs.mkdirSync(path.join(root,'scripts'),{recursive:true});
    fs.mkdirSync(path.join(root,'src-tauri'),{recursive:true});
    fs.mkdirSync(path.join(source,'src'),{recursive:true});
    fs.copyFileSync(path.join(project,'scripts','prepare-local-renderer.mjs'),path.join(root,'scripts','prepare-local-renderer.mjs'));
    fs.writeFileSync(manifest,'[dependencies]\none2html = { version = "=2.0.1", default-features = false, features = ["bin"] }\n');
    const section='impl Renderer {\n    pub fn render(&mut self, section: &Section, output_dir: TypedPath, options: Options, fs: impl FileSystem) -> Result<TypedPathBuf> {\n        let section_dir = output_dir.join("section");\n        for page_series in section.page_series() {\n            for page in page_series.pages() {\n                let title = page.title_text();\n            }\n        }\n        if options.warnings && !warnings.is_empty() { }\n        Ok(section_dir)\n    }\n}\n';
    const lib='pub fn convert(path: TypedPath) -> Result<()> {\n    match path.extension().map(String::from_utf8_lossy).as_deref() { _ => () };\n    Ok(())\n}\n';
    fs.writeFileSync(path.join(source,'src','section.rs'),section);
    fs.writeFileSync(path.join(source,'src','lib.rs'),lib);
    const setup=()=>execFileSync(process.execPath,[path.join(root,'scripts','prepare-local-renderer.mjs')],{env:{...process.env,CARGO_HOME:home}});
    setup();
    const vendor=path.join(root,'src-tauri','vendor','one2html');
    const patched=fs.readFileSync(path.join(vendor,'src','section.rs'),'utf8');
    assert.match(patched,/pub\(crate\) fn render_selected/);
    assert.match(patched,/count != 1/);
    assert.match(patched,/page_guid\.is_some_and/);
    assert.match(fs.readFileSync(path.join(vendor,'src','lib.rs'),'utf8'),/pub fn convert_page/);
    assert.match(fs.readFileSync(manifest,'utf8'),/path = "vendor\/one2html"/);
    assert.equal(fs.readFileSync(path.join(source,'src','section.rs'),'utf8'),section);
    setup();
    assert.equal(fs.readFileSync(path.join(vendor,'src','section.rs'),'utf8'),patched);
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});
