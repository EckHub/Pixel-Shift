use base64::prelude::*;
use std::path::{Path, PathBuf};
use windows::{
    core::{w, Interface, HSTRING},
    Win32::{
        Foundation::{ERROR_CANCELLED, HWND, SIZE},
        Graphics::Gdi::*,
        System::Com::*,
        UI::Shell::{Common::COMDLG_FILTERSPEC, *},
    },
};

pub struct Apartment;
impl Apartment {
    pub fn open() -> Result<Self, String> {
        unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }
            .ok()
            .map_err(|_| "Windows dosya hizmeti açılamadı.")?;
        Ok(Self)
    }
}
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() }
    }
}

pub fn choose(owner: HWND, locale: &str) -> windows::core::Result<Option<PathBuf>> {
    let title = HSTRING::from(crate::desktop::label(
        "Oyun veya Windows kısayolu seçin",
        locale,
    ));
    let filter = HSTRING::from(crate::desktop::label("Oyun ve kısayol", locale));
    unsafe {
        let dialog: IFileOpenDialog =
            CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
        dialog.SetOptions(
            dialog.GetOptions()?
                | FOS_FORCEFILESYSTEM
                | FOS_FILEMUSTEXIST
                | FOS_NODEREFERENCELINKS
                | FOS_NOCHANGEDIR,
        )?;
        dialog.SetTitle(&title)?;
        dialog.SetFileTypes(&[COMDLG_FILTERSPEC {
            pszName: windows::core::PCWSTR(filter.as_ptr()),
            pszSpec: w!("*.exe;*.lnk;*.url"),
        }])?;
        if let Err(error) = dialog.Show(Some(owner)) {
            if error.code() == ERROR_CANCELLED.to_hresult() {
                return Ok(None);
            }
            return Err(error);
        }
        let path = dialog.GetResult()?.GetDisplayName(SIGDN_FILESYSPATH)?;
        let value = path.to_string();
        CoTaskMemFree(Some(path.0.cast()));
        Ok(Some(PathBuf::from(value?)))
    }
}

fn wide(s: &[u16]) -> String {
    String::from_utf16_lossy(&s[..s.iter().position(|v| *v == 0).unwrap_or(s.len())])
}

pub fn link(path: &Path) -> windows::core::Result<(PathBuf, String, PathBuf)> {
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let file: IPersistFile = link.cast()?;
        file.Load(&HSTRING::from(path.as_os_str()), STGM_READ)?;
        let mut target = vec![0; 32768];
        let mut args = vec![0; 32768];
        let mut icon = vec![0; 32768];
        link.GetPath(&mut target, std::ptr::null_mut(), SLGP_RAWPATH.0 as u32)?;
        let _ = link.GetArguments(&mut args);
        let mut index = 0;
        let _ = link.GetIconLocation(&mut icon, &mut index);
        Ok((wide(&target).into(), wide(&args), wide(&icon).into()))
    }
}

// Request only the local Shell icon, never a document thumbnail or an external cover.
pub fn icon(path: &Path) -> Option<String> {
    // Windows Shell parsing requires backslashes, including for old saved paths.
    let path = path.to_string_lossy().replace('/', "\\");
    // The picker and library refresh may ask Shell to populate the same icon cache entry.
    static EXTRACTION: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let lock = EXTRACTION.lock().unwrap_or_else(|e| e.into_inner());
    let (width, height, mut pixels) = [128, 48].into_iter().find_map(|size| unsafe {
        if size == 48 {
            std::thread::sleep(std::time::Duration::from_millis(60));
        }
        let item: IShellItemImageFactory =
            SHCreateItemFromParsingName(&HSTRING::from(path.as_str()), None).ok()?;
        let bitmap = item
            .GetImage(SIZE { cx: size, cy: size }, SIIGBF_ICONONLY)
            .ok()?;
        let result = read_bitmap(bitmap);
        let _ = DeleteObject(bitmap.into());
        result
    })?;
    drop(lock);
    for pixel in pixels.as_chunks_mut::<4>().0 {
        pixel.swap(0, 2);
        let alpha = pixel[3] as u32;
        if alpha > 0 && alpha < 255 {
            for c in &mut pixel[..3] {
                *c = ((*c as u32 * 255 / alpha).min(255)) as u8;
            }
        }
    }
    let mut bytes = vec![];
    {
        let mut encoder = png::Encoder::new(&mut bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder
            .write_header()
            .ok()?
            .write_image_data(&pixels)
            .ok()?;
    }
    Some(format!(
        "data:image/png;base64,{}",
        BASE64_STANDARD.encode(bytes)
    ))
}

unsafe fn read_bitmap(bitmap: HBITMAP) -> Option<(u32, u32, Vec<u8>)> {
    let mut object = BITMAP::default();
    if GetObjectW(
        bitmap.into(),
        size_of::<BITMAP>() as i32,
        Some((&raw mut object).cast()),
    ) == 0
    {
        return None;
    }
    let (width, height) = (object.bmWidth, object.bmHeight);
    if !(1..=512).contains(&width) || !(1..=512).contains(&height) {
        return None;
    }
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut pixels = vec![0u8; (width * height * 4) as usize];
    let dc = CreateCompatibleDC(None);
    if dc.is_invalid() {
        return None;
    }
    let lines = GetDIBits(
        dc,
        bitmap,
        0,
        height as u32,
        Some(pixels.as_mut_ptr().cast()),
        &mut info,
        DIB_RGB_COLORS,
    );
    let _ = DeleteDC(dc);
    (lines == height).then_some((width as u32, height as u32, pixels))
}
