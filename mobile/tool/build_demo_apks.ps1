# Build separate debug APKs for the project emulator and Android phones on LAN.
# Credentials are entered at login, never passed as compile-time definitions.
param(
    [string]$PhoneApiBaseUrl,
    [string]$EmulatorApiBaseUrl = 'http://10.0.2.2:3000/api/v1'
)
$ErrorActionPreference = 'Stop'
$mobileRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repoRoot = (Resolve-Path (Join-Path $mobileRoot '..')).Path
$output = Join-Path $mobileRoot 'build\demo'
New-Item -ItemType Directory -Force -Path $output | Out-Null

if (!$PhoneApiBaseUrl) {
    $addresses = @(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } |
        ForEach-Object { $_.IPv4Address.IPAddress } |
        Where-Object { $_ -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' })
    if ($addresses.Count -ne 1) {
        throw 'Pass -PhoneApiBaseUrl http://<PC-LAN-IP>:3000/api/v1 to choose the backend address.'
    }
    $PhoneApiBaseUrl = "http://$($addresses[0]):3000/api/v1"
}
foreach ($url in @($PhoneApiBaseUrl, $EmulatorApiBaseUrl)) {
    $parsed = $null
    if (![Uri]::TryCreate($url, [UriKind]::Absolute, [ref]$parsed) -or
        $parsed.Scheme -notin @('http', 'https') -or !$parsed.Host -or
        $parsed.UserInfo -or $parsed.Query -or $parsed.Fragment -or
        $parsed.AbsolutePath.TrimEnd('/') -ne '/api/v1') {
        throw 'API_BASE_URL must be an HTTP(S) URL ending in /api/v1 without credentials, query or fragment.'
    }
}
$flutter = (Get-Command flutter -ErrorAction Stop).Source
$versionLine = Get-Content (Join-Path $mobileRoot 'pubspec.yaml') | Where-Object { $_ -match '^version:' }
$version = ($versionLine -replace '^version:\s*', '').Trim()
$tag = $version.Replace('+', '-')
$sourceCommit = (& git -C $repoRoot rev-parse HEAD).Trim()
$dirty = [bool](& git -C $repoRoot status --porcelain --untracked-files=no)
$artifacts = @()
$savedDebug = $env:DEBUG
$env:DEBUG = ''
function Build-Demo([string]$Name, [string]$BaseUrl, [string]$Platforms) {
    Write-Host "Building $Name APK for $BaseUrl ..."
    $log = Join-Path $output "build-$Name.log"
    # Java and Gradle write harmless notices to stderr under Windows PowerShell 5.
    $savedPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $flutter build apk --debug "--target-platform=$Platforms" "--dart-define=API_BASE_URL=$BaseUrl" *> $log
        $buildExit = $LASTEXITCODE
    } finally { $ErrorActionPreference = $savedPreference }
    if ($buildExit -ne 0) { throw "Build failed. See $log" }
    $apk = Join-Path $output "smart-cmms-$tag-$Name-debug.apk"
    Copy-Item -LiteralPath (Join-Path $mobileRoot 'build\app\outputs\flutter-apk\app-debug.apk') -Destination $apk
    return [ordered]@{ name = $Name; file = $apk; apiBaseUrl = $BaseUrl; platforms = $Platforms;
        sha256 = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash.ToLower();
        bytes = (Get-Item -LiteralPath $apk).Length; debugSigned = $true; physicalDeviceTested = $false }
}
Push-Location $mobileRoot
try {
    $artifacts += Build-Demo 'emulator' $EmulatorApiBaseUrl 'android-x64'
    $artifacts += Build-Demo 'android-lan' $PhoneApiBaseUrl 'android-arm,android-arm64,android-x64'
    # Keep the standard path compatible with the existing emulator test tools.
    Copy-Item -LiteralPath $artifacts[0].file -Destination (Join-Path $mobileRoot 'build\app\outputs\flutter-apk\app-debug.apk')
    $manifest = [ordered]@{ builtAt = [DateTime]::UtcNow.ToString('o'); version = $version;
        sourceCommit = $sourceCommit; trackedChangesAtBuild = $dirty; artifacts = $artifacts;
        backendCredentialsIncluded = $false; physicalAcceptance = 'pending'; iosBuild = 'not-run' }
    [IO.File]::WriteAllText((Join-Path $output 'manifest.json'), ($manifest | ConvertTo-Json -Depth 7), (New-Object Text.UTF8Encoding($false)))
    Write-Host "PASS: two APKs and SHA-256 manifest saved in $output"
} finally {
    $env:DEBUG = $savedDebug
    Pop-Location
}
