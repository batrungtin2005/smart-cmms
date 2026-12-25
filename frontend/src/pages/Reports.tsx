import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  TrendingUp,
  ShieldAlert,
  Download,
  Filter,
  RotateCcw,
} from "lucide-react";
import apiClient from "../services/api-client";

interface TopFailureAsset {
  asset_id: string;
  asset_code: string;
  name: string;
  failures: number;
}

interface TopConsumedPart {
  id: string;
  part_code: string;
  name: string;
  unit: string;
  quantity: number;
  cost: string | number;
}

interface DashboardReport {
  topFailureAssets: TopFailureAsset[];
  topConsumedParts: TopConsumedPart[];
}

interface AssetKpiItem {
  assetId: string;
  assetCode: string;
  assetName: string;
  totalFailures: number;
  totalRepairTimeHours: number;
  totalDowntimeHours: number;
  operatingHours: number | null;
  mttrHours?: number | null;
  mtbfHours?: number | null;
}

interface KpiResponse {
  summary: {
    totalFailures: number;
    totalRepairTimeHours: number;
    totalDowntimeHours: number;
    operatingHours: number | null;
    mttrHours?: number | null;
    mtbfHours?: number | null;
    missingMeterAssets: number;
  };
  items: AssetKpiItem[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function Reports() {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [page, setPage] = useState(1);
  const limit = 20;

  const [dashboardData, setDashboardData] = useState<DashboardReport | null>(
    null,
  );
  const [kpiData, setKpiData] = useState<KpiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [exportingCsv, setExportingCsv] = useState(false);

  const fetchReports = useCallback(async () => {
    if ((fromDate && !toDate) || (!fromDate && toDate)) {
      setErrorMsg(
        "Vui lòng chọn đầy đủ cả Từ ngày và Đến ngày (hoặc xóa trống cả hai).",
      );
      return;
    }

    if (fromDate && toDate && toDate <= fromDate) {
      setErrorMsg(
        "Đến ngày phải lớn hơn Từ ngày (không được trùng hoặc nhỏ hơn).",
      );
      return;
    }

    setLoading(true);
    setErrorMsg("");
    try {
      const baseParams: Record<string, string | number> = {};
      if (fromDate && toDate) {
        baseParams.from = fromDate;
        baseParams.to = toDate;
      }

      const [dashRes, kpiRes] = await Promise.all([
        apiClient.get("/reports/dashboard", { params: baseParams }),
        apiClient.get("/reports/kpi/mttr-mtbf", {
          params: { ...baseParams, page, limit },
        }),
      ]);

      const dashPayload: any = dashRes;
      const kpiPayload: any = kpiRes;

      setDashboardData(
        dashPayload?.topFailureAssets
          ? dashPayload
          : (dashPayload?.data ?? null),
      );
      setKpiData(kpiPayload?.items ? kpiPayload : (kpiPayload?.data ?? null));
    } catch (err: unknown) {
      const e = err as {
        response?: { data?: { message?: string } };
        message?: string;
      };
      setErrorMsg(
        e?.response?.data?.message ||
          e?.message ||
          "Không thể tải dữ liệu báo cáo.",
      );
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, page]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const handleExportCsv = async () => {
    if ((fromDate && !toDate) || (!fromDate && toDate)) {
      setErrorMsg(
        "Vui lòng chọn đầy đủ cả Từ ngày và Đến ngày (hoặc xóa trống cả hai).",
      );
      return;
    }

    if (fromDate && toDate && toDate <= fromDate) {
      setErrorMsg(
        "Đến ngày phải lớn hơn Từ ngày (không được trùng hoặc nhỏ hơn).",
      );
      return;
    }

    setExportingCsv(true);
    setErrorMsg("");
    try {
      // Lấy tối đa 100 bản ghi KPI cho file xuất CSV
      const baseParams: Record<string, string | number> = {
        page: 1,
        limit: 100,
      };
      if (fromDate && toDate) {
        baseParams.from = fromDate;
        baseParams.to = toDate;
      }

      const kpiFullRes: any = await apiClient.get("/reports/kpi/mttr-mtbf", {
        params: baseParams,
      });
      const fullKpi: KpiResponse = kpiFullRes?.items
        ? kpiFullRes
        : (kpiFullRes?.data ?? { items: [], summary: {} });

      const lines: string[] = [];

      // Phần 1: Tổng quan KPI
      lines.push("BAO CAO TONG HOP KPI VAN HANH & BAO TRI (SMART CMMS)");
      lines.push(
        `Ky bao cao,${fromDate || "Toan thoi gian"},${toDate || "Hien tai"}`,
      );
      lines.push("");
      lines.push(
        "Ma thiet bi,Ten thiet bi,So lan su co,Tong gio sua (h),Tong Downtime (h),Gio van hanh (h),MTTR (h),MTBF (h)",
      );

      for (const item of fullKpi.items || []) {
        lines.push(
          [
            item.assetCode,
            item.assetName,
            item.totalFailures,
            item.totalRepairTimeHours,
            item.totalDowntimeHours,
            item.operatingHours ?? "N/A",
            item.mttrHours != null ? Number(item.mttrHours).toFixed(2) : "N/A",
            item.mtbfHours != null ? Number(item.mtbfHours).toFixed(2) : "N/A",
          ]
            .map(escapeCsvCell)
            .join(","),
        );
      }

      // Phần 2: Top phụ tùng tiêu hao
      if (dashboardData?.topConsumedParts?.length) {
        lines.push("");
        lines.push("TOP PHU TUNG TIEU HAO");
        lines.push(
          "Ma phu tung,Ten phu tung,Don vi,So luong xuat,Tong chi phi (VND)",
        );
        for (const p of dashboardData.topConsumedParts) {
          lines.push(
            [p.part_code, p.name, p.unit, p.quantity, p.cost]
              .map(escapeCsvCell)
              .join(","),
          );
        }
      }

      // Thêm UTF-8 BOM (\uFEFF) để Excel hiển thị đúng tiếng Việt
      const csvContent = "\uFEFF" + lines.join("\n");
      const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;",
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      const suffix = fromDate && toDate ? `${fromDate}_${toDate}` : "all";
      link.href = url;
      link.download = `smart-cmms-report-${suffix}.csv`;
      link.click();
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const e = err as {
        response?: { data?: { message?: string } };
        message?: string;
      };
      setErrorMsg(e?.response?.data?.message || "Xuất file CSV thất bại.");
    } finally {
      setExportingCsv(false);
    }
  };

  const totalItems = kpiData?.meta?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  const totalPartsCost = (dashboardData?.topConsumedParts ?? []).reduce(
    (sum, p) => sum + (Number(p.cost) || 0),
    0,
  );

  return (
    <div>
      {/* Header + Nút Xuất CSV */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          marginBottom: "20px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, color: "#0f172a" }}>
            Báo cáo & Thống kê KPI Bảo trì
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            Phân tích MTTR, MTBF, tần suất sự cố và chi phí tiêu hao phụ tùng
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          disabled={exportingCsv || loading}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 16px",
            background: "#16a34a",
            color: "#fff",
            border: "none",
            borderRadius: "6px",
            cursor: "pointer",
            fontWeight: "bold",
            fontSize: "13px",
          }}
        >
          <Download size={16} />
          {exportingCsv ? "Đang xuất CSV..." : "Xuất file CSV báo cáo"}
        </button>
      </div>

      {/* Bộ lọc khoảng thời gian */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "12px",
          alignItems: "center",
          background: "#fff",
          padding: "14px 16px",
          borderRadius: "8px",
          border: "1px solid #e2e8f0",
          marginBottom: "20px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "13px",
            fontWeight: 600,
            color: "#334155",
          }}
        >
          <Filter size={15} /> Kỳ báo cáo:
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <label
            htmlFor="fromDate"
            style={{ fontSize: "13px", color: "#64748b" }}
          >
            Từ ngày:
          </label>
          <input
            id="fromDate"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            style={{
              padding: "6px 10px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
            }}
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <label
            htmlFor="toDate"
            style={{ fontSize: "13px", color: "#64748b" }}
          >
            Đến ngày:
          </label>
          <input
            id="toDate"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            style={{
              padding: "6px 10px",
              borderRadius: "6px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
            }}
          />
        </div>
        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={() => {
              setFromDate("");
              setToDate("");
              setPage(1);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "6px 10px",
              background: "#f1f5f9",
              border: "1px solid #cbd5e1",
              borderRadius: "6px",
              cursor: "pointer",
              fontSize: "12px",
            }}
          >
            <RotateCcw size={13} /> Toàn thời gian
          </button>
        )}
      </div>

      {errorMsg && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            padding: "10px 14px",
            borderRadius: "6px",
            marginBottom: "16px",
            fontSize: "13px",
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* 3 Card Tổng hợp */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: "20px",
          marginBottom: "24px",
        }}
      >
        <div
          style={{
            background: "#fff",
            padding: "20px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "10px",
            }}
          >
            <BarChart3 color="#0284c7" />
            <h3 style={{ margin: 0, fontSize: "16px" }}>Tần suất sự cố</h3>
          </div>
          <div
            style={{ fontSize: "24px", fontWeight: "bold", color: "#0f172a" }}
          >
            {kpiData?.summary?.totalFailures ?? 0} sự cố
          </div>
          <p
            style={{ color: "#64748b", fontSize: "13px", margin: "6px 0 0 0" }}
          >
            Tổng thời gian dừng máy: {kpiData?.summary?.totalDowntimeHours ?? 0}{" "}
            giờ
          </p>
        </div>

        <div
          style={{
            background: "#fff",
            padding: "20px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "10px",
            }}
          >
            <TrendingUp color="#16a34a" />
            <h3 style={{ margin: 0, fontSize: "16px" }}>
              Chi phí Top phụ tùng
            </h3>
          </div>
          <div
            style={{ fontSize: "24px", fontWeight: "bold", color: "#0f172a" }}
          >
            {totalPartsCost.toLocaleString("vi-VN")} ₫
          </div>
          <p
            style={{ color: "#64748b", fontSize: "13px", margin: "6px 0 0 0" }}
          >
            Tính trên Top {dashboardData?.topConsumedParts?.length ?? 0} vật tư
            xuất kho nhiều nhất
          </p>
        </div>

        <div
          style={{
            background: "#fff",
            padding: "20px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              marginBottom: "10px",
            }}
          >
            <ShieldAlert color="#d97706" />
            <h3 style={{ margin: 0, fontSize: "16px" }}>Chỉ số MTTR / MTBF</h3>
          </div>
          <div
            style={{ fontSize: "20px", fontWeight: "bold", color: "#0f172a" }}
          >
            MTTR:{" "}
            {kpiData?.summary?.mttrHours != null
              ? `${Number(kpiData.summary.mttrHours).toFixed(2)}h`
              : "N/A"}{" "}
            • MTBF:{" "}
            {kpiData?.summary?.mtbfHours != null
              ? `${Number(kpiData.summary.mtbfHours).toFixed(2)}h`
              : "N/A"}
          </div>
          <p
            style={{ color: "#64748b", fontSize: "13px", margin: "6px 0 0 0" }}
          >
            Tổng giờ sửa chữa: {kpiData?.summary?.totalRepairTimeHours ?? 0} giờ
          </p>
        </div>
      </div>

      {/* 2 Bảng Top Sự cố & Top Phụ tùng từ /reports/dashboard */}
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
            padding: "18px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3 style={{ margin: "0 0 12px 0", fontSize: "15px" }}>
            Top 5 Thiết bị gặp sự cố nhiều nhất
          </h3>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "13px",
              textAlign: "left",
            }}
          >
            <thead>
              <tr
                style={{
                  background: "#f8fafc",
                  borderBottom: "1px solid #e2e8f0",
                  color: "#475569",
                }}
              >
                <th style={{ padding: "8px" }}>Mã TB</th>
                <th style={{ padding: "8px" }}>Tên thiết bị</th>
                <th style={{ padding: "8px", textAlign: "right" }}>Số sự cố</th>
              </tr>
            </thead>
            <tbody>
              {(dashboardData?.topFailureAssets ?? []).length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    style={{
                      padding: "14px",
                      color: "#94a3b8",
                      textAlign: "center",
                    }}
                  >
                    Chưa ghi nhận sự cố trong kỳ
                  </td>
                </tr>
              ) : (
                dashboardData?.topFailureAssets.map((item) => (
                  <tr
                    key={item.asset_id}
                    style={{ borderBottom: "1px solid #f1f5f9" }}
                  >
                    <td
                      style={{
                        padding: "8px",
                        fontWeight: "bold",
                        color: "#0284c7",
                      }}
                    >
                      {item.asset_code}
                    </td>
                    <td style={{ padding: "8px" }}>{item.name}</td>
                    <td
                      style={{
                        padding: "8px",
                        textAlign: "right",
                        fontWeight: "bold",
                        color: "#dc2626",
                      }}
                    >
                      {item.failures}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div
          style={{
            background: "#fff",
            padding: "18px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
          }}
        >
          <h3 style={{ margin: "0 0 12px 0", fontSize: "15px" }}>
            Top 5 Phụ tùng tiêu hao nhiều nhất
          </h3>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "13px",
              textAlign: "left",
            }}
          >
            <thead>
              <tr
                style={{
                  background: "#f8fafc",
                  borderBottom: "1px solid #e2e8f0",
                  color: "#475569",
                }}
              >
                <th style={{ padding: "8px" }}>Mã PT</th>
                <th style={{ padding: "8px" }}>Tên phụ tùng</th>
                <th style={{ padding: "8px", textAlign: "right" }}>SL</th>
                <th style={{ padding: "8px", textAlign: "right" }}>Chi phí</th>
              </tr>
            </thead>
            <tbody>
              {(dashboardData?.topConsumedParts ?? []).length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    style={{
                      padding: "14px",
                      color: "#94a3b8",
                      textAlign: "center",
                    }}
                  >
                    Chưa có phiếu xuất vật tư trong kỳ
                  </td>
                </tr>
              ) : (
                dashboardData?.topConsumedParts.map((part) => (
                  <tr
                    key={part.id}
                    style={{ borderBottom: "1px solid #f1f5f9" }}
                  >
                    <td style={{ padding: "8px", fontWeight: "bold" }}>
                      {part.part_code}
                    </td>
                    <td style={{ padding: "8px" }}>{part.name}</td>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      {part.quantity} {part.unit}
                    </td>
                    <td
                      style={{
                        padding: "8px",
                        textAlign: "right",
                        fontWeight: 600,
                      }}
                    >
                      {Number(part.cost || 0).toLocaleString("vi-VN")} ₫
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bảng chi tiết KPI MTTR / MTBF từng thiết bị */}
      <div
        style={{
          background: "#fff",
          borderRadius: "8px",
          border: "1px solid #e2e8f0",
          overflowX: "auto",
        }}
      >
        <div
          style={{ padding: "16px 18px", borderBottom: "1px solid #e2e8f0" }}
        >
          <h3 style={{ margin: 0, fontSize: "16px" }}>
            Bảng chi tiết chỉ số độ tin cậy thiết bị (MTTR & MTBF)
          </h3>
        </div>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "13px",
            textAlign: "left",
          }}
        >
          <thead>
            <tr
              style={{
                background: "#f8fafc",
                borderBottom: "1px solid #e2e8f0",
                color: "#475569",
              }}
            >
              <th style={{ padding: "12px" }}>Mã TB</th>
              <th style={{ padding: "12px" }}>Tên thiết bị</th>
              <th style={{ padding: "12px", textAlign: "right" }}>Số sự cố</th>
              <th style={{ padding: "12px", textAlign: "right" }}>
                Tổng giờ sửa
              </th>
              <th style={{ padding: "12px", textAlign: "right" }}>Downtime</th>
              <th style={{ padding: "12px", textAlign: "right" }}>
                Giờ vận hành
              </th>
              <th style={{ padding: "12px", textAlign: "right" }}>MTTR (h)</th>
              <th style={{ padding: "12px", textAlign: "right" }}>MTBF (h)</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={8}
                  style={{
                    padding: "24px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  Đang tải bảng KPI...
                </td>
              </tr>
            ) : (kpiData?.items ?? []).length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  style={{
                    padding: "24px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  Không có dữ liệu thiết bị.
                </td>
              </tr>
            ) : (
              kpiData?.items.map((row) => (
                <tr
                  key={row.assetId}
                  style={{ borderBottom: "1px solid #f1f5f9" }}
                >
                  <td
                    style={{
                      padding: "12px",
                      fontWeight: "bold",
                      color: "#0284c7",
                    }}
                  >
                    {row.assetCode}
                  </td>
                  <td style={{ padding: "12px", fontWeight: 500 }}>
                    {row.assetName}
                  </td>
                  <td style={{ padding: "12px", textAlign: "right" }}>
                    {row.totalFailures}
                  </td>
                  <td style={{ padding: "12px", textAlign: "right" }}>
                    {row.totalRepairTimeHours}h
                  </td>
                  <td style={{ padding: "12px", textAlign: "right" }}>
                    {row.totalDowntimeHours}h
                  </td>
                  <td style={{ padding: "12px", textAlign: "right" }}>
                    {row.operatingHours !== null
                      ? `${row.operatingHours}h`
                      : "—"}
                  </td>
                  <td
                    style={{
                      padding: "12px",
                      textAlign: "right",
                      fontWeight: "bold",
                    }}
                  >
                    {row.mttrHours != null
                      ? Number(row.mttrHours).toFixed(2)
                      : "N/A"}
                  </td>
                  <td
                    style={{
                      padding: "12px",
                      textAlign: "right",
                      fontWeight: "bold",
                      color: "#16a34a",
                    }}
                  >
                    {row.mtbfHours != null
                      ? Number(row.mtbfHours).toFixed(2)
                      : "N/A"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 16px",
            borderTop: "1px solid #e2e8f0",
          }}
        >
          <span style={{ fontSize: "13px", color: "#64748b" }}>
            Trang {page} / {totalPages} (Tổng {totalItems} thiết bị)
          </span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              style={{ padding: "6px 12px" }}
            >
              Trước
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              style={{ padding: "6px 12px" }}
            >
              Sau
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
