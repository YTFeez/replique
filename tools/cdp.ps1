# Outil de test : pilote Replique.exe lance avec --debug-port (protocole DevTools).
#   -Eval "js"      evalue une expression dans la page et affiche le resultat
#   -File test.js   evalue le contenu d'un fichier
#   -Shot out.png   capture l'ecran de la page
#   -Key "Enter"    envoie une touche ; -Text "abc" tape du texte
#   -Click "x,y"    clic souris (ajouter -Double pour un double-clic, -Right pour le bouton droit)
param(
    [int]$Port = 9333,
    [string]$Eval,
    [string]$File,
    [string]$Shot,
    [string]$Key,
    [string]$Text,
    [string]$Type,
    [string]$After,
    [string]$Click,
    [string]$Drag,
    [switch]$Double,
    [switch]$Right
)
$ErrorActionPreference = 'Stop'
$target = (Invoke-RestMethod "http://127.0.0.1:$Port/json") | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
if (-not $target) { throw "Aucune page trouvee sur le port $Port" }
$ws = New-Object System.Net.WebSockets.ClientWebSocket
$ct = [Threading.CancellationToken]::None
$ws.ConnectAsync([Uri]$target.webSocketDebuggerUrl, $ct).Wait()
$script:msgId = 0

function Invoke-Cdp([string]$method, $params) {
    $script:msgId++
    $msg = @{ id = $script:msgId; method = $method; params = $params } | ConvertTo-Json -Depth 12 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
    $ws.SendAsync((New-Object System.ArraySegment[byte] -ArgumentList @(, $bytes)), 'Text', $true, $ct).Wait()
    $buf = New-Object byte[] 262144
    while ($true) {
        $ms = New-Object IO.MemoryStream
        do {
            $r = $ws.ReceiveAsync((New-Object System.ArraySegment[byte] -ArgumentList @(, $buf)), $ct).Result
            $ms.Write($buf, 0, $r.Count)
        } while (-not $r.EndOfMessage)
        $txt = [Text.Encoding]::UTF8.GetString($ms.ToArray())
        if ($txt -match ('^\{"id":' + $script:msgId + '[,}]')) { return $txt }
    }
}

function Invoke-Js([string]$code) {
    $res = Invoke-Cdp 'Runtime.evaluate' @{ expression = $code; awaitPromise = $true; returnByValue = $true; userGesture = $true }
    if ($res.Length -gt 1500000) { return $res.Substring(0, 2000) }
    $o = $res | ConvertFrom-Json
    if ($o.result.exceptionDetails) {
        return 'EXCEPTION: ' + $o.result.exceptionDetails.exception.description
    }
    $v = $o.result.result.value
    if ($v -is [string]) { return $v }
    return ($v | ConvertTo-Json -Depth 8 -Compress)
}

try {
    if ($File) { $Eval = [IO.File]::ReadAllText((Resolve-Path $File), [Text.Encoding]::UTF8) }
    if ($Eval) { Invoke-Js $Eval }
    if ($Click) {
        $xy = $Click.Split(',')
        $x = [double]$xy[0]; $y = [double]$xy[1]
        $btn = if ($Right) { 'right' } else { 'left' }
        $count = if ($Double) { 2 } else { 1 }
        Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $x; y = $y } | Out-Null
        for ($i = 1; $i -le $count; $i++) {
            Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = $x; y = $y; button = $btn; clickCount = $i } | Out-Null
            Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = $x; y = $y; button = $btn; clickCount = $i } | Out-Null
        }
    }
    # -Drag "x1,y1,x2,y2,..." : glisser a la souris en passant par chaque point.
    if ($Drag) {
        $n = @($Drag.Split(',') | ForEach-Object { [double]$_ })
        Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $n[0]; y = $n[1] } | Out-Null
        Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mousePressed'; x = $n[0]; y = $n[1]; button = 'left'; buttons = 1; clickCount = 1 } | Out-Null
        for ($i = 2; $i -lt $n.Count; $i += 2) {
            $px = $n[$i - 2]; $py = $n[$i - 1]
            foreach ($t in 1..6) {
                $mx = $px + ($n[$i] - $px) * $t / 6; $my = $py + ($n[$i + 1] - $py) * $t / 6
                Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseMoved'; x = $mx; y = $my; button = 'left'; buttons = 1 } | Out-Null
            }
        }
        Invoke-Cdp 'Input.dispatchMouseEvent' @{ type = 'mouseReleased'; x = $n[$n.Count - 2]; y = $n[$n.Count - 1]; button = 'left'; clickCount = 1 } | Out-Null
    }
    if ($Text) { Invoke-Cdp 'Input.insertText' @{ text = $Text } | Out-Null }
    $codes = @{ Enter = 13; Backspace = 8; Tab = 9; Escape = 27; Delete = 46; ArrowLeft = 37; ArrowUp = 38; ArrowRight = 39; ArrowDown = 40 }
    function Send-Key([string]$k) {
        $p = @{ type = 'keyDown'; key = $k; code = $k; windowsVirtualKeyCode = $codes[$k] }
        if ($k -eq 'Enter') { $p.text = "`r" }
        Invoke-Cdp 'Input.dispatchKeyEvent' $p | Out-Null
        Invoke-Cdp 'Input.dispatchKeyEvent' @{ type = 'keyUp'; key = $k; code = $k; windowsVirtualKeyCode = $codes[$k] } | Out-Null
    }
    # -Type : frappe caractere par caractere, comme au clavier. {Enter}, {Backspace}, {Tab}, {ArrowUp}... pour les touches.
    if ($Type) {
        foreach ($tok in [regex]::Split($Type, '(\{[A-Za-z]+\})')) {
            if ($tok -match '^\{([A-Za-z]+)\}$' -and $codes.ContainsKey($Matches[1])) { Send-Key $Matches[1] }
            else { foreach ($ch in $tok.ToCharArray()) { Invoke-Cdp 'Input.dispatchKeyEvent' @{ type = 'char'; text = [string]$ch } | Out-Null } }
        }
    }
    if ($Key) { Send-Key $Key }
    if ($After) { Start-Sleep -Milliseconds 400; Invoke-Js $After }
    if ($Shot) {
        Start-Sleep -Milliseconds 250
        $res = Invoke-Cdp 'Page.captureScreenshot' @{ format = 'png' }
        $m = [regex]::Match($res, '"data":"([^"]+)"')
        if (-not $m.Success) { throw "Capture impossible : $($res.Substring(0, [Math]::Min(300, $res.Length)))" }
        $out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Shot)
        [IO.File]::WriteAllBytes($out, [Convert]::FromBase64String($m.Groups[1].Value))
        "Capture : $out"
    }
}
finally {
    try { $ws.Dispose() } catch { }
}
