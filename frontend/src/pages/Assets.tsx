import { useEffect, useState, FormEvent } from "react";
import {
  Search,
  Filter,
  QrCode,
  Eye,
  Printer,
  X,
  Plus,
  FolderTree,
  History,
  Wrench,
} from "lucide-react";
import apiClient from "../services/api-client";

interface LocationInfo {
  id: string;
  code: string;
  name: string;
  parent?: {
    id: string;
    name: string;
  } | null;
}

interface LocationTreeNode {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  assetCount: number;
  children: LocationTreeNode[];
}

interface BomPartItem {
  id: string;
  standardQuantity?: number;
  installationPosition?: string;
  isCritical?: boolean;
  part?: {
    id: string;
    partCode: string;
    name: string;
    unit?: string;
    currentStock?: number;
  };
}

interface AssetItem {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  status: "OPERATIONAL" | "MAINTENANCE" | "DOWN" | "DECOMMISSIONED";
  criticality?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  installDate?: string;
  operatingHours?: number;
  qrCodeUrl?: string;
  locationId?: string;
  location?: LocationInfo | null;
  bomParts?: BomPartItem[];
}

interface HistoryLogItem {
  id: string;
  eventType?: string;
  description?: string;
  downtimeHours?: number;
  actualRepairTimeHours?: number;
  createdAt: string;
  performedBy?: {
    fullName?: string;
    username?: string;
  } | null;
  workOrder?: {
    code?: string;
    title?: string;
  } | null;
}

interface AssetHistoryResponse {
  totalEvents: number;
  metricsSummary: {
    totalFailures: number;
    totalDowntimeHours: number;
    totalRepairHours: number;
    mttrHours: number | null;
  };
  historyTimeline: HistoryLogItem[];
}

interface QrCodeResponse {
  assetId: string;
  assetCode: string;
  name: string;
  model: string;
  serialNumber: string;
  category: string;
  locationName: string;
  qrDataUrl: string;
  printLabel?: {
    company?: string;
    title?: string;
    assetCode?: string;
    name?: string;
    model?: string;
    serialNumber?: string;
    location?: string;
    installDate?: string;
    operatingHours?: string;
    status?: string;
  };
}

const ASSET_STATUS_OPTIONS: Array<{
  value: AssetItem["status"];
  label: string;
}> = [
  { value: "OPERATIONAL", label: "Hoạt động" },
  { value: "MAINTENANCE", label: "Bảo trì" },
  { value: "DOWN", label: "Hỏng / Dừng máy" },
  { value: "DECOMMISSIONED", label: "Ngừng sử dụng" },
];

function canManageAsset(): boolean {
  try {
    const raw = localStorage.getItem("user_info");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const roleName =
      typeof parsed.role === "string" ? parsed.role : parsed.role?.name;
    const upper = roleName?.toUpperCase();
    return upper === "ADMIN" || upper === "MAINTENANCE_MANAGER";
  } catch {
    return false;
  }
}

function formatStatusLabel(status: AssetItem["status"]) {
  switch (status) {
    case "OPERATIONAL":
      return { label: "Hoạt động", bg: "#dcfce7", color: "#15803d" };
    case "MAINTENANCE":
      return { label: "Bảo trì", bg: "#fef3c7", color: "#b45309" };
    case "DOWN":
      return { label: "Hỏng / Dừng máy", bg: "#fee2e2", color: "#b91c1c" };
    case "DECOMMISSIONED":
      return { label: "Ngừng sử dụng", bg: "#e2e8f0", color: "#475569" };
    default:
      return { label: status, bg: "#f1f5f9", color: "#334155" };
  }
}

function flattenLocationTree(
  nodes: LocationTreeNode[],
  depth = 0,
): Array<{ id: string; label: string }> {
  const result: Array<{ id: string; label: string }> = [];
  for (const node of nodes) {
    const prefix = depth > 0 ? `${"— ".repeat(depth)}` : "";
    result.push({
      id: node.id,
      label: `${prefix}${node.name} (${node.code})`,
    });
    if (node.children && node.children.length > 0) {
      result.push(...flattenLocationTree(node.children, depth + 1));
    }
  }
  return result;
}

export default function Assets() {
  const [assetsList, setAssetsList] = useState<AssetItem[]>([]);
  const [locationTree, setLocationTree] = useState<LocationTreeNode[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalAssets, setTotalAssets] = useState(0);
  const pageSize = 10;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  // Modal Chi tiết & Lịch sử
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedAssetDetail, setSelectedAssetDetail] =
    useState<AssetItem | null>(null);
  const [assetHistory, setAssetHistory] = useState<AssetHistoryResponse | null>(
    null,
  );

  // Modal QR
  const [showQRModal, setShowQRModal] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrData, setQrData] = useState<QrCodeResponse | null>(null);

  // Form tạo tài sản mới
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [assetCode, setAssetCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Cơ khí");
  const [manufacturer, setManufacturer] = useState("");
  const [model, setModel] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [criticality, setCriticality] = useState<
    "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
  >("MEDIUM");
  const [formLocationId, setFormLocationId] = useState("");

  const allowManage = canManageAsset();
  const flatLocations = flattenLocationTree(locationTree);

  const fetchLocations = async () => {
    try {
      const res: any = await apiClient.get("/locations/tree");
      const rawTree = res?.data ?? res;
      const tree = Array.isArray(rawTree) ? rawTree : [];
      setLocationTree(tree);
      if (tree.length > 0 && !formLocationId) {
        setFormLocationId(tree[0].id);
      }
    } catch {
      // Bỏ qua nếu chưa có dữ liệu cây vị trí
    }
  };

  const fetchAssets = async () => {
    try {
      setLoading(true);
      setError("");
      const params: Record<string, any> = {
        page: currentPage,
        limit: pageSize,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (statusFilter !== "ALL") params.status = statusFilter;
      if (selectedLocationId) params.locationId = selectedLocationId;

      const res: any = await apiClient.get("/assets", { params });
      const payload = res?.data ?? res;
      const items = Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload)
          ? payload
          : [];
      const meta = payload?.meta ?? res?.meta;
      setAssetsList(items);
      setTotalAssets(meta?.total ?? items.length);
      setTotalPages(meta?.totalPages ?? 1);
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        "Không thể tải danh sách thiết bị từ máy chủ.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLocations();
  }, []);

  useEffect(() => {
    fetchAssets();
  }, [currentPage, searchTerm, statusFilter, selectedLocationId]);

  const handleUpdateAssetStatus = async (
    asset: AssetItem,
    nextStatus: AssetItem["status"],
  ) => {
    if (nextStatus === asset.status) return;
    try {
      setUpdatingStatusId(asset.id);
      setError("");
      await apiClient.patch(`/assets/${asset.id}/status`, {
        status: nextStatus,
      });
      await Promise.all([fetchAssets(), fetchLocations()]);
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Cập nhật trạng thái thiết bị thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleOpenDetail = async (asset: AssetItem) => {
    setShowDetailModal(true);
    setDetailLoading(true);
    setSelectedAssetDetail(asset);
    setAssetHistory(null);

    try {
      const [detailRes, historyRes] = await Promise.all([
        apiClient.get(`/assets/${asset.id}`),
        apiClient.get(`/assets/${asset.id}/history`),
      ]);
      setSelectedAssetDetail(((detailRes as any)?.data ?? detailRes) as any);
      setAssetHistory(((historyRes as any)?.data ?? historyRes) as any);
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Không tải được chi tiết & lịch sử máy.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleOpenQrModal = async (asset: AssetItem) => {
    setShowQRModal(true);
    setQrLoading(true);
    setQrData(null);

    try {
      const res = await apiClient.get(`/assets/${asset.id}/qr-code`);
      setQrData(((res as any)?.data ?? res) as any);
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Không thể sinh mã QR cho thiết bị này.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setQrLoading(false);
    }
  };

  const handleCreateAsset = async (e: FormEvent) => {
    e.preventDefault();
    if (!assetCode.trim() || !name.trim() || !category.trim()) return;

    try {
      setSubmitting(true);
      setError("");
      await apiClient.post("/assets", {
        assetCode: assetCode.trim().toUpperCase(),
        name: name.trim(),
        category: category.trim(),
        locationId: formLocationId || undefined,
        manufacturer: manufacturer.trim() || undefined,
        model: model.trim() || undefined,
        serialNumber: serialNumber.trim() || undefined,
        criticality,
      });

      setAssetCode("");
      setName("");
      setManufacturer("");
      setModel("");
      setSerialNumber("");
      setShowCreateModal(false);
      setCurrentPage(1);
      await Promise.all([fetchAssets(), fetchLocations()]);
    } catch (err: any) {
      const msg = err.response?.data?.message || "Thêm thiết bị mới thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSubmitting(false);
    }
  };

  const renderLocationNode = (node: LocationTreeNode, depth = 0) => {
    const isSelected = selectedLocationId === node.id;
    return (
      <div key={node.id}>
        <button
          type="button"
          onClick={() => {
            setSelectedLocationId(isSelected ? "" : node.id);
            setCurrentPage(1);
          }}
          style={{
            width: "100%",
            textAlign: "left",
            padding: "8px 10px",
            paddingLeft: `${10 + depth * 14}px`,
            border: "none",
            borderRadius: "6px",
            background: isSelected ? "#e0f2fe" : "transparent",
            color: isSelected ? "#0369a1" : "#334155",
            fontWeight: isSelected ? 600 : 400,
            fontSize: "13px",
            cursor: "pointer",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "2px",
          }}
        >
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {depth > 0 ? "└ " : ""}
            {node.name}
          </span>
          <span
            style={{
              fontSize: "11px",
              background: isSelected ? "#0284c7" : "#f1f5f9",
              color: isSelected ? "#fff" : "#64748b",
              padding: "2px 6px",
              borderRadius: "10px",
              marginLeft: "6px",
              flexShrink: 0,
            }}
          >
            {node.assetCount}
          </span>
        </button>
        {node.children?.map((child) => renderLocationNode(child, depth + 1))}
      </div>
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
          marginBottom: "20px",
        }}
      >
        <div>
          <h2 style={{ margin: 0, color: "#0f172a" }}>
            Quản lý Tài sản ({totalAssets} thiết bị)
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            Tra cứu cây vị trí phân xưởng, lịch sử sửa chữa và in nhãn QR thiết
            bị
          </p>
        </div>

        {allowManage && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            style={{
              background: "#0284c7",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              padding: "10px 16px",
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Plus size={16} /> Thêm thiết bị
          </button>
        )}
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
          }}
        >
          {error}
        </div>
      )}

      {/* Bố cục 2 cột: Cây vị trí bên trái + Bảng thiết bị bên phải */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: locationTree.length > 0 ? "250px 1fr" : "1fr",
          gap: "16px",
          alignItems: "start",
        }}
      >
        {locationTree.length > 0 && (
          <aside
            style={{
              background: "#fff",
              border: "1px solid #e2e8f0",
              borderRadius: "8px",
              padding: "14px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "10px",
                paddingBottom: "8px",
                borderBottom: "1px solid #f1f5f9",
              }}
            >
              <span
                style={{
                  fontWeight: 600,
                  fontSize: "13px",
                  color: "#0f172a",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <FolderTree size={16} color="#0284c7" /> Cây Vị trí Xưởng
              </span>
              {selectedLocationId && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLocationId("");
                    setCurrentPage(1);
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#0284c7",
                    fontSize: "12px",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Tất cả
                </button>
              )}
            </div>
            {locationTree.map((node) => renderLocationNode(node))}
          </aside>
        )}

        <div>
          {/* Thanh tìm kiếm & lọc */}
          <div
            style={{
              display: "flex",
              gap: "12px",
              marginBottom: "16px",
              background: "#fff",
              padding: "14px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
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
                border: "1px solid #cbd5e1",
              }}
            >
              <Search size={18} color="#64748b" />
              <input
                type="text"
                placeholder="Tìm theo mã (AST-001), tên máy, model, hãng SX, seri..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                style={{
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  width: "100%",
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: "#f8fafc",
                padding: "8px 12px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
              }}
            >
              <Filter size={18} color="#64748b" />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                style={{
                  border: "none",
                  outline: "none",
                  background: "transparent",
                }}
              >
                <option value="ALL">Tất cả trạng thái</option>
                {ASSET_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Bảng danh sách thiết bị */}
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
                  <th style={{ padding: "12px" }}>Mã máy</th>
                  <th style={{ padding: "12px" }}>Tên thiết bị</th>
                  <th style={{ padding: "12px" }}>Phân loại</th>
                  <th style={{ padding: "12px" }}>Vị trí lắp đặt</th>
                  <th style={{ padding: "12px" }}>Trạng thái</th>
                  <th style={{ padding: "12px" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={6}
                      style={{
                        padding: "24px",
                        textAlign: "center",
                        color: "#64748b",
                      }}
                    >
                      Đang tải dữ liệu thiết bị...
                    </td>
                  </tr>
                ) : assetsList.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      style={{
                        padding: "24px",
                        textAlign: "center",
                        color: "#64748b",
                      }}
                    >
                      Không tìm thấy thiết bị phù hợp.
                    </td>
                  </tr>
                ) : (
                  assetsList.map((asset) => {
                    const st = formatStatusLabel(asset.status);
                    const isUpdating = updatingStatusId === asset.id;
                    return (
                      <tr
                        key={asset.id}
                        style={{
                          borderBottom: "1px solid #f1f5f9",
                          fontSize: "14px",
                        }}
                      >
                        <td style={{ padding: "12px", fontWeight: "bold" }}>
                          {asset.assetCode}
                        </td>
                        <td style={{ padding: "12px" }}>{asset.name}</td>
                        <td style={{ padding: "12px", color: "#64748b" }}>
                          {asset.category}
                        </td>
                        <td style={{ padding: "12px", color: "#64748b" }}>
                          {asset.location?.name || "Chưa phân xưởng"}
                        </td>
                        <td style={{ padding: "12px" }}>
                          {allowManage ? (
                            <select
                              aria-label={`Trạng thái ${asset.assetCode}`}
                              value={asset.status}
                              disabled={isUpdating}
                              onChange={(e) =>
                                handleUpdateAssetStatus(
                                  asset,
                                  e.target.value as AssetItem["status"],
                                )
                              }
                              style={{
                                padding: "4px 8px",
                                borderRadius: "4px",
                                fontSize: "12px",
                                fontWeight: "bold",
                                background: st.bg,
                                color: st.color,
                                border: `1px solid ${st.color}33`,
                                cursor: isUpdating ? "not-allowed" : "pointer",
                              }}
                            >
                              {ASSET_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              style={{
                                padding: "4px 8px",
                                borderRadius: "4px",
                                fontSize: "12px",
                                fontWeight: "bold",
                                background: st.bg,
                                color: st.color,
                              }}
                            >
                              {st.label}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "12px" }}>
                          <div style={{ display: "flex", gap: "8px" }}>
                            <button
                              type="button"
                              onClick={() => handleOpenDetail(asset)}
                              style={{
                                padding: "6px 10px",
                                background: "#f1f5f9",
                                color: "#334155",
                                border: "1px solid #cbd5e1",
                                borderRadius: "4px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "12px",
                                fontWeight: 500,
                              }}
                            >
                              <Eye size={14} /> Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenQrModal(asset)}
                              style={{
                                padding: "6px 10px",
                                background: "#0284c7",
                                color: "#fff",
                                border: "none",
                                borderRadius: "4px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                gap: "4px",
                                fontSize: "12px",
                              }}
                            >
                              <QrCode size={14} /> Mã QR
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Phân trang */}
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
                Trang {currentPage} / {totalPages || 1} (Tổng {totalAssets}{" "}
                thiết bị)
              </span>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((prev) => prev - 1)}
                  style={{
                    padding: "6px 12px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "4px",
                    background: currentPage <= 1 ? "#f1f5f9" : "#fff",
                    cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                  }}
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages || totalPages === 0}
                  onClick={() => setCurrentPage((prev) => prev + 1)}
                  style={{
                    padding: "6px 12px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "4px",
                    background:
                      currentPage >= totalPages || totalPages === 0
                        ? "#f1f5f9"
                        : "#fff",
                    cursor:
                      currentPage >= totalPages || totalPages === 0
                        ? "not-allowed"
                        : "pointer",
                  }}
                >
                  Sau
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Thêm Thiết Bị Mới */}
      {showCreateModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
          }}
        >
          <form
            onSubmit={handleCreateAsset}
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "12px",
              width: "480px",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>
            <h3 style={{ margin: "0 0 16px 0", color: "#0f172a" }}>
              Thêm Thiết Bị Mới
            </h3>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
                marginBottom: "16px",
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Mã tài sản *
                </label>
                <input
                  type="text"
                  required
                  value={assetCode}
                  onChange={(e) => setAssetCode(e.target.value)}
                  placeholder="AST-301"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Nhóm thiết bị *
                </label>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Máy gia công CNC"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ gridColumn: "span 2" }}>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Tên thiết bị *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Máy phay CNC 5 trục Mazak"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Vị trí lắp đặt
                </label>
                <select
                  value={formLocationId}
                  onChange={(e) => setFormLocationId(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    background: "#fff",
                  }}
                >
                  <option value="">-- Chọn vị trí --</option>
                  {flatLocations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Mức độ quan trọng
                </label>
                <select
                  value={criticality}
                  onChange={(e) => setCriticality(e.target.value as any)}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    background: "#fff",
                  }}
                >
                  <option value="LOW">Thấp (LOW)</option>
                  <option value="MEDIUM">Trung bình (MEDIUM)</option>
                  <option value="HIGH">Cao (HIGH)</option>
                  <option value="CRITICAL">Trọng yếu (CRITICAL)</option>
                </select>
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Hãng sản xuất
                </label>
                <input
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  placeholder="Mitsubishi Electric"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    fontWeight: 600,
                    marginBottom: "4px",
                  }}
                >
                  Model / Số Serial
                </label>
                <input
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="SN-2026-999"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#f1f5f9",
                  color: "#334155",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#16a34a",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: submitting ? "not-allowed" : "pointer",
                  fontWeight: 600,
                }}
              >
                {submitting ? "Đang lưu..." : "Lưu thiết bị"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Xem Chi Tiết Thiết Bị & Lịch Sử Bảo Trì */}
      {showDetailModal && selectedAssetDetail && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "12px",
              width: "620px",
              maxWidth: "100%",
              maxHeight: "88vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setShowDetailModal(false)}
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>
            <h3 style={{ margin: "0 0 4px 0", color: "#0f172a" }}>
              {selectedAssetDetail.name}
            </h3>
            <p
              style={{
                margin: "0 0 16px 0",
                color: "#0284c7",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              Mã quản lý: {selectedAssetDetail.assetCode}
            </p>

            {/* Thông số kỹ thuật */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "12px",
                background: "#f8fafc",
                padding: "16px",
                borderRadius: "8px",
                fontSize: "13px",
                marginBottom: "16px",
              }}
            >
              <div>
                <span style={{ color: "#64748b", display: "block" }}>
                  Phân loại:
                </span>
                <strong>{selectedAssetDetail.category}</strong>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block" }}>
                  Trạng thái:
                </span>
                <strong>
                  {formatStatusLabel(selectedAssetDetail.status).label}
                </strong>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block" }}>
                  Nhà sản xuất:
                </span>
                <strong>{selectedAssetDetail.manufacturer || "N/A"}</strong>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block" }}>
                  Số Serial / Model:
                </span>
                <strong>
                  {selectedAssetDetail.serialNumber ||
                    selectedAssetDetail.model ||
                    "N/A"}
                </strong>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block" }}>
                  Vị trí lắp đặt:
                </span>
                <strong>
                  {selectedAssetDetail.location?.name || "Chưa phân xưởng"}
                </strong>
              </div>
              <div>
                <span style={{ color: "#64748b", display: "block" }}>
                  Giờ vận hành tích lũy:
                </span>
                <strong>
                  {Number(
                    selectedAssetDetail.operatingHours || 0,
                  ).toLocaleString()}{" "}
                  giờ
                </strong>
              </div>
            </div>

            {detailLoading ? (
              <p
                style={{
                  textAlign: "center",
                  color: "#64748b",
                  fontSize: "13px",
                }}
              >
                Đang tải định mức phụ tùng và lịch sử bảo trì...
              </p>
            ) : (
              <>
                {/* Danh sách phụ tùng định mức BOM */}
                {selectedAssetDetail.bomParts &&
                  selectedAssetDetail.bomParts.length > 0 && (
                    <div style={{ marginBottom: "16px" }}>
                      <h4
                        style={{
                          margin: "0 0 8px 0",
                          fontSize: "14px",
                          color: "#0f172a",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <Wrench size={15} color="#0284c7" /> Phụ tùng định mức
                        (BOM)
                      </h4>
                      <div
                        style={{
                          border: "1px solid #e2e8f0",
                          borderRadius: "6px",
                          overflow: "hidden",
                          fontSize: "13px",
                        }}
                      >
                        {selectedAssetDetail.bomParts.map((bom) => (
                          <div
                            key={bom.id}
                            style={{
                              padding: "8px 12px",
                              borderBottom: "1px solid #f1f5f9",
                              display: "flex",
                              justifyContent: "space-between",
                            }}
                          >
                            <span>
                              <strong>{bom.part?.partCode}</strong> -{" "}
                              {bom.part?.name}
                            </span>
                            <span style={{ color: "#64748b" }}>
                              Định mức: {bom.standardQuantity || 1}{" "}
                              {bom.part?.unit || "cái"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Lịch sử bảo trì & Chỉ số MTTR */}
                {assetHistory && (
                  <div style={{ marginBottom: "16px" }}>
                    <h4
                      style={{
                        margin: "0 0 8px 0",
                        fontSize: "14px",
                        color: "#0f172a",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <History size={15} color="#0284c7" /> Lịch sử bảo trì & Độ
                      tin cậy
                    </h4>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: "8px",
                        marginBottom: "10px",
                        fontSize: "12px",
                      }}
                    >
                      <div
                        style={{
                          background: "#fef2f2",
                          padding: "8px 10px",
                          borderRadius: "6px",
                        }}
                      >
                        <span style={{ color: "#64748b", display: "block" }}>
                          Số lần hỏng
                        </span>
                        <strong style={{ color: "#dc2626", fontSize: "14px" }}>
                          {assetHistory.metricsSummary?.totalFailures ?? 0}
                        </strong>
                      </div>
                      <div
                        style={{
                          background: "#fffbeb",
                          padding: "8px 10px",
                          borderRadius: "6px",
                        }}
                      >
                        <span style={{ color: "#64748b", display: "block" }}>
                          Tổng Downtime
                        </span>
                        <strong style={{ color: "#d97706", fontSize: "14px" }}>
                          {assetHistory.metricsSummary?.totalDowntimeHours ?? 0}{" "}
                          h
                        </strong>
                      </div>
                      <div
                        style={{
                          background: "#f0f9ff",
                          padding: "8px 10px",
                          borderRadius: "6px",
                        }}
                      >
                        <span style={{ color: "#64748b", display: "block" }}>
                          MTTR trung bình
                        </span>
                        <strong style={{ color: "#0284c7", fontSize: "14px" }}>
                          {assetHistory.metricsSummary?.mttrHours ?? 0} h
                        </strong>
                      </div>
                    </div>

                    {assetHistory.historyTimeline?.length > 0 ? (
                      <div
                        style={{
                          maxHeight: "160px",
                          overflowY: "auto",
                          border: "1px solid #e2e8f0",
                          borderRadius: "6px",
                          padding: "8px 12px",
                          fontSize: "13px",
                        }}
                      >
                        {assetHistory.historyTimeline.map((log) => (
                          <div
                            key={log.id}
                            style={{
                              padding: "6px 0",
                              borderBottom: "1px solid #f1f5f9",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                fontWeight: 600,
                              }}
                            >
                              <span>
                                {log.eventType || "Bảo trì"}
                                {log.workOrder?.code
                                  ? ` (${log.workOrder.code})`
                                  : ""}
                              </span>
                              <span
                                style={{ color: "#64748b", fontSize: "12px" }}
                              >
                                {new Date(log.createdAt).toLocaleDateString(
                                  "vi-VN",
                                )}
                              </span>
                            </div>
                            {log.description && (
                              <p
                                style={{
                                  margin: "2px 0 0 0",
                                  color: "#475569",
                                  fontSize: "12px",
                                }}
                              >
                                {log.description}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p
                        style={{
                          margin: 0,
                          fontSize: "13px",
                          color: "#64748b",
                        }}
                      >
                        Chưa có bản ghi lịch sử bảo trì nào.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            <button
              type="button"
              onClick={() => setShowDetailModal(false)}
              style={{
                width: "100%",
                padding: "10px",
                background: "#0f172a",
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                fontWeight: "bold",
              }}
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Modal In Mã QR từ Backend API */}
      {showQRModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "12px",
              width: "350px",
              textAlign: "center",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setShowQRModal(false)}
              style={{
                position: "absolute",
                top: "12px",
                right: "12px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
              }}
            >
              <X size={20} />
            </button>
            <h3 style={{ margin: "0 0 12px 0" }}>
              {qrData?.printLabel?.title || "TEM ĐỊNH DANH THIẾT BỊ"}
            </h3>

            {qrLoading ? (
              <p style={{ padding: "32px 0", color: "#64748b" }}>
                Đang sinh mã QR từ hệ thống...
              </p>
            ) : qrData ? (
              <>
                <div
                  style={{
                    background: "#f8fafc",
                    padding: "14px",
                    borderRadius: "8px",
                    border: "1px dashed #94a3b8",
                    display: "inline-block",
                    marginBottom: "12px",
                  }}
                >
                  <img
                    src={qrData.qrDataUrl}
                    alt={`QR ${qrData.assetCode}`}
                    style={{
                      width: "170px",
                      height: "170px",
                      display: "block",
                    }}
                  />
                </div>
                <p style={{ margin: "0 0 4px 0", fontWeight: "bold" }}>
                  {qrData.name}
                </p>
                <p
                  style={{
                    margin: "0 0 4px 0",
                    color: "#0284c7",
                    fontWeight: 600,
                    fontSize: "13px",
                  }}
                >
                  Mã: {qrData.assetCode}
                </p>
                <p
                  style={{
                    margin: "0 0 16px 0",
                    color: "#64748b",
                    fontSize: "12px",
                  }}
                >
                  Vị trí: {qrData.locationName} • Serial: {qrData.serialNumber}
                </p>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{
                    width: "100%",
                    padding: "10px",
                    background: "#16a34a",
                    color: "#fff",
                    border: "none",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontWeight: "bold",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Printer size={16} /> In Nhãn QR
                </button>
              </>
            ) : (
              <p style={{ color: "#dc2626", fontSize: "13px" }}>
                Không có dữ liệu mã QR.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
