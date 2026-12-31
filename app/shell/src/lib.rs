//! Windows asks this library for the picture of each .bardi file (IThumbnailProvider). It runs in a process of its own,
//! not in Explorer. A file without colours gets an error back, and Windows shows the usual icon. hooks.nsh registers it.
pub mod tint;
#[cfg(windows)]
mod explorer;
