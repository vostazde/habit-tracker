<#
  Habit tracker – generátor VYMYŠLENÉ historie (jen pro TESTOVACÍ tabulku!)
  --------------------------------------------------------------------------
  K čemu: dashboard (fáze 6) potřebuje delší historii než pár týdnů testovacích dat.
  Skript vymyslí záznamy pro testovací návyky od data -Od do dne před jejich prvním
  existujícím záznamem a zapíše je přes API (stejně jako appka, akce "zapis").

  Spuštění na PC v PowerShellu (ze složky projektu):
      powershell -ExecutionPolicy Bypass -File ".\nastroje\generuj-historii.ps1" -Nahled   ← jen spočítá, nic nezapíše
      powershell -ExecutionPolicy Bypass -File ".\nastroje\generuj-historii.ps1"           ← zapíše

  - Adresu API a token čte z %USERPROFILE%\.habit-tracker\test-api.json (stejně jako test-api.ps1).
  - Pojistka: když se tabulka nejmenuje "…TEST…", skript nic nezapíše.
  - Záznamy se generují jen ve dnech platnosti návyku (platny_od – platny_do v listu Navyky).
  - Opakované spuštění nevadí: stejné "semínko" náhody → stejná id (začínají "hist-") → API je přeskočí.
  - Data jsou vymyšlená: pomalé zlepšování během roku, horší období (svátky, nemoc, léto),
    víc pohybu o víkendu, občas oprava nebo zrušení záznamu (jako v appce).
#>
param(
  [string]$Konfigurace = (Join-Path $env:USERPROFILE '.habit-tracker\test-api.json'),
  [string]$Od = '2025-12-01',
  [int]$Seminko = 2026,
  [switch]$Nahled
)

$ErrorActionPreference = 'Stop'
$cfg = Get-Content $Konfigurace -Raw -Encoding UTF8 | ConvertFrom-Json

# --- Komunikace s API (stejné jako v test-api.ps1) ---------------------------
function Send-Api($telo) {
  $bajty = [Text.Encoding]::UTF8.GetBytes(($telo | ConvertTo-Json -Depth 10 -Compress))
  $r = Invoke-WebRequest -Uri $cfg.url -Method Post -Body $bajty `
         -ContentType 'text/plain; charset=utf-8' -UseBasicParsing
  return [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json
}

# --- Náhoda (pevné semínko → pokaždé stejný výsledek) ------------------------
$nahoda = New-Object System.Random $Seminko
function Get-Nahoda { return $nahoda.NextDouble() }                 # 0 až 1
function Get-Normal([double]$prumer, [double]$odchylka) {           # "zvonová křivka"
  $u1 = 1.0 - $nahoda.NextDouble(); $u2 = $nahoda.NextDouble()
  return $prumer + $odchylka * [Math]::Sqrt(-2 * [Math]::Log($u1)) * [Math]::Sin(2 * [Math]::PI * $u2)
}
function Get-Cele([int]$min, [int]$max) { return $nahoda.Next($min, $max + 1) }  # celé číslo min..max
function Get-Omez([double]$x, [double]$min, [double]$max) { return [Math]::Max($min, [Math]::Min($max, $x)) }
function Get-Ctvrt([double]$x) { return [Math]::Round($x * 4) / 4 }  # zaokrouhlit na 0,25

# Čas zápisu: náhodná místní hodina (Praha) → UTC text jako z telefonu
$pasmo = [TimeZoneInfo]::FindSystemTimeZoneById('Central Europe Standard Time')
function Get-Cas([datetime]$den, [double]$hodOd, [double]$hodDo) {
  $mistni = $den.Date.AddHours($hodOd + (Get-Nahoda) * ($hodDo - $hodOd))
  $mistni = [datetime]::SpecifyKind($mistni, 'Unspecified')
  return [TimeZoneInfo]::ConvertTimeToUtc($mistni, $pasmo).ToString('yyyy-MM-ddTHH:mm:ssZ')
}

# --- 1. Načíst tabulku -------------------------------------------------------
$r = Send-Api @{ akce = 'nacti'; token = $cfg.token; od = 0 }
if ($r.ok -ne $true -or $r.tabulka -notmatch 'TEST') {
  Write-Host "Tabulka '$($r.tabulka)' není testovací (nebo nacti selhalo) → končím bez zápisu." -ForegroundColor Red
  exit 1
}
Write-Host "Tabulka '$($r.tabulka)': $($r.celkem) záznamů, $($r.navyky.Count) návyků"

# První existující záznam každého návyku (historie se generuje jen před ním)
$prvni = @{}
foreach ($z in $r.zaznamy) {
  if ($z.id -like 'hist-*') { continue }   # vlastní záznamy z dřívějšího spuštění se nepočítají
  if (-not $prvni.ContainsKey($z.navyk_id) -or $z.datum -lt $prvni[$z.navyk_id]) { $prvni[$z.navyk_id] = $z.datum }
}

# --- 2. "Motivace" pro každý den: 0 = nic nejde, 1 = vše jde ------------------
# Pomalé zlepšování během roku + horší období + náhodné kolísání po týdnech.
$start = [datetime]::ParseExact($Od, 'yyyy-MM-dd', $null)
$konec = (Get-Date).Date
$motivace = @{}
$kolisani = 0.0
for ($d = $start; $d -le $konec; $d = $d.AddDays(1)) {
  if ($d.DayOfWeek -eq 'Monday') { $kolisani = 0.6 * $kolisani + ((Get-Nahoda) - 0.5) * 0.16 }
  $m = 0.5 + 0.3 * (($d - $start).TotalDays / 365)
  $t = $d.ToString('yyyy-MM-dd')
  if ($t -ge '2025-12-20' -and $t -le '2026-01-01') { $m -= 0.25 }   # svátky
  if ($t -ge '2026-02-09' -and $t -le '2026-02-15') { $m -= 0.40 }   # nemoc
  if ($t -ge '2026-05-01' -and $t -le '2026-06-15') { $m -= 0.15 }   # náročné období
  if ($t -ge '2026-07-13' -and $t -le '2026-07-26') { $m -= 0.10 }   # dovolená
  $motivace[$t] = Get-Omez ($m + $kolisani) 0.05 0.95
}

# --- 3. Generování záznamů ---------------------------------------------------
$zaznamy = New-Object System.Collections.ArrayList
$script:poradi = 0

# Přidá jeden záznam; vrací jeho id
function Add-Zaznam([datetime]$den, [string]$navyk, $hodnota, [string]$zapsano, [string]$rusi = '') {
  $script:poradi++
  $id = 'hist-' + $den.ToString('yyyyMMdd') + '-' + $navyk + '-' + $script:poradi
  [void]$zaznamy.Add([ordered]@{ id = $id; datum = $den.ToString('yyyy-MM-dd'); navyk_id = $navyk
                                 hodnota = $hodnota; zapsano = $zapsano; rusi_id = $rusi })
  return $id
}

# Stavový návyk (✓/✗): s pravděpodobností p ✓, jinak občas výslovné ✗ (podíl nula).
# Výjimečně (1 %) zápis a hned zrušení, jako omylem klepnuté v appce.
function Add-Stav([datetime]$den, [string]$navyk, [double]$p, [double]$nula, [double]$hodOd, [double]$hodDo) {
  if ((Get-Nahoda) -lt $p) {
    $cas = Get-Cas $den $hodOd $hodDo
    $id = Add-Zaznam $den $navyk 1 $cas
    if ((Get-Nahoda) -lt 0.01) {
      $zrus = ([datetime]::Parse($cas).ToUniversalTime().AddMinutes(2)).ToString('yyyy-MM-ddTHH:mm:ssZ')
      [void](Add-Zaznam $den $navyk '' $zrus $id)
    }
  } elseif ((Get-Nahoda) -lt $nula) {
    [void](Add-Zaznam $den $navyk 0 (Get-Cas $den $hodOd $hodDo))
  }
}

$navyky = @{}
foreach ($n in $r.navyky) { $navyky[$n.id] = $n }
$generovane = @('kartacek', 'beh', 'cviceni', 'kroky', 'hra_synove', 'spanek', 'alkohol', 'voda', 'cteni')

foreach ($navyk in $generovane) {
  $n = $navyky[$navyk]
  if (-not $n) { Write-Host "  $navyk – v Navyky není, přeskakuji" -ForegroundColor Yellow; continue }
  # Rozsah dní: od max(-Od, platny_od) do min(den před prvním záznamem, platny_do)
  $odDne = $start
  if ($n.platny_od -and [datetime]$n.platny_od -gt $odDne) { $odDne = [datetime]$n.platny_od }
  # Konec: den před původním začátkem testovacích dat (14. 11., u kroků 28. 11.) – dny v původních
  # testovacích datech zůstanou, jak byly (i ty bez záznamu); pojistka: i před prvním existujícím záznamem
  $doDne = [datetime]$(if ($navyk -eq 'kroky') { '2026-11-27' } else { '2026-11-13' })
  if ($prvni.ContainsKey($navyk) -and ([datetime]$prvni[$navyk]).AddDays(-1) -lt $doDne) { $doDne = ([datetime]$prvni[$navyk]).AddDays(-1) }
  if ($n.platny_do -and [datetime]$n.platny_do -lt $doDne) { $doDne = [datetime]$n.platny_do }
  $pred = $zaznamy.Count

  for ($d = $odDne; $d -le $doDne; $d = $d.AddDays(1)) {
    $script:poradi = 0
    $m = $motivace[$d.ToString('yyyy-MM-dd')]
    $vikend = ($d.DayOfWeek -eq 'Saturday' -or $d.DayOfWeek -eq 'Sunday')
    $leto = ($d.Month -ge 5 -and $d.Month -le 9)
    $svatky = ($d.ToString('MM-dd') -ge '12-20' -or $d.ToString('MM-dd') -le '01-01')

    switch ($navyk) {
      'kartacek'   { Add-Stav $d $navyk (0.45 + 0.5 * $m) 0.10 21 23 }
      'beh'        { Add-Stav $d $navyk ((0.10 + 0.25 * $m) * $(if ($vikend) { 1.7 } else { 1 })) 0.03 7 19 }
      'cviceni'    { Add-Stav $d $navyk ((0.15 + 0.40 * $m) * $(if ($vikend) { 0.7 } else { 1 })) 0.05 18 21 }
      'hra_synove' { Add-Stav $d $navyk (Get-Omez (0.45 + 0.4 * $m + $(if ($vikend) { 0.2 } else { 0 })) 0 0.98) 0.10 17 20 }
      'cteni'      { Add-Stav $d $navyk (0.25 + 0.35 * $m) 0.05 21 23 }

      'kroky' {
        if ((Get-Nahoda) -lt 0.04) { break }   # den bez záznamu (= 0 kroků)
        $celkem = [int](Get-Omez (Get-Normal (5500 + 4000 * $m + $(if ($leto) { 800 } else { 0 })) 2000) 1500 20000)
        if ((Get-Nahoda) -lt 0.3) {            # 2 zápisy za den (součet)
          $cast = [int]($celkem * (0.3 + 0.4 * (Get-Nahoda)))
          [void](Add-Zaznam $d $navyk $cast (Get-Cas $d 12 14))
          [void](Add-Zaznam $d $navyk ($celkem - $cast) (Get-Cas $d 20 22.5))
        } else {
          [void](Add-Zaznam $d $navyk $celkem (Get-Cas $d 20 22.5))
        }
      }

      'spanek' {
        if ((Get-Nahoda) -ge 0.90) { break }   # nezapsáno (vynechat = nehodnotí se)
        $h = Get-Ctvrt (Get-Omez (Get-Normal (6.3 + 0.9 * $m + $(if ($vikend) { 0.4 } else { 0 })) 0.6) 4.5 9.5)
        $cas = Get-Cas $d 6 8
        [void](Add-Zaznam $d $navyk $h $cas)
        if ((Get-Nahoda) -lt 0.03) {           # oprava: novější zápis vyhrává (agregace posledni)
          $oprava = ([datetime]::Parse($cas).ToUniversalTime().AddMinutes(30)).ToString('yyyy-MM-ddTHH:mm:ssZ')
          [void](Add-Zaznam $d $navyk (Get-Ctvrt (Get-Omez ($h + (Get-Normal 0 0.5)) 4.5 9.5)) $oprava)
        }
      }

      'alkohol' {
        $patekSobota = ($d.DayOfWeek -eq 'Friday' -or $d.DayOfWeek -eq 'Saturday')
        $p = $(if ($patekSobota) { 0.55 - 0.35 * $m } else { 0.12 - 0.08 * $m }) + $(if ($svatky) { 0.3 } else { 0 })
        if ((Get-Nahoda) -lt $p) {
          [void](Add-Zaznam $d $navyk (Get-Cele 1 $(if ($patekSobota) { 3 } else { 2 })) (Get-Cas $d 18 23))
        } elseif ((Get-Nahoda) -lt 0.08) {
          [void](Add-Zaznam $d $navyk 0 (Get-Cas $d 20 23))     # výslovně "nic"
        }
      }

      'voda' {
        if ((Get-Nahoda) -ge 0.85) { break }   # nezapsáno (= 0)
        $celkem = Get-Ctvrt (Get-Omez (Get-Normal (1.0 + 0.7 * $m) 0.35) 0.25 3)
        if ($celkem -lt 0.25) { $celkem = 0.25 }
        $pocet = [Math]::Min((Get-Cele 1 3), [int]($celkem / 0.25))
        $zbyva = $celkem
        for ($i = 1; $i -le $pocet; $i++) {
          $kus = $(if ($i -eq $pocet) { $zbyva } else { [Math]::Max(0.25, (Get-Ctvrt ($celkem / $pocet))) })
          if ($kus -gt $zbyva) { $kus = $zbyva }
          if ($kus -le 0) { break }
          [void](Add-Zaznam $d $navyk $kus (Get-Cas $d (8 + 4 * ($i - 1)) (11 + 4 * ($i - 1))))
          $zbyva -= $kus
        }
      }
    }
  }
  Write-Host ("  {0,-12} {1} – {2}: {3,5} záznamů" -f $navyk, $odDne.ToString('yyyy-MM-dd'), $doDne.ToString('yyyy-MM-dd'), ($zaznamy.Count - $pred))
}

# Seřadit podle data a času zápisu (jako by vznikaly postupně)
$serazene = @($zaznamy | Sort-Object { $_.datum }, { $_.zapsano })
Write-Host "Celkem vygenerováno: $($serazene.Count) záznamů"

if ($Nahled) { Write-Host 'Náhled – nic nezapsáno.' -ForegroundColor Yellow; exit 0 }

# --- 4. Zápis po dávkách (API bere max. 500 záznamů naráz) -------------------
$pridano = 0; $preskoceno = 0; $chyb = 0
for ($i = 0; $i -lt $serazene.Count; $i += 500) {
  $davka = $serazene[$i..([Math]::Min($i + 499, $serazene.Count - 1))]
  $odp = Send-Api @{ akce = 'zapis'; token = $cfg.token; zaznamy = $davka }
  if ($odp.ok -ne $true) { Write-Host "Chyba API: $($odp.chyba) $($odp.zprava)" -ForegroundColor Red; exit 1 }
  $pridano += @($odp.pridano).Count; $preskoceno += @($odp.preskoceno).Count; $chyb += @($odp.chyby).Count
  foreach ($ch in @($odp.chyby)) { Write-Host "  chyba $($ch.id): $($ch.chyba)" -ForegroundColor Red }
  Write-Host "  dávka $([int]($i / 500) + 1): přidáno $(@($odp.pridano).Count), v listu celkem $($odp.celkem)"
}
Write-Host "Hotovo: přidáno $pridano, přeskočeno $preskoceno, chyb $chyb" -ForegroundColor $(if ($chyb) { 'Red' } else { 'Green' })
if ($chyb) { exit 1 }
