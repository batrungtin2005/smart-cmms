# Reads the 300 public backend PNGs using the app's real Android scanner.
# Preserves the regular demo APK and app data. Does not log credentials.
param([string]$Serial = 'emulator-5554', [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$mobileRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$outputRoot = Join-Path $mobileRoot 'build\verification'
$fixture = Join-Path $outputRoot 'qr-300-fixture.json'
$fixtureData = Get-Content -LiteralPath $fixture -Raw -Encoding UTF8 | ConvertFrom-Json
if (!$fixtureData.passed -or $fixtureData.count -ne 300 -or $fixtureData.database -ne 'smart_cmms_mobile_dev') {
    throw 'Run node mobile/tool/prepare_qr_300_fixture.mjs successfully first.'
}
$flutter = (Get-Command flutter -ErrorAction Stop).Source
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
$emulator = Join-Path $env:LOCALAPPDATA 'Android\Sdk\emulator\emulator.exe'
$regularApk = Join-Path $mobileRoot 'build\app\outputs\flutter-apk\app-debug.apk'
$testApk = Join-Path $outputRoot 'qr-300-test.apk'
$reportPath = Join-Path $outputRoot 'qr-300-native-report.json'
$pendingReport = @{ checkedAt = [DateTime]::UtcNow.ToString('o'); passed = $false; count = 0; state = 'running' } | ConvertTo-Json
[IO.File]::WriteAllText($reportPath, $pendingReport, (New-Object Text.UTF8Encoding($false)))
$package = 'com.example.smart_cmms_mobile'
function Invoke-Adb([string[]]$AdbArguments) {
    $savedErrorPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $result = & $adb -s $Serial @AdbArguments 2>&1
        $adbExit = $LASTEXITCODE
    } finally { $ErrorActionPreference = $savedErrorPreference }
    if ($adbExit -ne 0) { throw "ADB $($AdbArguments[0]) failed ($adbExit): $($result -join ' ')" }
    return ($result -join "`n")
}
$startedEmulator = $false
$installedTest = $false
$savedApk = $null
$savedDebug = $env:DEBUG
$env:DEBUG = ''
Push-Location $mobileRoot
try {
    if (!$SkipBuild) {
        if (!(Test-Path -LiteralPath $regularApk)) { throw 'Build a regular demo APK first: flutter build apk --debug' }
        $savedApk = Join-Path $outputRoot "qr-300-demo-backup-$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds()).apk"
        Copy-Item -LiteralPath $regularApk -Destination $savedApk
        Write-Host 'Building scanner test APK before starting the emulator...'
        # Windows PowerShell 5 wraps native stderr (including Java's harmless
        # JAVA_TOOL_OPTIONS notice) in error records. Check the exit code.
        $savedErrorPreference = $ErrorActionPreference
        $ErrorActionPreference = 'Continue'
        try {
            & $flutter build apk --debug --no-pub --target=integration_test/qr_300_images_test.dart --dart-define=INTEGRATION_TEST_SHOULD_REPORT_RESULTS_TO_NATIVE=false *> (Join-Path $outputRoot 'dec08-native-build.log')
            $buildExit = $LASTEXITCODE
        } finally { $ErrorActionPreference = $savedErrorPreference }
        if ($buildExit -ne 0) { throw 'Native test build failed. See dec08-native-build.log.' }
        Copy-Item -LiteralPath $regularApk -Destination $testApk
        Copy-Item -LiteralPath $savedApk -Destination $regularApk
    } elseif (!(Test-Path -LiteralPath $testApk)) {
        throw 'No test APK available. Run without -SkipBuild first.'
    }
    if (!$savedApk) { $savedApk = $regularApk }
    $devices = & $adb devices
    if (!($devices -match "^$([regex]::Escape($Serial))\s+device$")) {
        if ($Serial -ne 'emulator-5554') { throw 'Connect the requested Android device first.' }
        $emulatorProcess = Start-Process -FilePath $emulator -ArgumentList @(
            '-avd', 'smart_cmms_api_30_light', '-memory', '1536', '-cores', '2',
            '-no-window', '-no-audio', '-no-snapshot', '-gpu', 'swiftshader',
            '-feature', '-Vulkan', '-timezone', 'Asia/Bangkok'
        ) -WindowStyle Hidden -PassThru
        $startedEmulator = $true
        Write-Host 'Waiting for the project emulator to boot...'
        $deadline = (Get-Date).AddMinutes(5)
        do {
            Start-Sleep -Seconds 3
            $state = @()
            $connected = & $adb devices
            if ($connected -match "^$([regex]::Escape($Serial))\s+device$") {
                $state = & $adb -s $Serial shell getprop sys.boot_completed
            }
            if ($emulatorProcess.HasExited) { throw 'The project emulator exited before boot.' }
        } while ($state -notcontains '1' -and (Get-Date) -lt $deadline)
        if ($state -notcontains '1') { throw 'Android boot timed out.' }
    }
    Invoke-Adb -AdbArguments @('shell', 'input', 'keyevent', '82') | Out-Null
    Invoke-Adb -AdbArguments @('shell', 'am', 'force-stop', $package) | Out-Null
    Invoke-Adb -AdbArguments @('install', '-r', $testApk) | Out-Null
    $installedTest = $true
    Invoke-Adb -AdbArguments @('push', $fixture, '/data/local/tmp/sv05-qr-300-fixture.json') | Out-Null
    Invoke-Adb -AdbArguments @('shell', 'run-as', $package, 'mkdir', '-p', 'cache') | Out-Null
    Invoke-Adb -AdbArguments @('shell', 'run-as', $package, 'cp', '/data/local/tmp/sv05-qr-300-fixture.json', 'cache/sv05-qr-300-fixture.json') | Out-Null
    Invoke-Adb -AdbArguments @('shell', 'run-as', $package, 'rm', '-f', 'cache/qr-300-native-report.json', 'code_cache/qr-300-native-report.json') | Out-Null
    Invoke-Adb -AdbArguments @('shell', 'am', 'start', '-n', "$package/.MainActivity") | Out-Null
    Write-Host 'Native mobile_scanner is decoding 300 backend PNGs...'
    $deadline = (Get-Date).AddMinutes(15)
    $report = $null
    do {
        Start-Sleep -Seconds 3
        # Flutter Android SDKs use cache or code_cache for Directory.systemTemp.
        $files = Invoke-Adb -AdbArguments @('shell', 'run-as', $package, 'find', 'cache', 'code_cache', '-maxdepth', '1', '-name', 'qr-300-native-report.json')
        $found = @($files -split '\r?\n' | Where-Object { $_ -in @('cache/qr-300-native-report.json', 'code_cache/qr-300-native-report.json') })
        if ($found.Count -gt 0) {
            $raw = Invoke-Adb -AdbArguments @('shell', 'run-as', $package, 'cat', $found[0])
            try { $report = ($raw -join "`n") | ConvertFrom-Json } catch { $report = $null }
        }
    } while (!$report -and (Get-Date) -lt $deadline)
    if (!$report) { throw 'Native scan timed out. Inspect adb logcat for the test process.' }
    $report | Add-Member -NotePropertyName apkSha256 -NotePropertyValue ((Get-FileHash -LiteralPath $testApk -Algorithm SHA256).Hash.ToLower()) -Force
    $report | Add-Member -NotePropertyName serial -NotePropertyValue $Serial -Force
    [IO.File]::WriteAllText($reportPath, ($report | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding($false)))
    if (!$report.passed -or $report.count -ne 300) { throw 'Native QR decoding failed. See qr-300-native-report.json.' }
    Write-Host "PASS: all 300 actual backend QR PNGs decoded on Android. Report: $reportPath"
} finally {
    try {
        if ($installedTest) {
            Invoke-Adb -AdbArguments @('shell', 'am', 'force-stop', $package) | Out-Null
            Invoke-Adb -AdbArguments @('install', '-r', $savedApk) | Out-Null
            Write-Host 'Restored the regular demo APK; app data was retained.'
        }
        if ($savedApk -and $savedApk -ne $regularApk -and (Test-Path -LiteralPath $savedApk)) {
            Copy-Item -LiteralPath $savedApk -Destination $regularApk
        }
        if ($startedEmulator) {
            Invoke-Adb -AdbArguments @('shell', 'reboot', '-p') | Out-Null
        }
    } finally {
        $env:DEBUG = $savedDebug
        Pop-Location
    }
}
