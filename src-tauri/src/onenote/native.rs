//! Native Windows COM automation for OneNote Desktop.
//!
//! A fresh STA thread owns each COM session. Neither the IDispatch interface
//! nor any VARIANT/BSTR crosses thread boundaries. The Tauri caller is already
//! running on a blocking worker, so joining the STA does not block the UI.
use crate::model::{Kind, PublishFormat};
use std::path::Path;
use std::{mem::ManuallyDrop, thread};
use windows::{
    Win32::System::{
        Com::{
            CLSCTX_INPROC_SERVER, CLSCTX_LOCAL_SERVER, CLSIDFromProgID, COINIT_APARTMENTTHREADED,
            COINIT_DISABLE_OLE1DDE, CoCreateInstance, CoInitializeEx, CoUninitialize,
            DISPATCH_METHOD, DISPPARAMS, EXCEPINFO, IDispatch,
        },
        Variant::{VARENUM, VARIANT, VARIANT_0, VARIANT_0_0, VARIANT_0_0_0, VT_BSTR, VT_BYREF},
    },
    core::{BSTR, GUID, IUnknown, PCWSTR, w},
};
// The documented OneNote 2013 automation enumeration values.
const HS_PAGES: i32 = 4; // HierarchyScope.hsPages: include all pages in the hierarchy, not just notebooks/groups/sections.
const XS_2013: i32 = 2; // XMLSchema.xs2013: use OneNote 2013-specific attributes in the hierarchy XML.

/// Balances every successful CoInitializeEx, including S_FALSE. Never Send.
struct Apartment(std::marker::PhantomData<std::rc::Rc<()>>);

impl Apartment {
    fn enter() -> Result<Self, String> {
        // SAFETY: this is a freshly spawned OS thread; no prior COM apartment.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE)
                .ok()
                .map_err(|e| com_error("CoInitializeEx", &e))?;
        }
        Ok(Self(std::marker::PhantomData))
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        // SAFETY: this guard can only be dropped on the thread that initialized COM.
        unsafe { CoUninitialize() }
    }
}

fn com_error(operation: &str, e: &windows::core::Error) -> String {
    format!(
        "Native OneNote COM {operation}: {e} (HRESULT 0x{:08X})",
        e.code().0 as u32
    )
}

/// Only plain Rust values are permitted to leave the COM thread.
fn with_onenote<T: Send + 'static>(
    action: impl FnOnce(&IDispatch) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    thread::Builder::new()
        .name("onenote-com-sta".into())
        .spawn(move || {
            let _apartment = Apartment::enter()?;
            // SAFETY: COM is initialized on this thread. The created interface
            // is dropped before the apartment guard on every return path.
            let app: IDispatch = unsafe {
                let clsid = CLSIDFromProgID(w!("OneNote.Application")).map_err(|e| {
                    com_error("CLSIDFromProgID (is OneNote Desktop installed?)", &e)
                })?;
                CoCreateInstance(
                    &clsid,
                    None::<&IUnknown>,
                    CLSCTX_LOCAL_SERVER | CLSCTX_INPROC_SERVER,
                )
                .map_err(|e| com_error("CoCreateInstance", &e))?
            };
            action(&app)
        })
        .map_err(|e| format!("Could not start OneNote COM worker: {e}"))?
        .join()
        .map_err(|_| "Native OneNote COM worker panicked".to_owned())?
}

/// Builds a non-owning VT_BYREF | VT_BSTR argument for a synchronous call.
/// SAFETY: `output` must stay valid and exclusively accessible to COM until
/// Invoke returns and the variant has been dropped. VariantClear does not free
/// the referenced BSTR; the caller owns the BSTR and drops it separately.
unsafe fn out_bstr(output: *mut BSTR) -> VARIANT {
    VARIANT {
        Anonymous: VARIANT_0 {
            Anonymous: ManuallyDrop::new(VARIANT_0_0 {
                vt: VARENUM(VT_BSTR.0 | VT_BYREF.0),
                Anonymous: VARIANT_0_0_0 { pbstrVal: output },
                ..Default::default()
            }),
        },
    }
}

/// Resolve an automation method by name and invoke it with positional arguments.
/// COM's DISPPARAMS requires arguments in reverse declaration order.
fn invoke(app: &IDispatch, method: &str, args: &mut [VARIANT]) -> Result<(), String> {
    let method_wide: Vec<u16> = method.encode_utf16().chain(std::iter::once(0)).collect();
    let name = PCWSTR(method_wide.as_ptr());
    let iid_null = GUID::default();
    let mut dispid = 0i32;
    const LCID: u32 = 0x0400; // LOCALE_USER_DEFAULT

    // SAFETY: name is NUL terminated, points to live UTF-16, and output has
    // storage for one DISPID. All COM calls happen in the active apartment.
    unsafe { app.GetIDsOfNames(&iid_null, &name, 1, LCID, &mut dispid) }
        .map_err(|e| com_error(&format!("GetIDsOfNames({method})"), &e))?;

    args.reverse();
    let params = DISPPARAMS {
        rgvarg: args.as_mut_ptr(),
        cArgs: args.len() as u32,
        ..Default::default()
    };
    let mut exception = EXCEPINFO::default();
    let mut bad_arg = u32::MAX;
    // SAFETY: params and every argument stay alive during this synchronous
    // call; for GetHierarchy its byref BSTR slot also remains alive.
    let result = unsafe {
        app.Invoke(
            dispid,
            &iid_null,
            LCID,
            DISPATCH_METHOD,
            &params,
            None,
            Some(&mut exception),
            Some(&mut bad_arg),
        )
    };

    // EXCEPINFO owns three BSTRs in ManuallyDrop fields. Extract them exactly
    // once, including on error. Some automation servers defer filling them.
    if result.is_err() {
        if let Some(fill) = exception.pfnDeferredFillIn {
            // SAFETY: the callback was returned by COM for this EXCEPINFO.
            let _ = unsafe { fill(&mut exception) };
        }
    }
    let description = ManuallyDrop::into_inner(exception.bstrDescription);
    let _source = ManuallyDrop::into_inner(exception.bstrSource);
    let _help_file = ManuallyDrop::into_inner(exception.bstrHelpFile);
    result.map_err(|e| {
        let mut message = com_error(method, &e);
        if !description.is_empty() {
            message.push_str(&format!(": {}", String::from_utf16_lossy(&description)));
        }
        if exception.scode != 0 {
            message.push_str(&format!(
                " [OneNote error 0x{:08X}]",
                exception.scode as u32
            ));
        }
        if (bad_arg as usize) < args.len() {
            message.push_str(&format!(" [argument {}]", args.len() - bad_arg as usize));
        }
        message
    })
}

pub(super) fn hierarchy() -> Result<String, String> {
    with_onenote(|app| {
        let mut xml = BSTR::default();
        {
            let mut args = [
                VARIANT::from(BSTR::default()), // start at all notebooks
                VARIANT::from(HS_PAGES),
                // SAFETY: xml outlives args and Invoke; no other access to xml
                // occurs until the argument array has been dropped.
                unsafe { out_bstr(&mut xml) },
                VARIANT::from(XS_2013),
            ];
            invoke(app, "GetHierarchy", &mut args)?;
        }
        String::from_utf16(&xml).map_err(|e| format!("Invalid OneNote hierarchy UTF-16: {e}"))
    })
}

pub(super) fn hyperlink(id: &str) -> Result<String, String> {
    let id = id.to_owned();
    with_onenote(move |app| {
        let mut link = BSTR::default();
        {
            let mut args = [
                VARIANT::from(BSTR::from(id.as_str())),
                VARIANT::from(BSTR::default()),
                unsafe { out_bstr(&mut link) },
            ];
            invoke(app, "GetHyperlinkToObject", &mut args)?;
        }
        String::from_utf16(&link).map_err(|e| format!("Invalid OneNote link UTF-16: {e}"))
    })
}

pub(super) fn publish(
    id: &str,
    kind: crate::model::Kind,
    format: crate::model::PublishFormat,
    output: &Path,
) -> Result<(), String> {
    // Check unsupported combinations.
    match (kind, format) {
        // Section groups are not exported recursively, only their sections.
        (Kind::Group, _) => {
            return Err("Export section groups recursively".into());
        }

        // Individual pages are exported as .one, not .onepkg
        (Kind::Page, PublishFormat::OneNotePackage) => {
            return Err("Use .one for individual pages, not .onepkg".into());
        }

        // Notebooks are exported as .onepkg, not .one
        (Kind::Notebook, PublishFormat::OneNote) => {
            return Err("Export notebooks as .onepkg".into());
        }

        _ => {}
    }

    if !output.is_absolute() {
        return Err("Output path must be absolute".into());
    }

    if output.exists() {
        return Err("Output already exists".into());
    }

    let id = id.to_owned();
    let output = output.to_path_buf();

    with_onenote(move |app| {
        let path = output.to_str().ok_or("Invalid UTF-8 output path")?;

        let mut args = [
            VARIANT::from(BSTR::from(id.as_str())), // object ID
            VARIANT::from(BSTR::from(path)),        // output path
            VARIANT::from(format as i32),           // .one vs .onepkg
            VARIANT::from(BSTR::default()),         // leave format-specific options empty
        ];

        invoke(app, "Publish", &mut args)?;

        if !output.is_file() {
            return Err("OneNote did not create the output file".into());
        }

        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bstr_out_argument_is_byref_and_preserves_caller_ownership() {
        let mut value = BSTR::from("Unicode: é 漢字");
        let slot = &mut value as *mut BSTR;
        {
            // SAFETY: slot remains valid for the lifetime of arg.
            let arg = unsafe { out_bstr(slot) };
            unsafe {
                let inner = &*arg.Anonymous.Anonymous;
                assert_eq!(inner.vt.0, VT_BSTR.0 | VT_BYREF.0);
                assert_eq!(inner.Anonymous.pbstrVal, slot);
            }
        }
        assert_eq!(String::from_utf16(&value).unwrap(), "Unicode: é 漢字");
    }

    #[test]
    #[ignore = "requires native Windows with OneNote Desktop and an open notebook"]
    fn live_hierarchy_smoke() {
        let xml = hierarchy().expect("Native COM GetHierarchy failed");
        let notebooks = super::super::parse_hierarchy(&xml).expect("Invalid hierarchy XML");
        assert!(
            !notebooks.is_empty(),
            "Open at least one notebook in OneNote first"
        );
        // Avoid printing notebook titles or private note data in test logs.
        println!("Native COM returned {} notebooks", notebooks.len());
    }
}
