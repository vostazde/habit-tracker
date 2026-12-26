# ==============================================================
#  Habit tracker - vygenerovani ikon appky (PNG) do app\ikony\
#  Spusteni (PowerShell ve slozce projektu):
#     powershell -ExecutionPolicy Bypass -File nastroje\generuj-ikony.ps1
#  Kresli: bila fajfka na zelenem podkladu (barva appky #2f6f4f).
#  Pouziva System.Drawing (soucast Windows), nic se neinstaluje.
#  Po zmene ikon: commit + push -> nasadi se nova verze appky.
#  (Komentare bez hacku a carek: Windows PowerShell 5.1 cte soubor bez BOM jako ANSI.)
# ==============================================================

Add-Type -AssemblyName System.Drawing

$slozka = Join-Path $PSScriptRoot '..\app\ikony'
New-Item -ItemType Directory -Force $slozka | Out-Null

$zelena = [System.Drawing.ColorTranslator]::FromHtml('#2f6f4f')
$bila = [System.Drawing.Color]::White

# Fajfka = lomena cara pres 3 body; souradnice jako podil velikosti ikony (0 = levy/horni okraj, 1 = pravy/dolni)
$fajfka = @( @(0.27, 0.52), @(0.43, 0.68), @(0.74, 0.35) )

<#
  Nakresli jednu ikonu.
  $velikost  - sirka = vyska v pixelech
  $maskovaci - $true: podklad pres celou plochu a fajfka mensi (Android si ikonu orizne
               do kruhu / zaobleneho ctverce, dulezite musi byt v prostrednich 80 %)
               $false: zaobleny ctverec s pruhlednymi rohy (pro ostatni pouziti)
#>
function Nakresli-Ikonu($velikost, $maskovaci, $soubor) {
  $obrazek = New-Object System.Drawing.Bitmap $velikost, $velikost
  $g = [System.Drawing.Graphics]::FromImage($obrazek)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias   # hladke okraje
  $g.Clear([System.Drawing.Color]::Transparent)

  # --- Podklad ---
  $stetec = New-Object System.Drawing.SolidBrush $zelena
  if ($maskovaci) {
    $g.FillRectangle($stetec, 0, 0, $velikost, $velikost)
  } else {
    # zaobleny ctverec: 4 ctvrtkruhy v rozich + spojit
    $r = $velikost * 0.22 * 2          # prumer zaobleni
    $m = $velikost - 1
    $cesta = New-Object System.Drawing.Drawing2D.GraphicsPath
    $cesta.AddArc(0, 0, $r, $r, 180, 90)
    $cesta.AddArc($m - $r, 0, $r, $r, 270, 90)
    $cesta.AddArc($m - $r, $m - $r, $r, $r, 0, 90)
    $cesta.AddArc(0, $m - $r, $r, $r, 90, 90)
    $cesta.CloseFigure()
    $g.FillPath($stetec, $cesta)
  }

  # --- Fajfka ---
  # U maskovaci ikony zmensit k stredu (meritko 0.8), aby se vesla do bezpecne zony
  $meritko = if ($maskovaci) { 0.8 } else { 1.0 }
  $body = foreach ($b in $fajfka) {
    $x = (0.5 + ($b[0] - 0.5) * $meritko) * $velikost
    $y = (0.5 + ($b[1] - 0.5) * $meritko) * $velikost
    New-Object System.Drawing.PointF $x, $y
  }
  $pero = New-Object System.Drawing.Pen $bila, ($velikost * 0.11 * $meritko)
  $pero.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pero.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pero.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($pero, [System.Drawing.PointF[]]$body)

  $cil = Join-Path $slozka $soubor
  $obrazek.Save($cil, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $obrazek.Dispose()
  Write-Host "Ulozeno: $cil"
}

Nakresli-Ikonu 192 $false 'ikona-192.png'
Nakresli-Ikonu 512 $false 'ikona-512.png'
Nakresli-Ikonu 512 $true  'ikona-maskovaci-512.png'
