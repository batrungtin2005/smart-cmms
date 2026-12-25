# =============================================================================
# SMART CMMS - DỰNG MÔI TRƯỜNG DEMO BẰNG 1 LỆNH (SV06) - Windows PowerShell 5.1+ / 7
#
#   powershell -ExecutionPolicy Bypass -File devops\setup-demo.ps1
#   ... -TestUsers      thêm tài khoản qa_* cho Postman / conflict-test
#   ... -SkipInstall    bỏ qua npm ci
#
# Chạy lại được nhiều lần. Script KHÔNG xóa database: chỉ phiếu WO-SEED-* được sinh lại.
# Biến môi trường (DB_NAME, DB_PORT...) được ưu tiên hơn file .env.
# =============================================================================
param([switch]$SkipInstall, [switch]$TestUsers)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Step($Text) { Write-Host "`n==> $Text" -ForegroundColor Cyan }
function Fail($Text) { Write-Host "`nLỖI: $Text" -ForegroundColor Red; exit 1 }
function Assert-Exit($Text) { if ($LASTEXITCODE -ne 0) { Fail $Text } }

# Lấy giá trị: biến môi trường -> .env -> mặc định
function Get-Setting($Name, $Default) {
    $value = [Environment]::GetEnvironmentVariable($Name)
    if (-not $value) {
        $line = Get-Content .env -Encoding UTF8 | Where-Object { $_ -match "^\s*$Name\s*=" } | Select-Object -Last 1
        if ($line) { $value = ($line -replace "^\s*$Name\s*=\s*", '').Trim().Trim('"', "'") }
    }
    if ($value) { $value } else { $Default }
}

# Copy file vào container rồi chạy psql -f: pipe của PowerShell 5.1 làm hỏng tiếng Việt UTF-8
function Invoke-SqlFile($Path) {
    docker compose cp $Path postgres:/tmp/setup-demo.sql
    Assert-Exit "Không copy được $Path vào container"
    docker compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U $env:DB_USERNAME -d $env:DB_NAME -f /tmp/setup-demo.sql | Out-Null
    Assert-Exit "Lỗi khi chạy $Path"
}
function Get-SqlValue($Database, $Sql) {
    $result = docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U $env:DB_USERNAME -d $Database -Atc $Sql
    Assert-Exit "Lỗi truy vấn database $Database"
    "$result".Trim()
}

Step '1/6 Kiểm tra công cụ'
foreach ($tool in 'docker', 'node', 'npm') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { Fail "Chưa cài $tool" }
}
docker version --format '{{.Server.Version}}' | Out-Null
Assert-Exit 'Docker chưa chạy. Hãy mở Docker Desktop rồi chạy lại.'
if ([int]((node --version) -replace '^v(\d+)\..*$', '$1') -lt 18) { Fail 'Cần Node.js >= 18' }
if (-not (Test-Path .env)) {
    Copy-Item .env.example .env
    Write-Host 'Đã tạo .env từ .env.example'
}
$env:DB_NAME = Get-Setting 'DB_NAME' 'smart_cmms_db'
$env:DB_USERNAME = Get-Setting 'DB_USERNAME' 'postgres'
if ((Get-Setting 'DB_SYNCHRONIZE' 'false') -eq 'true') {
    Write-Host 'CẢNH BÁO: .env đang đặt DB_SYNCHRONIZE=true, TypeORM sẽ xóa index của schema chính thức. Nên đổi thành false.' -ForegroundColor Yellow
}

Step '2/6 Khởi động PostgreSQL, Redis, pgAdmin'
docker compose up -d --wait
Assert-Exit 'Docker Compose không khởi động được. Nếu trùng cổng, đổi DB_PORT / REDIS_PORT trong .env.'
if ((Get-SqlValue 'postgres' "SELECT count(*) FROM pg_database WHERE datname = '$($env:DB_NAME)'") -eq '0') {
    docker compose exec -T postgres createdb -U $env:DB_USERNAME $env:DB_NAME
    Assert-Exit "Không tạo được database $($env:DB_NAME)"
    Write-Host "Đã tạo database $($env:DB_NAME)"
}

$tables = Get-SqlValue $env:DB_NAME "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'"
if ($tables -eq '0') {
    Invoke-SqlFile 'backend/src/database/smart_cmms_db.sql'
    Write-Host "Đã nạp schema chính thức vào $($env:DB_NAME)"
}
elseif ((Get-SqlValue $env:DB_NAME "SELECT to_regclass('public.notifications') IS NULL") -eq 't') {
    Fail "Database $($env:DB_NAME) do TypeORM tự tạo nên thiếu bảng (notifications...). Đặt DB_NAME khác trong .env rồi chạy lại; script không xóa dữ liệu cũ."
}

Step '3/6 Cài thư viện'
if ($SkipInstall) { Write-Host 'Bỏ qua (-SkipInstall)' }
else { npm ci --no-audit --no-fund; Assert-Exit 'npm ci thất bại' }

Step '4/6 Build backend và tạo tài khoản admin'
npm run build:backend
Assert-Exit 'Build backend thất bại'
# Dùng cổng trống để không đụng backend đang chạy ở cổng 3000
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listener.Start(); $tempPort = $listener.LocalEndpoint.Port; $listener.Stop()
$log = [System.IO.Path]::GetTempFileName()
$errorLog = [System.IO.Path]::GetTempFileName()
$oldPort = $env:APP_PORT; $oldSync = $env:DB_SYNCHRONIZE
$env:APP_PORT = "$tempPort"; $env:DB_SYNCHRONIZE = 'false'
$ready = $false
$backend = $null
try {
    $backend = Start-Process node -ArgumentList 'dist/main' -WorkingDirectory (Resolve-Path backend) `
        -RedirectStandardOutput $log -RedirectStandardError $errorLog -PassThru
    for ($i = 0; $i -lt 60; $i++) {
        if (Select-String -Path $log -Pattern 'is running on' -Quiet) { $ready = $true; break }
        if ($backend.HasExited) { break }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { Get-Content $log, $errorLog -Encoding UTF8 -Tail 30 | Write-Host }
}
finally {
    if ($backend -and -not $backend.HasExited) { $backend.Kill(); $backend.WaitForExit() }
    $env:APP_PORT = $oldPort; $env:DB_SYNCHRONIZE = $oldSync
    Remove-Item $log, $errorLog -ErrorAction SilentlyContinue
}
if (-not $ready) { Fail 'Backend không khởi động được (log ở trên).' }
Write-Host "Backend khởi động được với database $($env:DB_NAME)"

Step '5/6 Seed dữ liệu'
npm run seed:zentech --workspace=backend
Assert-Exit 'Seed 300 thiết bị thất bại'
Invoke-SqlFile 'devops/seed/seed_1000_work_orders.sql'
if ($TestUsers) {
    Invoke-SqlFile 'devops/postman/seed-test-users.sql'
    Write-Host 'Đã thêm tài khoản qa_* (mật khẩu Test@123)'
}

Step '6/6 Kiểm tra dữ liệu'
$assets = Get-SqlValue $env:DB_NAME "SELECT count(*) FROM assets WHERE asset_code ~ '^AST-[0-9]{3}$'"
$orders = Get-SqlValue $env:DB_NAME "SELECT count(*) FROM work_orders WHERE work_order_code LIKE 'WO-SEED-%'"
Write-Host "Thiết bị: $assets/300 - Work Orders: $orders/1000"
if ($assets -ne '300' -or $orders -ne '1000') { Fail 'Số lượng dữ liệu không đúng.' }

Write-Host @"

Hoàn tất. Mở 2 cửa sổ terminal:
  npm run dev:backend     -> http://localhost:$(Get-Setting 'APP_PORT' '3000')/api/docs
  npm run dev:frontend    -> http://localhost:5173

Tài khoản: admin (Admin@123456), quanly01 / ktv01 (Test@123)
"@
