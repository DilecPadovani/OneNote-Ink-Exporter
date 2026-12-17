use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")] // lowercase for JSON serialization to give tauri
pub enum Kind {
    Notebook,
    Group,
    Section,
    Page,
}

// This struct rappresent the XML that ONENOTE gives with $oneNote.GetHierarchy("", 4, [ref]$hierarchy, 2)
#[derive(Debug, Serialize)]
pub struct NoteNode {
    pub id: String,
    pub kind: Kind,
    pub name: String,
    pub path: String,
    pub children: Vec<NoteNode>,
}

// This enum says How was the source selected? via the UI (File) or via OneNote COM (Live)
#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Source {
    // This represents a file that NoteExport can access directly, without going through OneNote COM, it is provied by the user through the UI.
    File {
        path: String,
    },
    // This represents something selected from the notebook hierarchy discovered through OneNote COM.
    OneNote {
        #[serde(rename = "id")]
        _id: String,
        kind: Kind,
        name: String,
        path: String,
        #[serde(rename = "pageGuid", default)]
        page_guid: Option<String>,
    },
}

#[repr(i32)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PublishFormat {
    OneNote = 0,
    OneNotePackage = 1,
    // Mhtml = 2,
    // Pdf = 3,
    // Xps = 4,
    // Word = 5,
    // Emf = 6,
    // Html = 7,
    // OneNote2007 = 8,
}
