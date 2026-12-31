//! Gives a .bardi file on the Mac an icon in the colours of its mirage. Windows has shell/ for that.
#[path = "../shell/src/tint.rs"]
mod tint;

/// The icon stays with the file on this Mac, but not when it is sent: then it comes back when the file is opened here.
pub fn dress(app: &tauri::AppHandle, file: &std::path::Path, body: &[u8]) {
    let Some(colours) = tint::colours(body) else { return };
    let file = file.to_owned();
    let _ = app.run_on_main_thread(move || { put(&file, &colours); });
}

fn put(file: &std::path::Path, colours: &[[u8; 3]; 3]) -> Option<bool> {
    use objc2::AnyThread;
    use objc2_app_kit::{NSBitmapImageRep, NSImage, NSWorkspace, NSWorkspaceIconCreationOptions};
    use objc2_foundation::{NSData, NSSize, NSString};
    let whole = NSImage::initWithSize(NSImage::alloc(), NSSize::new(512., 512.));
    for size in [16, 32, 64, 128, 256, 512] {
        whole.addRepresentation(&*NSBitmapImageRep::imageRepWithData(&NSData::with_bytes(&png(&tint::icon(colours, size)?, size as u32)?))?);
    }
    Some(NSWorkspace::sharedWorkspace().setIcon_forFile_options(Some(&whole), &NSString::from_str(file.to_str()?), NSWorkspaceIconCreationOptions::empty()))
}

fn png(pixels: &[u8], size: u32) -> Option<Vec<u8>> {
    let mut plain = pixels.to_vec(); // a PNG wants the colours as they were before alpha
    for p in plain.chunks_exact_mut(4).filter(|p| p[3] > 0) { for k in 0..3 { p[k] = (p[k] as u32 * 255 / p[3] as u32).min(255) as u8; } }
    let mut to = Vec::new();
    let mut writer = png::Encoder::new(&mut to, size, size);
    writer.set_color(png::ColorType::Rgba);
    writer.set_depth(png::BitDepth::Eight);
    writer.write_header().ok()?.write_image_data(&plain).ok()?;
    Some(to)
}

#[test]
fn a_file_on_the_mac_wears_its_colours() {
    let file = std::env::temp_dir().join(format!("bardi-icon-{}.bardi", std::process::id()));
    std::fs::write(&file, "x").unwrap();
    assert_eq!(put(&file, &[[11, 42, 91], [242, 247, 255], [255, 217, 94]]), Some(true));
    assert!(dressed(&file) && std::fs::read(&file).unwrap() == b"x", "the icon is beside the content, not in it");
    std::fs::remove_file(file).unwrap();
}

/// A file with an icon of its own, ours or one that the person gave it.
pub fn dressed(file: &std::path::Path) -> bool { std::fs::metadata(file.join("..namedfork/rsrc")).is_ok_and(|m| m.len() > 0) }
