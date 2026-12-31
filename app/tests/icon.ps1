# After installing on Windows: .bardi files have their own icon, and Explorer's own way of asking for a picture gives it in the colours of the mirage.
$ErrorActionPreference = 'Stop'
$kind = (Get-ItemProperty 'HKCU:\Software\Classes\.bardi').'(default)'
$icon = (Get-ItemProperty "HKCU:\Software\Classes\$kind\DefaultIcon").'(default)'
"$kind -> $icon"
if ($icon -notlike '*\deck.ico' -or -not (Test-Path $icon)) { throw '.bardi files do not have their own icon' }

$folder = New-Item -ItemType Directory -Force (Join-Path $env:TEMP 'bardi-icons')
$asks = Join-Path $folder 'asks.dll'

# Windows ignores what is installed for one user in a program that runs as administrator, as this does on GitHub. Explorer does not, so ask again as it would.
if (-not $args) {
  # compiled here, because the compiler does not start from there
Add-Type -OutputAssembly $asks -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Shell {
  [StructLayout(LayoutKind.Sequential)] public struct Size { public int X, Y; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface Factory { [PreserveSig] int GetImage(Size size, int flags, out IntPtr bitmap); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr context, [MarshalAs(UnmanagedType.LPStruct)] Guid kind, [MarshalAs(UnmanagedType.Interface)] out Factory item);
  [StructLayout(LayoutKind.Sequential)] struct Bitmap { public int Type, Width, Height, WidthBytes; public short Planes, BitsPixel; public IntPtr Bits; }
  [DllImport("gdi32.dll")] static extern int GetObject(IntPtr bitmap, int size, out Bitmap about);
  [DllImport("gdi32.dll")] static extern int GetBitmapBits(IntPtr bitmap, int size, byte[] bits);
  // 8: only a picture from the file's own library, never the icon of its type
  public static string Pixel(string path, int size, int x, int y) {
    Factory item; SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(Factory).GUID, out item);
    IntPtr picture; int answer = item.GetImage(new Size { X = size, Y = size }, 8, out picture);
    if (answer != 0) return "none 0x" + answer.ToString("x8");
    Bitmap about; GetObject(picture, Marshal.SizeOf(typeof(Bitmap)), out about);
    var bits = new byte[about.WidthBytes * about.Height]; GetBitmapBits(picture, bits.Length, bits);
    int at = about.Height * y / 100 * about.WidthBytes + about.Width * x / 100 * 4;
    return about.Width + "x" + about.Height + " " + bits[at + 2] + " " + bits[at + 1] + " " + bits[at] + " " + bits[at + 3];
  }
}
'@
  Add-Type -TypeDefinition @'
using System; using System.ComponentModel; using System.Runtime.InteropServices;
public static class Level {
  [StructLayout(LayoutKind.Sequential)] struct Label { public IntPtr Sid; public uint Attributes; }
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool ConvertStringSidToSid(string text, out IntPtr sid);
  [DllImport("advapi32.dll")] static extern int GetLengthSid(IntPtr sid);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool SetTokenInformation(IntPtr token, int kind, ref Label label, int size);
  public static void Medium() {
    IntPtr token, sid;
    if (!OpenProcessToken(GetCurrentProcess(), 0x88, out token) || !ConvertStringSidToSid("S-1-16-8192", out sid)) throw new Win32Exception();
    var label = new Label { Sid = sid, Attributes = 0x20 };
    if (!SetTokenInformation(token, 25, ref label, Marshal.SizeOf(typeof(Label)) + GetLengthSid(sid))) throw new Win32Exception();
  }
}
'@
  $class = 'CLSID\{5B0C6A7E-3C1D-4F0E-9A52-7D1F0E8C4B21}\InprocServer32'
  foreach ($view in 'Registry64', 'Registry32') {
    $key = [Microsoft.Win32.RegistryKey]::OpenBaseKey('CurrentUser', $view).OpenSubKey("Software\Classes\$class")
    "$view -> $(if ($key) { $key.GetValue('') } else { 'nothing' })"
  }
  [Level]::Medium()
  powershell -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath as-explorer
  exit $LASTEXITCODE
}
"level: $((whoami /groups | Select-String 'S-1-16-\d+').Matches.Value)"

Add-Type -Path $asks
function Pixel([byte[]]$bytes, [string]$name, $size, $x, $y) { $file = Join-Path $folder $name; [IO.File]::WriteAllBytes($file, $bytes); [Shell]::Pixel($file, $size, $x, $y) }
$head = [byte[]](0x1f, 0x8b, 8, 4, 0, 0, 0, 0, 0, 3, 13, 0, 66, 68, 9, 0)
$blue = Pixel ($head + [byte[]](11, 42, 91, 242, 247, 255, 255, 217, 94) + [byte[]](1..40)) 'blue.bardi' 256 20 50
$fig = Pixel ($head + [byte[]](36, 16, 31, 255, 244, 239, 255, 157, 120) + [byte[]](1..40)) 'fig.bardi' 96 20 50
$corner = Pixel ($head + [byte[]](11, 42, 91, 242, 247, 255, 255, 217, 94) + [byte[]](1..40)) 'corner.bardi' 256 1 1
$old = Pixel ([byte[]](0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3) + [byte[]](1..40)) 'old.bardi' 256 20 50
"blue: $blue", "fig: $fig", "corner: $corner", "old: $old"
if ($blue -notmatch '^256x256 1[01] 4[12] 9[01] 255$') { throw 'The icon does not have the colours of the blue mirage' }
if ($fig -notmatch '^96x96 3[56] 1[56] 3[01] 255$') { throw 'The icon does not have the colours of the purple mirage' }
if ($corner -notmatch ' 0 0 0 0$') { throw 'The icon is not see-through around its shape' }
if ($old -notmatch '^none') { throw 'A file without colours should keep the usual icon' }
'icons ok'
