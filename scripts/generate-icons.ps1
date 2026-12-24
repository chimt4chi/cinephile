# Draws the Cinephile launcher icons and the Android TV banner (no source image needed).
# Run from the project root:  powershell -ExecutionPolicy Bypass -File scripts/generate-icons.ps1
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$bg = [System.Drawing.ColorTranslator]::FromHtml("#07080D")
$gold = [System.Drawing.ColorTranslator]::FromHtml("#F5C451")
$red = [System.Drawing.ColorTranslator]::FromHtml("#E5533D")
$res = "android\app\src\main\res"

function New-Canvas([int]$w, [int]$h) {
    $bmp = New-Object System.Drawing.Bitmap($w, $h, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)
    return @($bmp, $g)
}

function Add-RoundRect($path, [float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
}

# Gold-to-red tile with a dark play triangle, drawn inside the square (x, y, size)
function Draw-Emblem($g, [float]$x, [float]$y, [float]$size) {
    $rect = New-Object System.Drawing.RectangleF($x, $y, $size, $size)
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, $gold, $red, 45)
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    Add-RoundRect $path $x $y $size $size ($size * 0.22)
    $g.FillPath($brush, $path)
    $tri = @(
        (New-Object System.Drawing.PointF(($x + $size * 0.40), ($y + $size * 0.30))),
        (New-Object System.Drawing.PointF(($x + $size * 0.40), ($y + $size * 0.70))),
        (New-Object System.Drawing.PointF(($x + $size * 0.72), ($y + $size * 0.50)))
    )
    $g.FillPolygon((New-Object System.Drawing.SolidBrush($bg)), $tri)
    $brush.Dispose(); $path.Dispose()
}

function Save($bmp, $g, [string]$file) {
    $dir = Split-Path -Parent $file
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Host "Created $file"
}

$densities = @(
    @{ Name = "mipmap-mdpi"; Size = 48; Fg = 108 },
    @{ Name = "mipmap-hdpi"; Size = 72; Fg = 162 },
    @{ Name = "mipmap-xhdpi"; Size = 96; Fg = 216 },
    @{ Name = "mipmap-xxhdpi"; Size = 144; Fg = 324 },
    @{ Name = "mipmap-xxxhdpi"; Size = 192; Fg = 432 }
)

foreach ($d in $densities) {
    $s = $d.Size
    # Legacy square icon: dark rounded tile + emblem
    $c = New-Canvas $s $s; $g = $c[1]
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath; Add-RoundRect $p 0 0 $s $s ($s * 0.22)
    $g.FillPath((New-Object System.Drawing.SolidBrush($bg)), $p)
    Draw-Emblem $g ($s * 0.12) ($s * 0.12) ($s * 0.76)
    Save $c[0] $g "$res\$($d.Name)\ic_launcher.png"

    # Round icon
    $c = New-Canvas $s $s; $g = $c[1]
    $g.FillEllipse((New-Object System.Drawing.SolidBrush($bg)), 0, 0, $s, $s)
    Draw-Emblem $g ($s * 0.2) ($s * 0.2) ($s * 0.6)
    Save $c[0] $g "$res\$($d.Name)\ic_launcher_round.png"

    # Adaptive foreground: emblem inside the 72dp safe zone of the 108dp canvas
    $f = $d.Fg
    $c = New-Canvas $f $f; $g = $c[1]
    Draw-Emblem $g ($f * 0.27) ($f * 0.27) ($f * 0.46)
    Save $c[0] $g "$res\$($d.Name)\ic_launcher_foreground.png"
}

# Android TV banner: 320x180dp at xhdpi
$w = 640; $h = 360
$c = New-Canvas $w $h; $g = $c[1]
$g.Clear($bg)
Draw-Emblem $g 64 100 160
$font = New-Object System.Drawing.Font("Segoe UI", 64, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
$fmt = New-Object System.Drawing.StringFormat
$fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString("Cine", $font, (New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)), 250, 180, $fmt)
$cineWidth = $g.MeasureString("Cine", $font, 1000, [System.Drawing.StringFormat]::GenericTypographic).Width
$g.DrawString("phile", $font, (New-Object System.Drawing.SolidBrush($gold)), (250 + $cineWidth + 4), 180, $fmt)
Save $c[0] $g "$res\drawable-xhdpi\tv_banner.png"

# Windows app icon (electron-builder turns it into an .ico)
$c = New-Canvas 512 512; $g = $c[1]
$p = New-Object System.Drawing.Drawing2D.GraphicsPath; Add-RoundRect $p 0 0 512 512 112
$g.FillPath((New-Object System.Drawing.SolidBrush($bg)), $p)
Draw-Emblem $g 56 56 400
Save $c[0] $g "electron\icon.png"

# Splash/launch background colour behind the adaptive icon
Set-Content -Path "$res\values\ic_launcher_background.xml" -Value @"
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#07080D</color>
</resources>
"@
Write-Host "Icons done."
