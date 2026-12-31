//! The icon of a .bardi file in the colours of its mirage.
//! The app writes three colours (background, text, accent) in front of the packed mirage, in a field that every gzip reader
//! skips (RFC 1952, "extra field"; see `dye` in ui/opened.js). So 25 bytes of the file are enough here.
//! The pictures in icons/masks hold shares, not colours: red is background, green text, blue accent, the rest black.
use std::io::Cursor;

pub const HEAD: usize = 25;
type Colours = [[u8; 3]; 3];

pub fn colours(head: &[u8]) -> Option<Colours> {
    let known = head.len() >= HEAD && head[..4] == [0x1f, 0x8b, 8, 4] && head[10..16] == [13, 0, b'B', b'D', 9, 0];
    known.then(|| [0, 1, 2].map(|k| [head[16 + k * 3], head[17 + k * 3], head[18 + k * 3]]))
}

/// The icon as rows of red, green, blue and alpha, with the colours already multiplied by alpha.
pub fn icon(paint: &Colours, size: usize) -> Option<Vec<u8>> {
    let mask: &[u8] = match size {
        16 => include_bytes!("../../icons/masks/16.png"),
        32 => include_bytes!("../../icons/masks/32.png"),
        1..=512 => include_bytes!("../../icons/masks/512.png"),
        _ => return None,
    };
    let mut reader = png::Decoder::new(Cursor::new(mask)).read_info().ok()?;
    let mut from = vec![0; reader.output_buffer_size()?];
    let wide = reader.next_frame(&mut from).ok()?.width as usize;
    let mut to = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            // the average of the part of the mask that this pixel covers
            let (mut shares, mut alpha, mut n) = ([0u64; 3], 0u64, 0u64);
            for v in y * wide / size..((y + 1) * wide).div_ceil(size) {
                for u in x * wide / size..((x + 1) * wide).div_ceil(size) {
                    let p = &from[(v * wide + u) * 4..][..4];
                    for k in 0..3 { shares[k] += p[k] as u64 * p[3] as u64; }
                    alpha += p[3] as u64;
                    n += 1;
                }
            }
            let alpha = alpha / n;
            for c in 0..3 { to.push(((0..3).map(|k| shares[k] * paint[k][c] as u64).sum::<u64>() / (n * 255 * 255)).min(alpha) as u8); }
            to.push(alpha as u8);
        }
    }
    Some(to)
}

#[test]
fn a_file_gets_its_colours() {
    let mut head = vec![0x1f, 0x8b, 8, 4, 0, 0, 0, 0, 0, 3, 13, 0, b'B', b'D', 9, 0, 11, 42, 91, 242, 247, 255, 255, 217, 94];
    let paint = colours(&head).unwrap();
    assert_eq!(paint, [[11, 42, 91], [242, 247, 255], [255, 217, 94]]);
    for size in [16, 32, 48, 96, 256, 512] {
        let at = |x: usize, y: usize| { let i = (y * size / 100 * size + x * size / 100) * 4; icon(&paint, size).unwrap()[i..i + 4].to_vec() };
        assert_eq!(at(1, 1), [0, 0, 0, 0], "{size}: the corner is empty");
        if size > 32 {
            for (got, want) in at(20, 50).iter().zip([11, 42, 91, 255]) { assert!(got.abs_diff(want) < 3, "{size}: the page is the background") }
            for (got, want) in at(43, 47).iter().zip([242, 247, 255, 255]) { assert!(got.abs_diff(want) < 3, "{size}: the letter is the text") }
        }
    }
    assert!(icon(&paint, 0).is_none() && icon(&paint, 513).is_none());
    assert!(colours(&head[..24]).is_none(), "cut short");
    head[3] = 0;
    assert!(colours(&head).is_none(), "a file from an older Bardi");
}
