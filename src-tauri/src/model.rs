use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind { Notebook, Group, Section, Page }

#[derive(Debug, Serialize)]
pub struct NoteNode {
    pub id: String,
    pub kind: Kind,
    pub name: String,
    pub path: String,
    pub children: Vec<NoteNode>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Source {
    File { path: String },
    Live {
        #[serde(rename = "id")]
        _id: String,
        kind: Kind,
        name: String,
        path: String,
        #[serde(rename = "pageGuid", default)]
        page_guid: Option<String>,
    },
}
