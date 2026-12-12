import { useCallback, useEffect, useState } from "react";
import {
  Wrench,
  Activity,
  Clock,
  CheckCircle2,
  ShieldAlert,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";
import { Link } from "react-router-dom";
import apiClient from "../services/api-client";

interface StatusCount {
  status: string;
  count: number;
}

interface PriorityCount {
  priority: string;
  count: number;
}

interface TopFailureAsset {
  asset_id: string;
  asset_code: string;
  name: string;
  failures: number;
}

interface DashboardReportData {
  assetStatus: StatusCount[];
  workOrderStatus: StatusCount[];
  workOrderPriority: PriorityCount[];
  topFailureAssets: TopFailureAsset[];
}

interface KpiSummaryData {
  totalFailures: number;
  totalRepairTimeHours: number;
  totalDowntimeHours: number;
  operatingHours: number | null;
  mttrHours?: number | null;
  mtbfHours?: number | null;
  availabilityPercent?: number | null;
}

interface UrgentWorkOrderItem {
  id: string;
  workOrderCode?: string;
  title: string;
  status: string;
  priority: string;
  scheduledEndDate?: string | null;
  asset?: {
    assetCode?: string;
    name?: string;
  };
  assignedTechnician?: {
    fullName?: string;
    username?: string;
  } | null;
}

const ASSET_STATUS_META: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: "Hoạt động (ACTIVE)", color: "#16a34a" },
  OPERATIONAL: { label: "Hoạt động", color: "#16a34a" },
  UNDER_MAINTENANCE: { label: "Đang bảo trì", color: "#d97706" },
  MAINTENANCE: { label: "Đang bảo trì", color: "#d97706" },
  DOWN: { label: "Sự cố / Dừng máy", color: "#dc2626" },
  BROKEN: { label: "Sự cố / Hỏng", color: "#dc2626" },
  DECOMMISSIONED: { label: "Ngừng sử dụng", color: "#64748b" },
};

function getCurrentRole(): string {
  try {
    const raw =
      localStorage.getItem("user_info") || localStorage.getItem("user");
    if (raw) {
      const parsed = JSON.parse(raw);
      const roleName =
        typeof parsed.role === "string" ? parsed.role : parsed.role?.name;
      if (roleName) return String(roleName).toUpperCase();
    }
  } catch {
    // ignore
  }
  return "ADMIN";
}

export default function Dashboard() {
  const roleName = getCurrentRole();
  const canViewReports =
    roleName === "ADMIN" || roleName === "MAINTENANCE_MANAGER";

  const [dashboardData, setDashboardData] =
    useState<DashboardReportData | null>(null);
  const [kpiSummary, setKpiSummary] = useState<KpiSummaryData | null>(null);
  const [urgentOrders, setUrgentOrders] = useState<UrgentWorkOrderItem[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const requests: Promise<unknown>[] = [
        apiClient.get("/work-orders", {
          params: { page: 1, limit: 8, priority: "HIGH" },
        }),
      ];
      if (canViewReports) {
        requests.push(apiClient.get("/reports/dashboard"));
        requests.push(
          apiClient.get("/reports/kpi/mttr-mtbf", {
            params: { page: 1, limit: 10 },
          }),
        );
      }

      const results = await Promise.allSettled(requests);

      if (results[0].status === "fulfilled") {
        const woRes = results[0].value as {
          data?: {
            data?: { items?: UrgentWorkOrderItem[] };
            items?: UrgentWorkOrderItem[];
          };
        };
        const items = woRes.data?.data?.items ?? woRes.data?.items ?? [];
        setUrgentOrders(
          Array.isArray(items)
            ? items.filter(
                (w) => w.status !== "CLOSED" && w.status !== "CANCELLED",
              )
            : [],
        );
      }

      if (canViewReports && results[1]?.status === "fulfilled") {
        const dashRes = results[1].value as {
          data?: { data?: DashboardReportData } & DashboardReportData;
        };
        setDashboardData(dashRes.data?.data ?? dashRes.data ?? null);
      }

      if (canViewReports && results[2]?.status === "fulfilled") {
        const kpiRes = results[2].value as {
          data?: {
            data?: { summary?: KpiSummaryData };
            summary?: KpiSummaryData;
          };
        };
        const summary =
          kpiRes.data?.data?.summary ?? kpiRes.data?.summary ?? null;
        setKpiSummary(summary);
      }
    } finally {
      setLoading(false);
    }
  }, [canViewReports]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const assetPieData = (dashboardData?.assetStatus ?? []).map((item) => {
    const meta = ASSET_STATUS_META[item.status] || {
      label: item.status,
      color: "#0284c7",
    };
    return {
      name: meta.label,
      value: Number(item.count) || 0,
      color: meta.color,
    };
  });

  const totalAssets = assetPieData.reduce((acc, cur) => acc + cur.value, 0);

  const priorityBarData = (dashboardData?.workOrderPriority ?? []).map(
    (item) => ({
      priority: item.priority,
      count: Number(item.count) || 0,
    }),
  );

  const totalWorkOrders = (dashboardData?.workOrderStatus ?? []).reduce(
    (acc, cur) => acc + (Number(cur.count) || 0),
    0,
  );

  const formatMetricHours = (val?: number | null) => {
    if (val === null || val === undefined || Number.isNaN(Number(val))) {
      return "N/A";
    }
    return `${Number(val).toFixed(2)} giờ`;
  };

  return (
    <div style={{ paddingBottom: "30px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "20px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, color: "#0f172a" }}>
            Dashboard Quản trị (KPI Analytics)
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            Báo cáo thời gian thực chỉ số vận hành và tình trạng thiết bị
          </p>
        </div>
        <button
          onClick={fetchDashboard}
          disabled={loading}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "8px 14px",
            background: "#fff",
            border: "1px solid #cbd5e1",
            borderRadius: "6px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          <RefreshCw size={15} /> {loading ? "Đang tải..." : "Làm mới dữ liệu"}
        </button>
      </div>

      {canViewReports && (
        <>
          {/* Grid 4 Thẻ KPI từ API */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "16px",
              marginBottom: "24px",
            }}
          >
            <div
              style={{
                background: "#fff",
                padding: "20px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "8px",
                }}
              >
                <span
                  style={{
                    fontSize: "13px",
                    color: "#64748b",
                    fontWeight: "bold",
                  }}
                >
                  MTTR (T.gian sửa TB)
                </span>
                <Clock size={20} color="#0284c7" />
              </div>
              <div style={{ fontSize: "24px", fontWeight: "bold" }}>
                {formatMetricHours(kpiSummary?.mttrHours)}
              </div>
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                Tổng sửa chữa: {kpiSummary?.totalRepairTimeHours ?? 0} giờ
              </span>
            </div>

            <div
              style={{
                background: "#fff",
                padding: "20px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "8px",
                }}
              >
                <span
                  style={{
                    fontSize: "13px",
                    color: "#64748b",
                    fontWeight: "bold",
                  }}
                >
                  MTBF (T.gian giữa 2 sự cố)
                </span>
                <Activity size={20} color="#16a34a" />
              </div>
              <div style={{ fontSize: "24px", fontWeight: "bold" }}>
                {formatMetricHours(kpiSummary?.mtbfHours)}
              </div>
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                Tổng số sự cố tính KPI: {kpiSummary?.totalFailures ?? 0} lần
              </span>
            </div>

            <div
              style={{
                background: "#fff",
                padding: "20px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "8px",
                }}
              >
                <span
                  style={{
                    fontSize: "13px",
                    color: "#64748b",
                    fontWeight: "bold",
                  }}
                >
                  Độ sẵn sàng / Giờ vận hành
                </span>
                <Wrench size={20} color="#d97706" />
              </div>
              <div style={{ fontSize: "24px", fontWeight: "bold" }}>
                {kpiSummary?.availabilityPercent != null
                  ? `${Number(kpiSummary.availabilityPercent).toFixed(1)}%`
                  : `${kpiSummary?.operatingHours ?? 0} giờ`}
              </div>
              <span style={{ fontSize: "12px", color: "#64748b" }}>
                Downtime: {kpiSummary?.totalDowntimeHours ?? 0} giờ
              </span>
            </div>

            <div
              style={{
                background: "#fff",
                padding: "20px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "8px",
                }}
              >
                <span
                  style={{
                    fontSize: "13px",
                    color: "#64748b",
                    fontWeight: "bold",
                  }}
                >
                  Tổng Work Orders
                </span>
                <CheckCircle2 size={20} color="#475569" />
              </div>
              <div style={{ fontSize: "24px", fontWeight: "bold" }}>
                {totalWorkOrders.toLocaleString("vi-VN")} phiếu
              </div>
              <span style={{ fontSize: "12px", color: "#16a34a" }}>
                Trên tổng số {totalAssets} thiết bị
              </span>
            </div>
          </div>

          {/* Biểu đồ Recharts từ GET /reports/dashboard */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))",
              gap: "20px",
              marginBottom: "24px",
            }}
          >
            <div
              style={{
                background: "#fff",
                padding: "20px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
              }}
            >
              <h3 style={{ margin: "0 0 16px 0", fontSize: "16px" }}>
                Tỉ lệ tình trạng thiết bị ({totalAssets} thiết bị)
              </h3>
              <div style={{ height: 250 }}>
                {assetPieData.length === 0 ? (
                  <div
                    style={{
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#94a3b8",
                    }}
                  >
                    Chưa có dữ liệu trạng thái thiết bị
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={assetPieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={85}
                        dataKey="value"
                      >
                        {assetPieData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div
              style={{
                background: "#fff",
                padding: "20px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
              }}
            >
              <h3 style={{ margin: "0 0 16px 0", fontSize: "16px" }}>
                Phân bổ Work Orders theo độ ưu tiên
              </h3>
              <div style={{ height: 250 }}>
                {priorityBarData.length === 0 ? (
                  <div
                    style={{
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#94a3b8",
                    }}
                  >
                    Chưa có dữ liệu Work Orders
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={priorityBarData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="priority" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Bar
                        dataKey="count"
                        name="Số lượng phiếu"
                        fill="#0284c7"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Bảng công việc khẩn cấp từ GET /work-orders */}
      <div
        style={{
          background: "#fff",
          borderRadius: "10px",
          border: "1px solid #e2e8f0",
          padding: "20px",
          boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "16px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <ShieldAlert size={20} color="#dc2626" />
            <h3 style={{ margin: 0, fontSize: "16px", color: "#0f172a" }}>
              Công việc ưu tiên cao đang mở (High Priority)
            </h3>
          </div>
          <Link
            to="/work-orders"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "13px",
              color: "#0284c7",
              textDecoration: "none",
              fontWeight: 500,
            }}
          >
            Xem tất cả phiếu <ArrowUpRight size={16} />
          </Link>
        </div>

        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "14px",
            textAlign: "left",
          }}
        >
          <thead>
            <tr
              style={{
                borderBottom: "1px solid #e2e8f0",
                color: "#64748b",
                backgroundColor: "#f8fafc",
              }}
            >
              <th style={{ padding: "10px 12px" }}>Mã phiếu</th>
              <th style={{ padding: "10px 12px" }}>Thiết bị</th>
              <th style={{ padding: "10px 12px" }}>Nội dung công việc</th>
              <th style={{ padding: "10px 12px" }}>Kỹ thuật viên</th>
              <th style={{ padding: "10px 12px" }}>Trạng thái</th>
              <th style={{ padding: "10px 12px" }}>Hạn xử lý</th>
            </tr>
          </thead>
          <tbody>
            {urgentOrders.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  style={{
                    padding: "20px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  Không có phiếu ưu tiên cao nào đang mở.
                </td>
              </tr>
            ) : (
              urgentOrders.map((wo) => (
                <tr
                  key={wo.id}
                  style={{
                    borderBottom: "1px solid #f1f5f9",
                    color: "#1e293b",
                  }}
                >
                  <td
                    style={{
                      padding: "12px",
                      fontWeight: "bold",
                      color: "#dc2626",
                    }}
                  >
                    {wo.workOrderCode || wo.id.slice(0, 8)}
                  </td>
                  <td style={{ padding: "12px", fontWeight: 500 }}>
                    {wo.asset
                      ? `${wo.asset.assetCode || ""} - ${wo.asset.name || ""}`
                      : "—"}
                  </td>
                  <td style={{ padding: "12px", color: "#475569" }}>
                    {wo.title}
                  </td>
                  <td style={{ padding: "12px" }}>
                    {wo.assignedTechnician?.fullName ||
                      wo.assignedTechnician?.username ||
                      "Chưa phân công"}
                  </td>
                  <td style={{ padding: "12px" }}>
                    <span
                      style={{
                        padding: "4px 8px",
                        borderRadius: "999px",
                        fontSize: "12px",
                        fontWeight: 600,
                        backgroundColor:
                          wo.status === "IN_PROGRESS" ? "#fef3c7" : "#fee2e2",
                        color:
                          wo.status === "IN_PROGRESS" ? "#b45309" : "#b91c1c",
                      }}
                    >
                      {wo.status}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: "12px",
                      fontSize: "13px",
                      color: "#64748b",
                    }}
                  >
                    {wo.scheduledEndDate
                      ? new Date(wo.scheduledEndDate).toLocaleDateString(
                          "vi-VN",
                        )
                      : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
