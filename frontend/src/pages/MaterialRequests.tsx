import { useEffect, useState, FormEvent } from "react";
import {
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  PackageCheck,
  X,
  AlertCircle,
} from "lucide-react";
import apiClient from "../services/api-client";

interface MaterialRequestPartLine {
  id?: string;
  partId?: string;
  quantity: number;
  part?: {
    id: string;
    partCode: string;
    name: string;
    unit?: string;
    currentStock?: number;
  };
}

interface MaterialRequestItem {
  id: string;
  requestCode?: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | string;
  quantity?: number;
  requestedQuantity?: number;
  notes?: string;
  reason?: string;
  resolutionReason?: string | null;
  rejectionReason?: string;
  createdAt?: string;
  updatedAt?: string;
  items?: MaterialRequestPartLine[];
  part?: {
    id: string;
    partCode: string;
    name: string;
    unit?: string;
    currentStock?: number;
  };
  workOrder?: {
    id: string;
    workOrderCode?: string;
    title?: string;
  };
  requestedBy?: {
    id: string;
    fullName?: string;
    username?: string;
  };
  approvedBy?: {
    id: string;
    fullName?: string;
    username?: string;
  };
}

function getRequestLines(item: MaterialRequestItem): MaterialRequestPartLine[] {
  if (Array.isArray(item.items) && item.items.length > 0) {
    return item.items;
  }
  if (item.part) {
    return [
      {
        partId: item.part.id,
        quantity: item.requestedQuantity ?? item.quantity ?? 0,
        part: item.part,
      },
    ];
  }
  return [];
}

function getCurrentUserRole(): string {
  try {
    const raw =
      localStorage.getItem("user_info") || localStorage.getItem("user");
    if (!raw) return "";
    const parsed = JSON.parse(raw);
    const roleName =
      typeof parsed.role === "string" ? parsed.role : parsed.role?.name;
    return (roleName || "").toUpperCase();
  } catch {
    return "";
  }
}

export default function MaterialRequests() {
  const [requests, setRequests] = useState<MaterialRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // Modal Từ chối yêu cầu
  const [rejectTarget, setRejectTarget] = useState<MaterialRequestItem | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState("");

  const roleName = getCurrentUserRole();
  const canApprove = roleName === "ADMIN" || roleName === "WAREHOUSE_KEEPER";

  const fetchRequests = async () => {
    try {
      setLoading(true);
      setError("");
      const params: Record<string, any> = {};
      if (statusFilter !== "ALL") params.status = statusFilter;

      const res: any = await apiClient.get("/material-requests", { params });
      const items = Array.isArray(res)
        ? res
        : Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res?.items)
            ? res.items
            : [];
      setRequests(items);
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        "Không thể tải danh sách yêu cầu vật tư.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, [statusFilter]);

  const handleApprove = async (item: MaterialRequestItem) => {
    const firstPartCode = getRequestLines(item)[0]?.part?.partCode;
    const label = item.requestCode || firstPartCode || item.id;
    if (
      !window.confirm(`Xác nhận duyệt và xuất kho cho yêu cầu vật tư ${label}?`)
    ) {
      return;
    }

    try {
      setSubmittingId(item.id);
      setError("");
      setSuccessMsg("");
      await apiClient.patch(`/material-requests/${item.id}/approve`);
      setSuccessMsg(`Đã duyệt yêu cầu vật tư ${label} thành công.`);
      await fetchRequests();
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Duyệt yêu cầu vật tư thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSubmittingId(null);
    }
  };

  const handleConfirmReject = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;

    try {
      setSubmittingId(rejectTarget.id);
      setError("");
      setSuccessMsg("");
      await apiClient.patch(`/material-requests/${rejectTarget.id}/reject`, {
        reason: rejectReason.trim() || "Từ chối xuất kho",
      });
      setSuccessMsg(
        `Đã từ chối yêu cầu ${rejectTarget.requestCode || rejectTarget.id}.`,
      );
      setRejectTarget(null);
      setRejectReason("");
      await fetchRequests();
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Từ chối yêu cầu vật tư thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSubmittingId(null);
    }
  };

  const filteredRequests = requests.filter((item) => {
    const keyword = searchTerm.trim().toLowerCase();
    if (!keyword) return true;
    const partTexts = getRequestLines(item).flatMap((line) => [
      line.part?.partCode,
      line.part?.name,
    ]);
    const text = [
      item.requestCode,
      ...partTexts,
      item.workOrder?.workOrderCode,
      item.workOrder?.title,
      item.requestedBy?.fullName,
      item.requestedBy?.username,
      item.notes,
      item.reason,
      item.resolutionReason,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return text.includes(keyword);
  });

  const renderStatusBadge = (status: string) => {
    const s = (status || "").toUpperCase();
    if (s === "APPROVED") {
      return (
        <span
          style={{
            background: "#dcfce7",
            color: "#15803d",
            padding: "4px 8px",
            borderRadius: "4px",
            fontSize: "12px",
            fontWeight: 700,
          }}
        >
          Đã duyệt
        </span>
      );
    }
    if (s === "REJECTED") {
      return (
        <span
          style={{
            background: "#fee2e2",
            color: "#b91c1c",
            padding: "4px 8px",
            borderRadius: "4px",
            fontSize: "12px",
            fontWeight: 700,
          }}
        >
          Đã từ chối
        </span>
      );
    }
    if (s === "CANCELLED") {
      return (
        <span
          style={{
            background: "#e2e8f0",
            color: "#475569",
            padding: "4px 8px",
            borderRadius: "4px",
            fontSize: "12px",
            fontWeight: 700,
          }}
        >
          Đã hủy
        </span>
      );
    }
    return (
      <span
        style={{
          background: "#fef3c7",
          color: "#b45309",
          padding: "4px 8px",
          borderRadius: "4px",
          fontSize: "12px",
          fontWeight: 700,
        }}
      >
        Chờ duyệt
      </span>
    );
  };

  return (
    <div>
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "16px",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              color: "#0f172a",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <PackageCheck size={24} color="#0284c7" />
            Yêu cầu Xuất Vật tư ({filteredRequests.length})
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            {canApprove
              ? "Thủ kho / Admin duyệt hoặc từ chối các phiếu yêu cầu vật tư từ lệnh bảo trì"
              : "Theo dõi trạng thái các phiếu yêu cầu xuất vật tư"}
          </p>
        </div>

        <button
          type="button"
          onClick={fetchRequests}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "9px 14px",
            background: "#fff",
            color: "#334155",
            border: "1px solid #cbd5e1",
            borderRadius: "6px",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          <RefreshCw size={16} /> Làm mới
        </button>
      </div>

      {error && (
        <div
          style={{
            background: "#fef2f2",
            color: "#dc2626",
            border: "1px solid #fecaca",
            padding: "12px 16px",
            borderRadius: "8px",
            marginBottom: "16px",
            fontSize: "14px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      {successMsg && (
        <div
          style={{
            background: "#f0fdf4",
            color: "#15803d",
            border: "1px solid #bbf7d0",
            padding: "12px 16px",
            borderRadius: "8px",
            marginBottom: "16px",
            fontSize: "14px",
          }}
        >
          {successMsg}
        </div>
      )}

      {/* Thanh tìm kiếm & lọc trạng thái */}
      <div
        style={{
          display: "flex",
          gap: "12px",
          marginBottom: "16px",
          background: "#fff",
          padding: "14px",
          borderRadius: "8px",
          border: "1px solid #e2e8f0",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            background: "#f8fafc",
            padding: "8px 12px",
            borderRadius: "6px",
            flex: 1,
            minWidth: "240px",
            border: "1px solid #cbd5e1",
          }}
        >
          <Search size={18} color="#64748b" />
          <input
            type="text"
            placeholder="Tìm theo mã phiếu, mã phụ tùng, tên vật tư, Work Order..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              border: "none",
              outline: "none",
              background: "transparent",
              width: "100%",
            }}
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: "8px 12px",
            borderRadius: "6px",
            border: "1px solid #cbd5e1",
            background: "#fff",
            fontWeight: 500,
          }}
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="PENDING">Chờ duyệt</option>
          <option value="APPROVED">Đã duyệt</option>
          <option value="REJECTED">Đã từ chối</option>
          <option value="CANCELLED">Đã hủy</option>
        </select>
      </div>

      {/* Bảng danh sách */}
      <div
        style={{
          background: "#fff",
          borderRadius: "8px",
          border: "1px solid #e2e8f0",
          overflowX: "auto",
        }}
      >
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            textAlign: "left",
          }}
        >
          <thead>
            <tr
              style={{
                background: "#f8fafc",
                borderBottom: "1px solid #e2e8f0",
                color: "#475569",
                fontSize: "13px",
              }}
            >
              <th style={{ padding: "12px 16px" }}>Mã yêu cầu</th>
              <th style={{ padding: "12px 16px" }}>Phụ tùng</th>
              <th style={{ padding: "12px 16px" }}>Số lượng / Tồn kho</th>
              <th style={{ padding: "12px 16px" }}>Lệnh bảo trì (WO)</th>
              <th style={{ padding: "12px 16px" }}>Người yêu cầu</th>
              <th style={{ padding: "12px 16px" }}>Trạng thái</th>
              <th style={{ padding: "12px 16px" }}>Ghi chú / Lý do</th>
              {canApprove && <th style={{ padding: "12px 16px" }}>Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td
                  colSpan={canApprove ? 8 : 7}
                  style={{
                    padding: "24px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  Đang tải danh sách yêu cầu vật tư...
                </td>
              </tr>
            ) : filteredRequests.length === 0 ? (
              <tr>
                <td
                  colSpan={canApprove ? 8 : 7}
                  style={{
                    padding: "24px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  Chưa có yêu cầu xuất vật tư nào.
                </td>
              </tr>
            ) : (
              filteredRequests.map((item) => {
                const lines = getRequestLines(item);
                const resolvedReason =
                  item.resolutionReason || item.rejectionReason;
                const isPending =
                  (item.status || "").toUpperCase() === "PENDING";
                const isBusy = submittingId === item.id;

                return (
                  <tr
                    key={item.id}
                    style={{
                      borderBottom: "1px solid #f1f5f9",
                      fontSize: "14px",
                    }}
                  >
                    <td style={{ padding: "12px 16px", fontWeight: 700 }}>
                      <div>{item.requestCode || item.id.slice(0, 8)}</div>
                      {item.createdAt && (
                        <div
                          style={{
                            fontSize: "11px",
                            color: "#94a3b8",
                            fontWeight: 400,
                          }}
                        >
                          {new Date(item.createdAt).toLocaleString("vi-VN")}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {lines.length === 0 ? (
                        <span style={{ color: "#94a3b8" }}>-</span>
                      ) : (
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "6px",
                          }}
                        >
                          {lines.map((line, idx) => (
                            <div key={line.id || line.partId || idx}>
                              <div style={{ fontWeight: 600 }}>
                                {line.part?.partCode || "-"}
                              </div>
                              <div
                                style={{ fontSize: "13px", color: "#475569" }}
                              >
                                {line.part?.name || "-"}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {lines.length === 0 ? (
                        <span style={{ color: "#94a3b8" }}>-</span>
                      ) : (
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "6px",
                          }}
                        >
                          {lines.map((line, idx) => {
                            const qty = line.quantity ?? 0;
                            const stock = line.part?.currentStock ?? null;
                            const unit = line.part?.unit || "";
                            return (
                              <div key={line.id || line.partId || idx}>
                                <div
                                  style={{ fontWeight: 700, color: "#0f172a" }}
                                >
                                  {qty} {unit}
                                </div>
                                {stock !== null && (
                                  <div
                                    style={{
                                      fontSize: "12px",
                                      color: stock < qty ? "#dc2626" : "#64748b",
                                    }}
                                  >
                                    Tồn: {stock} {unit}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {item.workOrder ? (
                        <>
                          <div style={{ fontWeight: 600, color: "#0284c7" }}>
                            {item.workOrder.workOrderCode ||
                              item.workOrder.id.slice(0, 8)}
                          </div>
                          {item.workOrder.title && (
                            <div style={{ fontSize: "12px", color: "#64748b" }}>
                              {item.workOrder.title}
                            </div>
                          )}
                        </>
                      ) : (
                        <span style={{ color: "#94a3b8" }}>-</span>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px", color: "#334155" }}>
                      {item.requestedBy?.fullName ||
                        item.requestedBy?.username ||
                        "-"}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {renderStatusBadge(item.status)}
                    </td>
                    <td
                      style={{
                        padding: "12px 16px",
                        color: "#475569",
                        fontSize: "13px",
                      }}
                    >
                      {resolvedReason ? (
                        <span
                          style={{
                            color:
                              (item.status || "").toUpperCase() === "REJECTED"
                                ? "#b91c1c"
                                : "#475569",
                          }}
                        >
                          {(item.status || "").toUpperCase() === "REJECTED"
                            ? `Lý do từ chối: ${resolvedReason}`
                            : resolvedReason}
                        </span>
                      ) : (
                        item.notes || item.reason || "-"
                      )}
                    </td>
                    {canApprove && (
                      <td style={{ padding: "12px 16px" }}>
                        {isPending ? (
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApprove(item)}
                              style={{
                                padding: "6px 10px",
                                background: "#16a34a",
                                color: "#fff",
                                border: "none",
                                borderRadius: "4px",
                                cursor: isBusy ? "not-allowed" : "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "12px",
                                fontWeight: 600,
                              }}
                            >
                              <CheckCircle2 size={14} /> Duyệt
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectTarget(item);
                                setRejectReason("");
                              }}
                              style={{
                                padding: "6px 10px",
                                background: "#dc2626",
                                color: "#fff",
                                border: "none",
                                borderRadius: "4px",
                                cursor: isBusy ? "not-allowed" : "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "12px",
                                fontWeight: 600,
                              }}
                            >
                              <XCircle size={14} /> Từ chối
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                            Đã xử lý
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal Từ Chối */}
      {rejectTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
          }}
        >
          <form
            onSubmit={handleConfirmReject}
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "10px",
              width: "420px",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              style={{
                position: "absolute",
                top: "14px",
                right: "14px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>

            <h3 style={{ marginTop: 0, marginBottom: "8px", color: "#0f172a" }}>
              Từ chối yêu cầu vật tư
            </h3>
            <p
              style={{
                marginTop: 0,
                marginBottom: "14px",
                fontSize: "13px",
                color: "#64748b",
              }}
            >
              Phiếu:{" "}
              <strong>
                {rejectTarget.requestCode || rejectTarget.id.slice(0, 8)}
              </strong>{" "}
              —{" "}
              {getRequestLines(rejectTarget)
                .map((line) => line.part?.name || line.part?.partCode)
                .filter(Boolean)
                .join(", ") || "-"}
            </p>

            <div style={{ marginBottom: "16px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  fontWeight: 600,
                  marginBottom: "6px",
                }}
              >
                Lý do từ chối *
              </label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ví dụ: Không đủ tồn kho, vui lòng chờ nhập bổ sung..."
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  boxSizing: "border-box",
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="submit"
                disabled={submittingId === rejectTarget.id}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#dc2626",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                {submittingId === rejectTarget.id
                  ? "Đang xử lý..."
                  : "Xác nhận từ chối"}
              </button>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#e2e8f0",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Hủy
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
