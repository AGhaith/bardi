use crate::tint::{colours, icon, HEAD};
use std::{cell::RefCell, ffi::c_void, slice, sync::atomic::{AtomicU32, Ordering::SeqCst}};
use windows::{
    core::{implement, Error, Interface, IUnknown, Ref, Result, BOOL, GUID, HRESULT},
    Win32::{
        Foundation::{CLASS_E_CLASSNOTAVAILABLE, CLASS_E_NOAGGREGATION, E_FAIL, E_POINTER, S_FALSE, S_OK},
        Graphics::Gdi::{CreateDIBSection, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HBITMAP},
        System::Com::{IClassFactory, IClassFactory_Impl, IStream},
        UI::Shell::{IThumbnailProvider, IThumbnailProvider_Impl, PropertiesSystem::{IInitializeWithStream, IInitializeWithStream_Impl}, WTSAT_ARGB, WTS_ALPHATYPE},
    },
};

/// The same in hooks.nsh.
const ID: GUID = GUID::from_u128(0x5b0c6a7e_3c1d_4f0e_9a52_7d1f0e8c4b21);
/// What Windows still holds; the library may be unloaded at 0.
static HELD: AtomicU32 = AtomicU32::new(0);

struct Held;
impl Held { fn new() -> Self { HELD.fetch_add(1, SeqCst); Held } }
impl Drop for Held { fn drop(&mut self) { HELD.fetch_sub(1, SeqCst); } }

#[implement(IInitializeWithStream, IThumbnailProvider)]
struct Picture { head: RefCell<Vec<u8>>, _held: Held }

impl IInitializeWithStream_Impl for Picture_Impl {
    fn Initialize(&self, stream: Ref<IStream>, _mode: u32) -> Result<()> {
        let (mut head, mut got) = (vec![0u8; HEAD], 0);
        unsafe { stream.ok()?.Read(head.as_mut_ptr().cast(), HEAD as u32, Some(&mut got)).ok()? };
        head.truncate(got as usize);
        *self.head.borrow_mut() = head;
        Ok(())
    }
}

impl IThumbnailProvider_Impl for Picture_Impl {
    fn GetThumbnail(&self, largest: u32, to: *mut HBITMAP, kind: *mut WTS_ALPHATYPE) -> Result<()> {
        if to.is_null() || kind.is_null() { return Err(E_POINTER.into()) }
        let size = largest.min(512) as usize;
        let pixels = colours(&self.head.borrow()).and_then(|c| icon(&c, size)).ok_or_else(|| Error::from(E_FAIL))?;
        let about = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: size as i32, biHeight: -(size as i32), biPlanes: 1, biBitCount: 32, ..Default::default() },
            ..Default::default()
        };
        let mut bits: *mut c_void = std::ptr::null_mut();
        unsafe {
            let bitmap = CreateDIBSection(None, &about, DIB_RGB_COLORS, &mut bits, None, 0)?;
            if bits.is_null() { return Err(E_FAIL.into()) }
            for (p, c) in slice::from_raw_parts_mut(bits.cast::<u8>(), pixels.len()).chunks_exact_mut(4).zip(pixels.chunks_exact(4)) {
                p.copy_from_slice(&[c[2], c[1], c[0], c[3]]);
            }
            *to = bitmap;
            *kind = WTSAT_ARGB;
        }
        Ok(())
    }
}

#[implement(IClassFactory)]
struct Factory(#[allow(dead_code)] Held);

impl IClassFactory_Impl for Factory_Impl {
    fn CreateInstance(&self, outer: Ref<IUnknown>, kind: *const GUID, to: *mut *mut c_void) -> Result<()> {
        if to.is_null() || kind.is_null() { return Err(E_POINTER.into()) }
        unsafe { *to = std::ptr::null_mut() };
        if outer.is_some() { return Err(CLASS_E_NOAGGREGATION.into()) }
        let picture: IUnknown = Picture { head: RefCell::default(), _held: Held::new() }.into();
        unsafe { picture.query(kind, to).ok() }
    }
    fn LockServer(&self, lock: BOOL) -> Result<()> {
        if lock.as_bool() { HELD.fetch_add(1, SeqCst); } else { HELD.fetch_sub(1, SeqCst); }
        Ok(())
    }
}

#[no_mangle]
extern "system" fn DllGetClassObject(class: *const GUID, kind: *const GUID, to: *mut *mut c_void) -> HRESULT {
    if class.is_null() || kind.is_null() || to.is_null() { return E_POINTER }
    unsafe {
        *to = std::ptr::null_mut();
        if *class != ID { return CLASS_E_CLASSNOTAVAILABLE }
        let factory: IUnknown = Factory(Held::new()).into();
        factory.query(kind, to)
    }
}

#[no_mangle]
extern "system" fn DllCanUnloadNow() -> HRESULT { if HELD.load(SeqCst) == 0 { S_OK } else { S_FALSE } }
