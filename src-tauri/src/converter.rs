//! Export orchestration. Each conversion writes into its own new folder.
use crate::model::{Kind, Source};
use onenote_parser::fs::native_fs::NativeFs;
use std::{
    fs,
    path::{Path, PathBuf},
};
use typed_path::NativePath;

fn safe_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| {
            if c.is_control() || "<>:\"/\\|?*".contains(c) {
                '_'
            } else {
                c
            }
        })
        .take(80)
        .collect();
    let trimmed = clean.trim_matches(|c: char| c == '.' || c.is_whitespace());
    // Prefix keeps Windows reserved device names, e.g. CON, safe.
    format!(
        "Export - {}",
        if trimmed.is_empty() {
            "Untitled"
        } else {
            trimmed
        }
    )
}

fn is_remote_path(path: &str) -> bool {
    url::Url::parse(path.trim())
        .map(|url| matches!(url.scheme(), "http" | "https"))
        .unwrap_or(false)
}

fn allocate_output(root: &Path, label: &str) -> Result<PathBuf, String> {
    let stem = safe_name(label);
    for i in 1..=10_000 {
        let name = if i == 1 {
            stem.clone()
        } else {
            format!("{stem} ({i})")
        };
        let path = root.join(name);
        match fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Cannot create output folder: {e}")),
        }
    }
    Err("Too many exports with the same name.".into())
}

fn html(input: &Path, output: &Path, page_guid: Option<&str>) -> Result<(), String> {
    let ext = input
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(ext.as_str(), "one" | "onetoc2" | "onepkg") {
        return Err("Expected a .one, .onetoc2 or .onepkg file.".into());
    }
    if !input.is_file() {
        return Err(format!("Input file not found: {}", input.display()));
    }
    let options = one2html::Options {
        warnings: false,
        ..Default::default()
    };
    let input = NativePath::new(input.as_os_str().as_encoded_bytes()).to_typed_path();
    let output = NativePath::new(output.as_os_str().as_encoded_bytes()).to_typed_path();
    let result = match page_guid {
        Some(guid) => one2html::convert_page(input, output, options, NativeFs {}, guid),
        None => one2html::convert(input, output, options, NativeFs {}),
    };
    result.map_err(|e| format!("{e:#}"))
}

/// Resolve an original section or notebook TOC. Never ask OneNote to publish.
fn resolve_live_path(raw: &str, kind: Kind) -> Result<PathBuf, String> {
    if raw.trim().is_empty() {
        return Err("OneNote did not expose a local file path. Download the original binary file and add it manually.".into());
    }
    let mut path = PathBuf::from(raw);
    if !path.is_absolute() && raw.to_ascii_lowercase().starts_with("file:") {
        path = url::Url::parse(raw)
            .map_err(|e| e.to_string())?
            .to_file_path()
            .map_err(|_| "Invalid local file URL from OneNote.")?;
    }
    if !path.is_absolute() {
        return Err(format!(
            "No accessible local file path: {raw}. Download the original .one or .onepkg first; cloud download is not implemented."
        ));
    }
    if kind == Kind::Notebook && path.is_dir() {
        let preferred = path.join("Open Notebook.onetoc2");
        if preferred.is_file() {
            path = preferred;
        } else {
            let mut toc = Vec::new();
            for entry in fs::read_dir(&path).map_err(|e| e.to_string())? {
                let p = entry.map_err(|e| e.to_string())?.path();
                if p.is_file()
                    && p.extension()
                        .and_then(|e| e.to_str())
                        .is_some_and(|e| e.eq_ignore_ascii_case("onetoc2"))
                {
                    toc.push(p);
                }
            }
            if toc.len() != 1 {
                return Err(format!(
                    "Cannot locate a unique notebook .onetoc2 in {}. Select its sections instead.",
                    path.display()
                ));
            }
            path = toc.pop().unwrap();
        }
    }
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let valid = match kind {
        Kind::Page | Kind::Section => ext == "one",
        Kind::Notebook => ext == "onetoc2" || ext == "onepkg",
        Kind::Group => false,
    };
    if !valid || !path.is_file() {
        return Err(format!(
            "Original OneNote binary file is unavailable: {}. Select a saved local file or download the notebook first.",
            path.display()
        ));
    }
    Ok(path)
}

pub fn convert(source: Source, output: &str) -> Result<String, String> {
    let root = Path::new(output.trim());
    if !root.is_absolute() || !root.is_dir() {
        return Err("Choose an existing, absolute output folder.".into());
    }

    let (input, page_guid, label) = match source {
        Source::File { path } => {
            let path = PathBuf::from(path);
            if !path.is_absolute() || !path.is_file() {
                return Err("Select an existing, absolute OneNote file path.".into());
            }
            let label = if path.extension().and_then(|e| e.to_str()) == Some("onetoc2") {
                path.parent()
                    .and_then(Path::file_name)
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned()
            } else {
                path.file_stem()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned()
            };
            (path, None, label)
        }
        Source::OneNote {
            id,
            kind,
            name,
            path,
            page_guid,
        } => {
            // Check whether the OneNote path is remote.
            let remote = url::Url::parse(path.trim())
                .map(|url| matches!(url.scheme(), "http" | "https"))
                .unwrap_or(false);

            if remote {
                // Choose the native OneNote binary format.
                let extension = match kind {
                    Kind::Notebook => "onepkg",
                    Kind::Section | Kind::Page => "one",
                    Kind::Group => {
                        return Err("Section group export is not implemented.".into());
                    }
                };

                // Create a temporary directory.
                let temp = tempfile::tempdir().map_err(|e| e.to_string())?;

                let temp_path = temp.path().join(format!("export{name}.{extension}"));

                // Export the remote item using OneNote COM.
                crate::onenote::publish(
                    &id,
                    &temp_path
                        .to_str()
                        .ok_or("Failed to convert temp path to string")?,
                    kind,
                )?;

                // Restart convert() with the local temporary path.
                return convert(
                    Source::OneNote {
                        id,
                        kind,
                        name,
                        path: temp_path.to_string_lossy().into_owned(),
                        page_guid,
                    },
                    output,
                );
            }

            let input = resolve_live_path(&path, kind)?;
            // The queue already resolved the stable page GUID. No COM in this module.
            let guid = if kind == Kind::Page {
                Some(page_guid.filter(|g| !g.trim().is_empty()).ok_or(
                    "Missing page GUID. Refresh the notebook browser and add this page again.",
                )?)
            } else {
                None
            };
            (input, guid, name)
        }
    };
    let folder = allocate_output(root, &label)?;
    match html(&input, &folder, page_guid.as_deref()) {
        Ok(()) => Ok(folder.to_string_lossy().into_owned()),
        Err(err) => {
            // This folder was created exclusively for this conversion; leave existing exports untouched.
            let cleanup = fs::remove_dir_all(&folder);
            if let Err(e) = cleanup {
                return Err(format!("{err}; partial output could not be removed: {e}"));
            }
            Err(err)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn section_and_page_use_original_file() {
        let dir = tempfile::tempdir().unwrap();
        let original = dir.path().join("My notes.one");
        fs::write(&original, b"test fixture").unwrap();
        let raw = original.to_str().unwrap();
        assert_eq!(resolve_live_path(raw, Kind::Section).unwrap(), original);
        assert_eq!(resolve_live_path(raw, Kind::Page).unwrap(), original);
        let url = url::Url::from_file_path(&original).unwrap();
        assert_eq!(
            resolve_live_path(url.as_str(), Kind::Section).unwrap(),
            original
        );
        assert!(resolve_live_path("https://example.com/Notebook/Math.one", Kind::Section).is_err());
        assert!(resolve_live_path("", Kind::Section).is_err());
    }
    #[test]
    fn notebook_uses_existing_toc() {
        let dir = tempfile::tempdir().unwrap();
        let toc = dir.path().join("Open Notebook.onetoc2");
        fs::write(&toc, b"test fixture").unwrap();
        assert_eq!(
            resolve_live_path(dir.path().to_str().unwrap(), Kind::Notebook).unwrap(),
            toc
        );
        fs::remove_file(toc).unwrap();
        assert!(resolve_live_path(dir.path().to_str().unwrap(), Kind::Notebook).is_err());
    }
    #[test]
    fn parallel_jobs_with_same_name_get_distinct_output_dirs() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let barrier = std::sync::Barrier::new(8);
        let folders = std::thread::scope(|scope| {
            let handles: Vec<_> = (0..8)
                .map(|_| {
                    scope.spawn(|| {
                        barrier.wait();
                        allocate_output(root, "Same section").unwrap()
                    })
                })
                .collect();
            handles
                .into_iter()
                .map(|h| h.join().unwrap())
                .collect::<std::collections::HashSet<_>>()
        });
        assert_eq!(folders.len(), 8);
        assert!(
            folders
                .iter()
                .all(|p| p.is_dir() && p.parent() == Some(root))
        );
    }
    #[test]
    fn output_names_are_safe_and_unique() {
        let dir = tempfile::tempdir().unwrap();
        let first = allocate_output(dir.path(), "../CON:bad?").unwrap();
        let second = allocate_output(dir.path(), "../CON:bad?").unwrap();
        assert_ne!(first, second);
        assert_eq!(first.parent(), Some(dir.path()));
        assert!(
            first
                .file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("Export - ")
        );
    }
}
