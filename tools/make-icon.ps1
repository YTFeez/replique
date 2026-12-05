# Génère host\icon.ico : une feuille blanche avec marge et lignes, sur fond sombre.
param([string]$Out = (Join-Path (Split-Path -Parent $PSScriptRoot) 'host\icon.ico'))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-IconBitmap([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::Transparent)
    $s = $size / 64.0

    # Fond sombre arrondi
    $r = 13 * $s
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = 2 * $r; $w = $size - 1
    $path.AddArc(0, 0, $d, $d, 180, 90)
    $path.AddArc($w - $d, 0, $d, $d, 270, 90)
    $path.AddArc($w - $d, $w - $d, $d, $d, 0, 90)
    $path.AddArc(0, $w - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    $bg = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 24, 24, 24))
    $g.FillPath($bg, $path)

    # Feuille
    $px = 15 * $s; $py = 9 * $s; $pw = 34 * $s; $ph = 46 * $s
    $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 250, 250, 250))
    $g.FillRectangle($white, [single]$px, [single]$py, [single]$pw, [single]$ph)

    # Lignes
    $thin = [Math]::Max(1.0, 1.3 * $s)
    $line = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 150, 150, 150)), $thin
    foreach ($i in 0..4) {
        $y = $py + (12 + $i * 7) * $s
        $g.DrawLine($line, [single]($px + 3 * $s), [single]$y, [single]($px + $pw - 3 * $s), [single]$y)
    }
    # Marge
    $margin = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 30, 30, 30)), ([Math]::Max(1.0, 1.6 * $s))
    $mx = $px + 9 * $s
    $g.DrawLine($margin, [single]$mx, [single]$py, [single]$mx, [single]($py + $ph))
    $g.Dispose()
    return $bmp
}

$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$sizes = 16, 24, 32, 48, 64, 256
$images = @()
foreach ($size in $sizes) {
    $bmp = New-IconBitmap $size
    $ims = New-Object System.IO.MemoryStream
    if ($size -ge 256) {
        $bmp.Save($ims, [System.Drawing.Imaging.ImageFormat]::Png)
    } else {
        # Entrée au format BMP 32 bits (pixels de bas en haut + masque vide)
        $w2 = New-Object System.IO.BinaryWriter($ims)
        $w2.Write([int]40); $w2.Write([int]$size); $w2.Write([int]($size * 2))
        $w2.Write([int16]1); $w2.Write([int16]32); $w2.Write([int]0)
        $w2.Write([int]0); $w2.Write([int]0); $w2.Write([int]0); $w2.Write([int]0); $w2.Write([int]0)
        for ($y = $size - 1; $y -ge 0; $y--) {
            for ($x = 0; $x -lt $size; $x++) {
                $c = $bmp.GetPixel($x, $y)
                $w2.Write([byte]$c.B); $w2.Write([byte]$c.G); $w2.Write([byte]$c.R); $w2.Write([byte]$c.A)
            }
        }
        $rowBytes = [int]([Math]::Ceiling($size / 32.0) * 4)
        $w2.Write((New-Object byte[] ($rowBytes * $size)))
        $w2.Flush()
    }
    $images += , $ims.ToArray()
    $bmp.Dispose()
}

$bw.Write([int16]0); $bw.Write([int16]1); $bw.Write([int16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $size = $sizes[$i]
    $b = if ($size -ge 256) { 0 } else { $size }
    $bw.Write([byte]$b); $bw.Write([byte]$b); $bw.Write([byte]0); $bw.Write([byte]0)
    $bw.Write([int16]1); $bw.Write([int16]32)
    $bw.Write([int]$images[$i].Length); $bw.Write([int]$offset)
    $offset += $images[$i].Length
}
foreach ($img in $images) { $bw.Write($img) }
$bw.Flush()
[System.IO.File]::WriteAllBytes($Out, $ms.ToArray())
"Icône : $Out"
