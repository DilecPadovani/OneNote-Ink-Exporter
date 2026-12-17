//! Windows metadata discovery. No export or page-content calls.
use crate::model::Kind;
use std::path::Path;

fn bridge(request: serde_json::Value) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    use std::{fs, process::Command};
    let temp = tempfile::tempdir().map_err(|e| e.to_string())?;
    let script = temp.path().join("bridge.ps1");
    let input = temp.path().join("request.json");
    let output = temp.path().join("result.txt");
    fs::write(&script, include_str!("onenote_bridge.ps1")).map_err(|e| e.to_string())?;
    fs::write(&input, request.to_string()).map_err(|e| e.to_string())?;
    // Use the system Windows PowerShell executable, not an arbitrary PATH executable.
    let root = std::env::var_os("SystemRoot").ok_or("SystemRoot is missing")?;
    let powershell = std::path::PathBuf::from(root)
        .join("System32")
        .join("WindowsPowerShell")
        .join("v1.0")
        .join("powershell.exe");
    let result = Command::new(powershell)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-STA",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(&script)
        .arg(&input)
        .arg(&output)
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .output()
        .map_err(|e| format!("Could not start the Windows OneNote bridge: {e}"))?;
    if !result.status.success() {
        return Err(format!(
            "OneNote bridge: {}",
            String::from_utf8_lossy(&result.stderr).trim()
        ));
    }
    fs::read_to_string(output).map_err(|e| format!("OneNote returned no result: {e}"))
}

pub(super) fn hierarchy() -> Result<String, String> {
    bridge(serde_json::json!({"operation":"hierarchy"}))
}

pub(super) fn hyperlink(id: &str) -> Result<String, String> {
    bridge(serde_json::json!({"operation":"hyperlink", "id":id}))
}

pub(super) fn publish(id: &str, output: &Path, kind: Kind) -> Result<(), String> {
    // Select the native OneNote binary format.
    let format = match kind {
        Kind::Notebook => 1,             // .onepkg
        Kind::Section | Kind::Page => 0, // .one

        Kind::Group => {
            return Err("Section group export requires exporting its sections.".into());
        }
    };

    if !output.is_absolute() {
        return Err("Output path must be absolute.".into());
    }

    if output.exists() {
        return Err("Output already exists.".into());
    }

    let path = output.to_str().ok_or("Output path is not valid UTF-8.")?;

    let expected_extension = if format == 1 { "onepkg" } else { "one" };

    if !output
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case(expected_extension))
    {
        return Err(format!("Expected a .{expected_extension} output file."));
    }

    // Invoke the existing PowerShell bridge.
    bridge(serde_json::json!({
        "operation": "publish",
        "id": id,
        "path": path,
        "format": format as i32
    }))
    .map_err(|e| format!("OneNote powershell bridge failed: {e}"))?;
    // Verify that OneNote created the binary file.
    if !output.is_file() {
        return Err("OneNote did not create the published file.".into());
    }

    Ok(())
}
