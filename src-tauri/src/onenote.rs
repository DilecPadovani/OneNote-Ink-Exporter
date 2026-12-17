//! Read-only Windows desktop integration. Local file conversion is independent of COM.
use crate::model::{Kind, NoteNode};

#[cfg(target_os = "windows")]
mod native;
#[cfg(target_os = "windows")]
mod powershell;

// PowerShell metadata discovery is the compatible default; native COM is opt-in.
#[cfg(target_os = "windows")]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Backend {
    Native,
    PowerShell,
}

#[cfg(target_os = "windows")]
impl Backend {
    fn parse(value: Option<&str>) -> Result<Self, String> {
        match value {
            Some("native") => Ok(Self::Native),
            None | Some("powershell") => Ok(Self::PowerShell),
            Some(_) => Err("NOTEEXPORT_ONENOTE_BACKEND must be native or powershell.".into()),
        }
    }

    fn selected() -> Result<Self, String> {
        match std::env::var("NOTEEXPORT_ONENOTE_BACKEND") {
            Ok(value) => Self::parse(Some(&value)),
            Err(std::env::VarError::NotPresent) => Self::parse(None),
            Err(e) => Err(format!("Invalid NOTEEXPORT_ONENOTE_BACKEND: {e}")),
        }
    }

    fn hierarchy(self) -> Result<String, String> {
        match self {
            Self::Native => native::hierarchy(),
            Self::PowerShell => powershell::hierarchy(),
        }
    }

    fn hyperlink(self, id: &str) -> Result<String, String> {
        match self {
            Self::Native => native::hyperlink(id),
            Self::PowerShell => powershell::hyperlink(id),
        }
    }
}

fn parse_hierarchy(xml: &str) -> Result<Vec<NoteNode>, String> {
    let doc =
        roxmltree::Document::parse(xml).map_err(|e| format!("Invalid OneNote hierarchy: {e}"))?;
    fn nodes(parent: roxmltree::Node<'_, '_>, section_path: &str) -> Vec<NoteNode> {
        parent
            .children()
            .filter(|n| n.is_element())
            .filter_map(|node| {
                let kind = match node.tag_name().name() {
                    "Notebook" => Kind::Notebook,
                    "SectionGroup" => Kind::Group,
                    "Section" => Kind::Section,
                    "Page" => Kind::Page,
                    _ => return None,
                };
                if ["isRecycleBin", "isInRecycleBin", "isDeleted"]
                    .iter()
                    .any(|key| {
                        node.attribute(*key)
                            .is_some_and(|v| v.eq_ignore_ascii_case("true") || v == "1")
                    })
                {
                    return None;
                }
                let id = node.attribute("ID")?.to_string();
                let raw_path = node.attribute("path").unwrap_or("");
                // Page entries do not have their own binary file. Always inherit the section path.
                let path = if kind == Kind::Page {
                    section_path
                } else {
                    raw_path
                };
                let next_section_path = if kind == Kind::Section {
                    raw_path
                } else {
                    section_path
                };
                Some(NoteNode {
                    id,
                    kind,
                    name: node
                        .attribute("name")
                        .filter(|s| !s.is_empty())
                        .unwrap_or("Untitled")
                        .to_owned(),
                    path: path.to_owned(),
                    children: nodes(node, next_section_path),
                })
            })
            .collect()
    }
    Ok(nodes(doc.root_element(), ""))
}

#[cfg(target_os = "windows")]
pub fn list_notebooks() -> Result<Vec<NoteNode>, String> {
    parse_hierarchy(&Backend::selected()?.hierarchy()?)
}
#[cfg(not(target_os = "windows"))]
pub fn list_notebooks() -> Result<Vec<NoteNode>, String> {
    Err("Live OneNote Desktop browsing is available only on native Windows. Add local or exported files instead.".into())
}

// A COM hierarchy ID is not necessarily the stable GUID stored in the .one file.
// Ask for the link to the selected page, then extract its page-id field.
fn page_guid_from_link(link: &str) -> Result<String, String> {
    let fragment = link.split_once('#').map(|(_, f)| f).unwrap_or(link);
    let decoded = url::form_urlencoded::parse(fragment.as_bytes());
    // The title/path precedes the fragment parameters. page-id is a separate & field.
    let mut ids = decoded.filter(|(key, _)| key.eq_ignore_ascii_case("page-id"));
    let (_, value) = ids
        .next()
        .ok_or("OneNote page link has no page-id; cannot identify the page safely.")?;
    if ids.next().is_some() {
        return Err("OneNote link has multiple page IDs.".into());
    }
    let value = value.trim().trim_start_matches('{').trim_end_matches('}');
    let valid = value.len() == 36
        && value.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        });
    if !valid {
        return Err("Invalid page GUID in OneNote hyperlink.".into());
    }
    Ok(value.to_ascii_lowercase())
}

#[cfg(target_os = "windows")]
pub fn page_guid(id: &str) -> Result<String, String> {
    if id.trim().is_empty() {
        return Err("Missing OneNote page ID.".into());
    }
    page_guid_from_link(&Backend::selected()?.hyperlink(id)?)
}
#[cfg(not(target_os = "windows"))]
pub fn page_guid(_: &str) -> Result<String, String> {
    Err("Live OneNote page discovery requires Windows.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[cfg(target_os = "windows")]
    #[test]
    fn backend_defaults_to_powershell_and_allows_native() {
        assert_eq!(Backend::parse(None).unwrap(), Backend::PowerShell);
        assert_eq!(Backend::parse(Some("native")).unwrap(), Backend::Native);
        assert_eq!(
            Backend::parse(Some("powershell")).unwrap(),
            Backend::PowerShell
        );
        assert!(Backend::parse(Some("typo")).is_err());
    }

    #[test]
    fn link_guid_is_not_hierarchy_id() {
        let link = "onenote:C:/Math.one#Euler&section-id={00000000-0000-0000-0000-000000000000}&page-id=%7B85FA5153-E618-4A00-8B70-04B47B034840%7D&end";
        assert_eq!(
            page_guid_from_link(link).unwrap(),
            "85fa5153-e618-4a00-8b70-04b47b034840"
        );
        assert!(page_guid_from_link("onenote:C:/Math.one#Euler").is_err());
    }
    #[test]
    fn hierarchy_keeps_nested_groups_and_pages() {
        let xml = r#"<one:Notebooks xmlns:one="http://schemas.microsoft.com/office/onenote/2013/onenote"><one:Notebook ID="n" name="School"><one:SectionGroup ID="g" name="Year"><one:Section ID="s" name="Math" path="C:/Notes/Math.one"><one:Page ID="p" name="Euler"/></one:Section></one:SectionGroup><one:SectionGroup ID="trash" isRecycleBin="true" name="Deleted"/></one:Notebook></one:Notebooks>"#;
        let model = parse_hierarchy(xml).unwrap();
        assert_eq!(model[0].children.len(), 1);
        assert_eq!(model[0].children[0].children[0].children[0].name, "Euler");
        assert_eq!(
            model[0].children[0].children[0].children[0].kind,
            Kind::Page
        );
        assert_eq!(
            model[0].children[0].children[0].children[0].path,
            r"C:/Notes/Math.one"
        );
    }
}
