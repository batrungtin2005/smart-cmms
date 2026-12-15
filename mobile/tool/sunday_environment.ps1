# Dot-source from repository root: . ./mobile/tool/sunday_environment.ps1
# Credentials continue to come from the private root .env.
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '5433'
$env:DB_NAME = 'smart_cmms_mobile_dev'
$env:REDIS_HOST = '127.0.0.1'
$env:REDIS_PORT = '6380'
$env:APP_PORT = '3001'
$env:MOBILE_API_BASE_URL = 'http://127.0.0.1:3001/api/v1'
$env:DB_SYNCHRONIZE = 'false'
$env:PM_CRON_ENABLED = 'false'
$env:NOTIFICATIONS_CRON_ENABLED = 'false'
$env:ANDROID_SERIAL = 'emulator-5556'
