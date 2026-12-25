#!/usr/bin/env bash
# =============================================================================
# SMART CMMS - DỰNG MÔI TRƯỜNG DEMO BẰNG 1 LỆNH (SV06) - macOS / Linux / Git Bash
#
#   ./devops/setup-demo.sh                 dựng Docker + schema + 300 thiết bị + 1.000 phiếu
#   ./devops/setup-demo.sh --test-users    thêm tài khoản qa_* cho Postman / conflict-test
#   ./devops/setup-demo.sh --skip-install  bỏ qua npm ci
#
# Chạy lại được nhiều lần. Script KHÔNG xóa database: chỉ phiếu WO-SEED-* được sinh lại.
# Biến môi trường (DB_NAME, DB_PORT...) được ưu tiên hơn file .env.
# =============================================================================
set -euo pipefail

cd "$(dirname "$0")/.."

SKIP_INSTALL=0
TEST_USERS=0
for arg in "$@"; do
  case "$arg" in
    --skip-install) SKIP_INSTALL=1 ;;
    --test-users) TEST_USERS=1 ;;
    -h|--help) sed -n '3,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Tham số không hợp lệ: $arg (xem --help)" >&2; exit 2 ;;
  esac
done

step() { printf '\n==> %s\n' "$1"; }
die() { printf '\nLỖI: %s\n' "$1" >&2; exit 1; }

# Lấy giá trị: biến môi trường -> .env -> mặc định
setting() {
  local value="${!1:-}"
  if [ -z "$value" ]; then
    value="$(sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" .env | tail -n 1 | tr -d '\r"' | sed "s/[[:space:]]*$//; s/'//g")"
  fi
  printf '%s' "${value:-$2}"
}

step "1/6 Kiểm tra công cụ"
for tool in docker node npm; do
  command -v "$tool" >/dev/null 2>&1 || die "Chưa cài $tool"
done
docker info >/dev/null 2>&1 || die "Docker chưa chạy. Hãy mở Docker Desktop rồi chạy lại."
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ] || die "Cần Node.js >= 18"
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Đã tạo .env từ .env.example"
fi
if [ "$(setting DB_SYNCHRONIZE false)" = true ]; then
  echo "CẢNH BÁO: .env đang đặt DB_SYNCHRONIZE=true, TypeORM sẽ xóa index của schema chính thức. Nên đổi thành false."
fi

export DB_NAME="$(setting DB_NAME smart_cmms_db)"
export DB_USERNAME="$(setting DB_USERNAME postgres)"
psql_db() { docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$DB_USERNAME" "$@"; }

step "2/6 Khởi động PostgreSQL, Redis, pgAdmin"
docker compose up -d --wait || die "Docker Compose không khởi động được. Nếu trùng cổng, đổi DB_PORT / REDIS_PORT trong .env."
if [ "$(psql_db -d postgres -Atc "SELECT count(*) FROM pg_database WHERE datname = '$DB_NAME'")" = 0 ]; then
  docker compose exec -T postgres createdb -U "$DB_USERNAME" "$DB_NAME"
  echo "Đã tạo database $DB_NAME"
fi

TABLES="$(psql_db -d "$DB_NAME" -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")"
if [ "$TABLES" = 0 ]; then
  psql_db -q -1 -d "$DB_NAME" < backend/src/database/smart_cmms_db.sql >/dev/null 2>&1 || die "Không nạp được smart_cmms_db.sql"
  echo "Đã nạp schema chính thức vào $DB_NAME"
elif [ "$(psql_db -d "$DB_NAME" -Atc "SELECT to_regclass('public.notifications') IS NULL")" = t ]; then
  die "Database $DB_NAME do TypeORM tự tạo nên thiếu bảng (notifications...). Đặt DB_NAME khác trong .env rồi chạy lại; script không xóa dữ liệu cũ."
fi

step "3/6 Cài thư viện"
if [ "$SKIP_INSTALL" = 1 ]; then echo "Bỏ qua (--skip-install)"; else npm ci --no-audit --no-fund; fi

step "4/6 Build backend và tạo tài khoản admin"
npm run build:backend
# Dùng cổng trống để không đụng backend đang chạy ở cổng 3000
TEMP_PORT="$(node -e 'const s=require("net").createServer().listen(0,()=>{console.log(s.address().port);s.close()})')"
LOG_FILE="$(mktemp)"
(cd backend && APP_PORT="$TEMP_PORT" DB_SYNCHRONIZE=false exec node dist/main) >"$LOG_FILE" 2>&1 &
BACKEND_PID=$!
trap 'kill "$BACKEND_PID" 2>/dev/null || true; rm -f "$LOG_FILE"' EXIT
READY=0
for _ in $(seq 1 60); do
  if grep -q "is running on" "$LOG_FILE"; then READY=1; break; fi
  kill -0 "$BACKEND_PID" 2>/dev/null || break
  sleep 1
done
if [ "$READY" != 1 ]; then tail -n 30 "$LOG_FILE" >&2; die "Backend không khởi động được (log ở trên)."; fi
kill "$BACKEND_PID" 2>/dev/null || true
wait "$BACKEND_PID" 2>/dev/null || true
echo "Backend khởi động được với database $DB_NAME"

step "5/6 Seed dữ liệu"
npm run seed:zentech --workspace=backend
psql_db -q -d "$DB_NAME" < devops/seed/seed_1000_work_orders.sql >/dev/null
if [ "$TEST_USERS" = 1 ]; then
  psql_db -q -d "$DB_NAME" < devops/postman/seed-test-users.sql >/dev/null
  echo "Đã thêm tài khoản qa_* (mật khẩu Test@123)"
fi

step "6/6 Kiểm tra dữ liệu"
ASSETS="$(psql_db -d "$DB_NAME" -Atc "SELECT count(*) FROM assets WHERE asset_code ~ '^AST-[0-9]{3}$'")"
ORDERS="$(psql_db -d "$DB_NAME" -Atc "SELECT count(*) FROM work_orders WHERE work_order_code LIKE 'WO-SEED-%'")"
echo "Thiết bị: $ASSETS/300 · Work Orders: $ORDERS/1000"
[ "$ASSETS" = 300 ] && [ "$ORDERS" = 1000 ] || die "Số lượng dữ liệu không đúng."

cat <<INFO

Hoàn tất. Mở 2 cửa sổ terminal:
  npm run dev:backend     -> http://localhost:$(setting APP_PORT 3000)/api/docs
  npm run dev:frontend    -> http://localhost:5173

Tài khoản: admin (Admin@123456) · quanly01, ktv01 (Test@123)
INFO
