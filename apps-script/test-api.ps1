<#
  Habit tracker – automatické testy API (jen pro TESTOVACÍ tabulku!)
  ------------------------------------------------------------------
  Tento soubor se do Apps Scriptu NEKOPÍRUJE. Spouští se na PC v PowerShellu:

      powershell -ExecutionPolicy Bypass -File ".\apps-script\test-api.ps1"

  Adresu web appky a token čte ze souboru (mimo složku projektu, aby nikdy nebyl v repu):
      %USERPROFILE%\.habit-tracker\test-api.json   →   { "url": "https://script.google.com/…/exec", "token": "…" }

  Každé spuštění přidá do listu Zaznamy 3 testovací řádky (id začíná "apitest-").
  Pojistka: když se tabulka nejmenuje "…TEST…", skript nic nezapíše a skončí.
#>
param(
  [string]$Konfigurace = (Join-Path $env:USERPROFILE '.habit-tracker\test-api.json')
)

$ErrorActionPreference = 'Stop'
$cfg = Get-Content $Konfigurace -Raw -Encoding UTF8 | ConvertFrom-Json

# --- Pomocné funkce ---------------------------------------------------------

# Pošle text jako POST a vrátí odpověď převedenou z JSON (UTF-8 kvůli diakritice)
function Send-Text([string]$text) {
  $bajty = [Text.Encoding]::UTF8.GetBytes($text)
  $r = Invoke-WebRequest -Uri $cfg.url -Method Post -Body $bajty `
         -ContentType 'text/plain; charset=utf-8' -UseBasicParsing
  return [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray()) | ConvertFrom-Json
}

# Pošle objekt jako JSON
function Send-Api($telo) {
  return Send-Text ($telo | ConvertTo-Json -Depth 10 -Compress)
}

$script:prosly = 0
$script:selhaly = 0
function Test-Podminka([string]$nazev, [bool]$ok, $odpoved) {
  if ($ok) {
    Write-Host "  OK    $nazev" -ForegroundColor Green
    $script:prosly++
  } else {
    Write-Host "  CHYBA $nazev" -ForegroundColor Red
    Write-Host ("        odpověď: " + ($odpoved | ConvertTo-Json -Depth 10 -Compress)) -ForegroundColor DarkGray
    $script:selhaly++
  }
}

$dnes = Get-Date -Format 'yyyy-MM-dd'
$ted = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
$znacka = Get-Date -Format 'yyyyMMdd-HHmmss'
$idA = "apitest-$znacka-a"
$idB = "apitest-$znacka-b"
$idC = "apitest-$znacka-c"
$token = $cfg.token

# --- 1. Bez tokenu / špatný token / špatný požadavek ------------------------
Write-Host "`n1) Ping a ochrana tokenem"

$r = [Text.Encoding]::UTF8.GetString((Invoke-WebRequest -Uri $cfg.url -UseBasicParsing).RawContentStream.ToArray()) | ConvertFrom-Json
Test-Podminka 'GET ping (bez tokenu)' ($r.ok -eq $true -and $r.aplikace -eq 'habit-tracker') $r

# Verze pravidel: Apps Script (soubor "pravidla") musí mít stejnou verzi jako app/pravidla.js v repu.
# Nesedí → změna pravidla.js se nezkopírovala do Apps Scriptu (nebo chybí nové nasazení).
$souborPravidel = Join-Path $PSScriptRoot '..\app\pravidla.js'
$verzeVRepu = [int]([regex]::Match((Get-Content $souborPravidel -Raw -Encoding UTF8), 'var PRAVIDLA_VERZE = (\d+);').Groups[1].Value)
Test-Podminka "verze pravidel: Apps Script $($r.pravidla_verze) = repo $verzeVRepu" ($r.pravidla_verze -eq $verzeVRepu) $r

$r = Send-Api @{ akce = 'nacti' }
Test-Podminka 'chybějící token → spatny_token' ($r.ok -eq $false -and $r.chyba -eq 'spatny_token' -and $null -eq $r.navyky) $r

$r = Send-Api @{ akce = 'nacti'; token = 'spatny-token-123' }
Test-Podminka 'špatný token → spatny_token' ($r.ok -eq $false -and $r.chyba -eq 'spatny_token' -and $null -eq $r.navyky) $r

$r = Send-Api @{ akce = 'zapis'; token = 'spatny-token-123'; zaznamy = @(@{ id = "$idA-x"; datum = $dnes; navyk_id = 'kartacek'; hodnota = 1 }) }
Test-Podminka 'zápis se špatným tokenem → spatny_token' ($r.ok -eq $false -and $r.chyba -eq 'spatny_token') $r

$r = Send-Text 'tohle neni json'
Test-Podminka 'nečitelný JSON → spatny_pozadavek' ($r.ok -eq $false -and $r.chyba -eq 'spatny_pozadavek') $r

$r = Send-Api @{ akce = 'smaz_vse'; token = $token }
Test-Podminka 'neznámá akce → spatny_pozadavek' ($r.ok -eq $false -and $r.chyba -eq 'spatny_pozadavek') $r

# --- 2. Čtení ---------------------------------------------------------------
Write-Host "`n2) Čtení"

$r = Send-Api @{ akce = 'nacti'; token = $token; od = 0 }
if ($r.ok -ne $true -or $r.tabulka -notmatch 'TEST') {
  Write-Host "Tabulka '$($r.tabulka)' není testovací (nebo nacti selhalo) → končím bez zápisu." -ForegroundColor Red
  $r | ConvertTo-Json -Depth 5
  exit 1
}
$celkem0 = $r.celkem
$posledni0 = $r.zaznamy[-1].id
Test-Podminka "nacti od 0: tabulka '$($r.tabulka)'" $true $r
Test-Podminka "nacti od 0: $($r.navyky.Count) návyků, má id/nazev/typ" ($r.navyky.Count -gt 0 -and $r.navyky[0].id -and $r.navyky[0].nazev -and $r.navyky[0].typ) $r.navyky[0]
Test-Podminka "nacti od 0: platny_od je text RRRR-MM-DD ($($r.navyky[0].platny_od))" ($r.navyky[0].platny_od -match '^\d{4}-\d{2}-\d{2}$') $r.navyky[0]
# List Nastaveni je od fáze 5 bez parametrů → stačí, že přišel objekt (může být prázdný)
Test-Podminka "nacti od 0: nastavení přišlo jako objekt" ($null -ne $r.nastaveni -and $r.nastaveni -is [psobject]) $r.nastaveni
Test-Podminka "nacti od 0: vráceno $($r.zaznamy.Count) záznamů = celkem $celkem0" ($r.zaznamy.Count -eq $celkem0 -and $r.od -eq 0) $null

$r = Send-Api @{ akce = 'nacti'; token = $token; od = $celkem0; posledni_id = $posledni0 }
Test-Podminka 'nacti od konce: 0 nových záznamů' ($r.ok -and $r.od -eq $celkem0 -and @($r.zaznamy).Count -eq 0) $r

$r = Send-Api @{ akce = 'nacti'; token = $token; od = $celkem0; posledni_id = 'nesedi-123' }
Test-Podminka 'nacti s nesedícím posledni_id → vše od začátku (od = 0)' ($r.ok -and $r.od -eq 0 -and $r.zaznamy.Count -eq $celkem0) $null

$r = Send-Api @{ akce = 'nacti'; token = $token; od = 5 }
Test-Podminka 'nacti od > 0 bez posledni_id → spatny_pozadavek' ($r.ok -eq $false -and $r.chyba -eq 'spatny_pozadavek') $r

# --- 3. Zápis ---------------------------------------------------------------
Write-Host "`n3) Zápis"

$zaznamA = @{ id = $idA; datum = $dnes; navyk_id = 'kartacek'; hodnota = 1; zapsano = $ted; rusi_id = '' }
$r = Send-Api @{ akce = 'zapis'; token = $token; zaznamy = @($zaznamA) }
Test-Podminka 'nový záznam A → pridano' ($r.ok -and @($r.pridano) -contains $idA -and $r.celkem -eq $celkem0 + 1) $r

$r = Send-Api @{ akce = 'zapis'; token = $token; zaznamy = @($zaznamA) }
Test-Podminka 'stejný záznam A znovu → preskoceno, žádná duplicita' ($r.ok -and @($r.preskoceno) -contains $idA -and @($r.pridano).Count -eq 0 -and $r.celkem -eq $celkem0 + 1) $r

$r = Send-Api @{ akce = 'zapis'; token = $token; zaznamy = @(@{ id = $idB; datum = $dnes; navyk_id = 'kartacek'; hodnota = ''; zapsano = $ted; rusi_id = $idA }) }
Test-Podminka 'rušicí řádek B (rusi_id = A) → pridano' ($r.ok -and @($r.pridano) -contains $idB -and $r.celkem -eq $celkem0 + 2) $r

$zaznamC = @{ id = $idC; datum = $dnes; navyk_id = 'voda'; hodnota = 0.5 }   # bez zapsano → doplní server
$r = Send-Api @{ akce = 'zapis'; token = $token; zaznamy = @($zaznamC, $zaznamC) }
Test-Podminka 'záznam C 2× v jedné dávce → 1× pridano, 1× preskoceno' ($r.ok -and @($r.pridano).Count -eq 1 -and @($r.preskoceno) -contains $idC -and $r.celkem -eq $celkem0 + 3) $r

# Chybné záznamy – žádný se nesmí zapsat
$chybne = @(
  @{ id = "$idA-e1"; datum = $dnes;        navyk_id = 'neexistuje'; hodnota = 1 },
  @{ id = "$idA-e2"; datum = '2026-02-30'; navyk_id = 'kartacek';   hodnota = 1 },
  @{ id = "$idA-e3"; datum = '2099-01-01'; navyk_id = 'kartacek';   hodnota = 1 },
  @{ id = "$idA-e4"; datum = $dnes;        navyk_id = 'kartacek';   hodnota = 5 },
  @{ id = "$idA-e5"; datum = $dnes;        navyk_id = 'kroky';      hodnota = 'abc' },
  @{ id = "$idA-e6"; datum = $dnes;        navyk_id = 'kartacek';   rusi_id = 'neexistuje-xyz' },
  @{ id = "$idA-e7"; datum = $dnes;        navyk_id = 'beh';        rusi_id = $idA },
  @{ id = 'spatne id s mezerou'; datum = $dnes; navyk_id = 'kartacek'; hodnota = 1 }
)
$r = Send-Api @{ akce = 'zapis'; token = $token; zaznamy = $chybne }
Test-Podminka "8 chybných záznamů → všechny v 'chyby', nic nezapsáno" ($r.ok -and @($r.chyby).Count -eq 8 -and @($r.pridano).Count -eq 0 -and $r.celkem -eq $celkem0 + 3) $r
foreach ($ch in $r.chyby) { Write-Host "        $($ch.id): $($ch.chyba)" -ForegroundColor DarkGray }

# --- 4. Přírůstkové čtení po zápisu ----------------------------------------
Write-Host "`n4) Přírůstkové čtení"

$r = Send-Api @{ akce = 'nacti'; token = $token; od = $celkem0; posledni_id = $posledni0 }
$z = @($r.zaznamy)
Test-Podminka 'nacti od původního konce → přesně 3 nové záznamy A, B, C' ($r.ok -and $z.Count -eq 3 -and $z[0].id -eq $idA -and $z[1].id -eq $idB -and $z[2].id -eq $idC) $r
Test-Podminka 'A: datum text, hodnota 1, bez rusi_id' ($z[0].datum -eq $dnes -and $z[0].hodnota -eq 1 -and $z[0].rusi_id -eq '' -and $z[0].zapsano -eq $ted) $z[0]
Test-Podminka 'B: rusi_id = A, hodnota prázdná' ($z[1].rusi_id -eq $idA -and $z[1].hodnota -eq '') $z[1]
Test-Podminka 'C: desetinné číslo 0.5, zapsano doplněno' ($z[2].hodnota -eq 0.5 -and $z[2].zapsano -ne '') $z[2]

# --- Souhrn -----------------------------------------------------------------
Write-Host "`nVýsledek: $script:prosly OK, $script:selhaly CHYBA" -ForegroundColor $(if ($script:selhaly) { 'Red' } else { 'Green' })
Write-Host "Testovací záznamy: $idA, $idB, $idC"
if ($script:selhaly) { exit 1 }
