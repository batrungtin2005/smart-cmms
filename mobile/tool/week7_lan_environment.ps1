# Dot-source from the repository root. No credentials are exported by this file.
param([string]$LanIp)
if (!$LanIp) {
    $addresses = @(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } |
        ForEach-Object { $_.IPv4Address.IPAddress } |
        Where-Object { $_ -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' } |
        Select-Object -Unique)
    if ($addresses.Count -ne 1) { throw 'Pass -LanIp with the IPv4 address of your Wi-Fi/LAN adapter.' }
    $LanIp = $addresses[0]
}
$parsed = $null
if (![Net.IPAddress]::TryParse($LanIp, [ref]$parsed) -or
    $LanIp -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)') {
    throw 'Use a private IPv4 LAN address, for example 192.168.1.111.'
}
. (Join-Path $PSScriptRoot 'sunday_environment.ps1')
$env:MOBILE_API_BASE_URL = "http://$($parsed.ToString()):3001/api/v1"
$env:MOBILE_WEB_BASE_URL = "http://$($parsed.ToString()):5179"
$env:VITE_API_URL = $env:MOBILE_API_BASE_URL
$env:MOBILE_CHROME_DEBUG_URL = 'http://127.0.0.1:9227'
