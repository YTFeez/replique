# Construit dist\Replique\Replique.exe avec le compilateur C# fourni par Windows.
# Aucune installation nécessaire. Lancer build.cmd (ou ce script) après une modification.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$out = Join-Path $root 'dist\Replique'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (!(Test-Path $csc)) { throw "Compilateur C# introuvable : $csc" }

New-Item -ItemType Directory -Force $out | Out-Null
if (!(Test-Path "$root\host\icon.ico")) { & "$root\tools\make-icon.ps1" | Out-Null }

& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
    "/out:$out\Replique.exe" `
    "/win32icon:$root\host\icon.ico" `
    "/win32manifest:$root\host\app.manifest" `
    "/r:$root\lib\Microsoft.Web.WebView2.Core.dll" `
    "/r:$root\lib\Microsoft.Web.WebView2.WinForms.dll" `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll `
    /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    "$root\host\Program.cs"
if ($LASTEXITCODE -ne 0) { throw "La compilation a échoué." }

Copy-Item "$root\lib\*.dll" $out -Force
robocopy "$root\app" "$out\app" /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { throw "La copie du dossier app a échoué." }
$global:LASTEXITCODE = 0
"OK : $out\Replique.exe"
