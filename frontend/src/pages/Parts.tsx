import { useEffect, useState, FormEvent } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  Search,
  History,
  Cpu,
  X,
  Plus,
} from "lucide-react";
import apiClient from "../services/api-client";

interface PartItem {
  id: string;
  partCode: string;
  name: string;
  category: string;
  unit: string;
  unitPrice: number;
  currentStock: number;
  quantityOnHand?: number;
  minimumStock: number;
  shelfLocation?: string;
  supplierInfo?: string;
  stockStatus?: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
}

interface LowStockAlertItem {
  partId: string;
  partCode: string;
  name: string;
  unit: string;
  currentStock: number;
  minimumStock: number;
  shortageQuantity: number;
  shelfLocation: string;
  severity: "CRITICAL_OUT_OF_STOCK" | "WARNING_LOW_STOCK";
}

interface PartTransactionItem {
  id: string;
  transactionType: "IMPORT" | "EXPORT" | "ADJUSTMENT";
  quantity: number;
  stockBefore: number;
  stockAfter: number;
  unitPrice?: number;
  referenceCode?: string;
  notes?: string;
  createdAt: string;
  performedBy?: {
    id: string;
    username?: string;
    fullName?: string;
  } | null;
}

interface AssetOption {
  id: string;
  assetCode: string;
  name: string;
  category?: string;
}

interface AssetBomItem {
  id: string;
  assetId: string;
  partId: string;
  standardQuantity: number;
  replacementIntervalHours?: number | null;
  replacementIntervalDays?: number | null;
  isCritical?: boolean;
  installationPosition?: string | null;
  notes?: string | null;
  part?: {
    id: string;
    partCode: string;
    name: string;
    unit?: string;
    currentStock?: number;
    minimumStock?: number;
  };
}

function getCurrentUserInfo(): { id?: string; role: string } {
  try {
    const raw = localStorage.getItem("user_info");
    if (!raw) return { role: "" };
    const parsed = JSON.parse(raw);
    const roleName =
      typeof parsed.role === "string" ? parsed.role : parsed.role?.name;
    return {
      id: parsed.id,
      role: (roleName || "").toUpperCase(),
    };
  } catch {
    return { role: "" };
  }
}

export default function Parts() {
  const [partsList, setPartsList] = useState<PartItem[]>([]);
  const [allPartsForSelect, setAllPartsForSelect] = useState<PartItem[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlertItem[]>([]);
  const [alertCount, setAlertCount] = useState(0);

  const [searchTerm, setSearchTerm] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalParts, setTotalParts] = useState(0);
  const pageSize = 10;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Modal Nhập / Xuất kho
  const [activeModal, setActiveModal] = useState<"IN" | "OUT" | null>(null);
  const [selectedPartId, setSelectedPartId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [unitPriceInput, setUnitPriceInput] = useState<string>("");
  const [supplierInput, setSupplierInput] = useState("");
  const [referenceCodeInput, setReferenceCodeInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Modal Lịch sử giao dịch từng phụ tùng
  const [showTxModal, setShowTxModal] = useState(false);
  const [txPart, setTxPart] = useState<PartItem | null>(null);
  const [txList, setTxList] = useState<PartTransactionItem[]>([]);
  const [txLoading, setTxLoading] = useState(false);

  // Modal Định mức BOM theo máy
  const [showBomModal, setShowBomModal] = useState(false);
  const [assetsList, setAssetsList] = useState<AssetOption[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [bomList, setBomList] = useState<AssetBomItem[]>([]);
  const [bomLoading, setBomLoading] = useState(false);

  // Modal Thêm phụ tùng mới
  const [showCreatePartModal, setShowCreatePartModal] = useState(false);
  const [newPartCode, setNewPartCode] = useState("");
  const [newPartName, setNewPartName] = useState("");
  const [newPartCategory, setNewPartCategory] = useState("Bạc đạn");
  const [newPartUnit, setNewPartUnit] = useState("Cái");
  const [newPartPrice, setNewPartPrice] = useState(0);
  const [newPartStock, setNewPartStock] = useState(0);
  const [newPartMinStock, setNewPartMinStock] = useState(5);
  const [newPartShelf, setNewPartShelf] = useState("");

  const currentUser = getCurrentUserInfo();
  const canManageWarehouse =
    currentUser.role === "ADMIN" || currentUser.role === "WAREHOUSE_KEEPER";

  const fetchLowStockAlerts = async () => {
    try {
      const res: any = await apiClient.get("/parts/alerts/low-stock");
      setLowStockAlerts(Array.isArray(res?.alerts) ? res.alerts : []);
      setAlertCount(res?.alertCount ?? 0);
    } catch {
      // Bỏ qua lỗi banner cảnh báo
    }
  };

  const fetchAllPartsDropdown = async () => {
    try {
      const res: any = await apiClient.get("/parts", {
        params: { page: 1, limit: 500 },
      });
      const items = Array.isArray(res?.data) ? res.data : [];
      setAllPartsForSelect(items);
    } catch {
      // Fallback dùng partsList hiện tại
    }
  };

  const fetchParts = async () => {
    try {
      setLoading(true);
      setError("");
      const params: Record<string, any> = {
        page: currentPage,
        limit: pageSize,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (lowStockOnly) params.lowStockOnly = true;

      const res: any = await apiClient.get("/parts", { params });
      const items = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res)
          ? res
          : [];
      setPartsList(items);
      setTotalParts(res?.meta?.total ?? items.length);
      setTotalPages(res?.meta?.totalPages ?? 1);
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Không thể tải danh sách phụ tùng.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLowStockAlerts();
    fetchAllPartsDropdown();
  }, []);

  useEffect(() => {
    fetchParts();
  }, [currentPage, searchTerm, lowStockOnly]);

  const openStockModal = (type: "IN" | "OUT", presetPartId = "") => {
    setActiveModal(type);
    setSelectedPartId(presetPartId);
    setQuantity(1);
    setUnitPriceInput("");
    setSupplierInput("");
    setReferenceCodeInput("");
    setNotesInput("");
    setError("");
    setSuccessMsg("");
  };

  const handleStockTransaction = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPartId || quantity < 1) return;

    try {
      setSubmitting(true);
      setError("");
      setSuccessMsg("");

      if (activeModal === "IN") {
        const res: any = await apiClient.post("/part-transactions/import", {
          partId: selectedPartId,
          quantity: Number(quantity),
          unitPrice: unitPriceInput !== "" ? Number(unitPriceInput) : undefined,
          supplierInfo: supplierInput.trim() || undefined,
          referenceCode: referenceCodeInput.trim() || undefined,
          performedById: currentUser.id || undefined,
          notes: notesInput.trim() || undefined,
        });
        setSuccessMsg(res?.message || "Nhập kho phụ tùng thành công!");
      } else {
        const res: any = await apiClient.post("/part-transactions/export", {
          partId: selectedPartId,
          quantity: Number(quantity),
          productionOrderCode: referenceCodeInput.trim() || undefined,
          reason: notesInput.trim() || "Xuất kho phục vụ sửa chữa / bảo trì",
          performedById: currentUser.id || undefined,
        });
        setSuccessMsg(res?.message || "Xuất kho phụ tùng thành công!");
      }

      setActiveModal(null);
      await Promise.all([
        fetchParts(),
        fetchLowStockAlerts(),
        fetchAllPartsDropdown(),
      ]);
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        "Giao dịch kho thất bại. Vui lòng thử lại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenTransactions = async (part: PartItem) => {
    setTxPart(part);
    setShowTxModal(true);
    setTxLoading(true);
    setTxList([]);

    try {
      const res: any = await apiClient.get(`/parts/${part.id}/transactions`);
      setTxList(
        Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [],
      );
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        "Không thể tải lịch sử giao dịch của phụ tùng này.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setTxLoading(false);
    }
  };

  const fetchBomForAsset = async (assetId: string) => {
    if (!assetId) {
      setBomList([]);
      return;
    }
    try {
      setBomLoading(true);
      const res: any = await apiClient.get(`/parts/bom/asset/${assetId}`);
      setBomList(
        Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [],
      );
    } catch (err: any) {
      const msg =
        err.response?.data?.message || "Không tải được định mức BOM của máy.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setBomLoading(false);
    }
  };

  const handleOpenBomModal = async () => {
    setShowBomModal(true);
    if (assetsList.length === 0) {
      try {
        const res: any = await apiClient.get("/assets", {
          params: { page: 1, limit: 300 },
        });
        const items = Array.isArray(res?.data) ? res.data : [];
        setAssetsList(items);
        if (items.length > 0) {
          setSelectedAssetId(items[0].id);
          await fetchBomForAsset(items[0].id);
        }
      } catch {
        // Bỏ qua nếu chưa có danh sách máy
      }
    } else if (selectedAssetId) {
      await fetchBomForAsset(selectedAssetId);
    }
  };

  const handleCreatePart = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPartCode.trim() || !newPartName.trim() || !newPartCategory.trim()) {
      return;
    }

    try {
      setSubmitting(true);
      setError("");
      await apiClient.post("/parts", {
        partCode: newPartCode.trim().toUpperCase(),
        name: newPartName.trim(),
        category: newPartCategory.trim(),
        unit: newPartUnit.trim() || "Cái",
        unitPrice: Number(newPartPrice) || 0,
        currentStock: Number(newPartStock) || 0,
        minimumStock: Number(newPartMinStock) || 5,
        shelfLocation: newPartShelf.trim() || undefined,
      });

      setNewPartCode("");
      setNewPartName("");
      setNewPartPrice(0);
      setNewPartStock(0);
      setNewPartShelf("");
      setShowCreatePartModal(false);
      setSuccessMsg("Đã thêm mã phụ tùng mới vào kho.");
      await Promise.all([
        fetchParts(),
        fetchLowStockAlerts(),
        fetchAllPartsDropdown(),
      ]);
    } catch (err: any) {
      const msg = err.response?.data?.message || "Tạo phụ tùng mới thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSubmitting(false);
    }
  };

  const dropdownParts =
    allPartsForSelect.length > 0 ? allPartsForSelect : partsList;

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
          <h2 style={{ margin: 0, color: "#0f172a" }}>
            Quản lý Phụ tùng & Tồn kho ({totalParts} mã)
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            Kiểm soát tồn kho vật tư, lịch sử nhập/xuất và định mức BOM theo
            thiết bị
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleOpenBomModal}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "10px 14px",
              background: "#0284c7",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            <Cpu size={17} /> Định mức BOM theo máy
          </button>

          {canManageWarehouse && (
            <>
              <button
                type="button"
                onClick={() => setShowCreatePartModal(true)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "10px 14px",
                  background: "#334155",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                <Plus size={17} /> Thêm mã VT
              </button>

              <button
                type="button"
                onClick={() => openStockModal("IN")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "10px 16px",
                  background: "#16a34a",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                <ArrowDownLeft size={18} /> Nhập Kho
              </button>

              <button
                type="button"
                onClick={() => openStockModal("OUT")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "10px 16px",
                  background: "#ea580c",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                <ArrowUpRight size={18} /> Xuất Kho
              </button>
            </>
          )}
        </div>
      </div>

      {/* Banner Cảnh báo tồn kho thấp */}
      {alertCount > 0 && (
        <div
          style={{
            background: "#fffbeb",
            border: "1px solid #fcd34d",
            borderRadius: "8px",
            padding: "12px 16px",
            marginBottom: "16px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <AlertTriangle size={20} color="#d97706" />
            <div style={{ fontSize: "13px", color: "#92400e" }}>
              <strong>Cảnh báo tồn kho thấp:</strong> Hiện có{" "}
              <strong>{alertCount}</strong> phụ tùng đang ở mức dưới hoặc bằng
              ngưỡng an toàn (
              {lowStockAlerts
                .slice(0, 3)
                .map(
                  (a) =>
                    `${a.partCode}: còn ${a.currentStock}/${a.minimumStock}`,
                )
                .join(", ")}
              {alertCount > 3 ? "..." : ""}).
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setLowStockOnly((prev) => !prev);
              setCurrentPage(1);
            }}
            style={{
              padding: "6px 12px",
              borderRadius: "6px",
              border: "1px solid #f59e0b",
              background: lowStockOnly ? "#d97706" : "#fff",
              color: lowStockOnly ? "#fff" : "#b45309",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {lowStockOnly ? "Hiển thị tất cả" : "Lọc hàng sắp hết"}
          </button>
        </div>
      )}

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
            placeholder="Tìm theo mã phụ tùng (PART-001), tên, danh mục, kệ kho..."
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

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            fontSize: "13px",
            color: "#334155",
            cursor: "pointer",
            padding: "0 8px",
          }}
        >
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => {
              setLowStockOnly(e.target.checked);
              setCurrentPage(1);
            }}
          />
          Chỉ hiện sắp hết / hết hàng
        </label>
      </div>

      {/* Bảng danh sách phụ tùng */}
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
              <th style={{ padding: "12px 16px" }}>Mã phụ tùng</th>
              <th style={{ padding: "12px 16px" }}>Tên phụ tùng</th>
              <th style={{ padding: "12px 16px" }}>Danh mục / Kệ</th>
              <th style={{ padding: "12px 16px" }}>Tồn kho</th>
              <th style={{ padding: "12px 16px" }}>Ngưỡng tối thiểu</th>
              <th style={{ padding: "12px 16px" }}>Đơn giá (VND)</th>
              <th style={{ padding: "12px 16px" }}>Cảnh báo</th>
              <th style={{ padding: "12px 16px" }}>Thao tác</th>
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
                  Đang tải dữ liệu kho phụ tùng...
                </td>
              </tr>
            ) : partsList.length === 0 ? (
              <tr>
                <td
                  colSpan={8}
                  style={{
                    padding: "24px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  Không có phụ tùng nào phù hợp.
                </td>
              </tr>
            ) : (
              partsList.map((part) => {
                const stock = Number(
                  part.currentStock ?? part.quantityOnHand ?? 0,
                );
                const isOut = stock <= 0;
                const isLowStock = stock <= Number(part.minimumStock ?? 0);

                return (
                  <tr
                    key={part.id}
                    style={{
                      borderBottom: "1px solid #f1f5f9",
                      fontSize: "14px",
                    }}
                  >
                    <td style={{ padding: "12px 16px", fontWeight: "bold" }}>
                      {part.partCode}
                    </td>
                    <td style={{ padding: "12px 16px" }}>{part.name}</td>
                    <td
                      style={{
                        padding: "12px 16px",
                        color: "#64748b",
                        fontSize: "13px",
                      }}
                    >
                      <div>{part.category}</div>
                      {part.shelfLocation && (
                        <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                          {part.shelfLocation}
                        </div>
                      )}
                    </td>
                    <td
                      style={{
                        padding: "12px 16px",
                        fontWeight: "bold",
                        color: isLowStock ? "#dc2626" : "#0f172a",
                      }}
                    >
                      {stock} {part.unit}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {part.minimumStock} {part.unit}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {Number(part.unitPrice || 0).toLocaleString("vi-VN")}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      {isOut ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            color: "#991b1b",
                            background: "#fecaca",
                            padding: "4px 8px",
                            borderRadius: "4px",
                            fontSize: "12px",
                            fontWeight: "bold",
                          }}
                        >
                          <AlertTriangle size={14} /> Hết hàng
                        </span>
                      ) : isLowStock ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            color: "#dc2626",
                            background: "#fee2e2",
                            padding: "4px 8px",
                            borderRadius: "4px",
                            fontSize: "12px",
                            fontWeight: "bold",
                          }}
                        >
                          <AlertTriangle size={14} /> Sắp hết
                        </span>
                      ) : (
                        <span
                          style={{
                            color: "#16a34a",
                            background: "#dcfce7",
                            padding: "4px 8px",
                            borderRadius: "4px",
                            fontSize: "12px",
                            fontWeight: "bold",
                          }}
                        >
                          An toàn
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      <button
                        type="button"
                        onClick={() => handleOpenTransactions(part)}
                        style={{
                          padding: "6px 10px",
                          background: "#f1f5f9",
                          color: "#334155",
                          border: "1px solid #cbd5e1",
                          borderRadius: "4px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "12px",
                          fontWeight: 500,
                        }}
                      >
                        <History size={14} /> Lịch sử GD
                      </button>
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
            Trang {currentPage} / {totalPages || 1} (Tổng {totalParts} phụ tùng)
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

      {/* Modal Nhập / Xuất Kho */}
      {activeModal && (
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
            onSubmit={handleStockTransaction}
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
              onClick={() => setActiveModal(null)}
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

            <h3 style={{ marginTop: 0, marginBottom: "16px" }}>
              {activeModal === "IN"
                ? "Phiếu Nhập Kho Phụ Tùng"
                : "Phiếu Xuất Kho Phụ Tùng"}
            </h3>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "4px",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                Chọn phụ tùng *
              </label>
              <select
                required
                value={selectedPartId}
                onChange={(e) => setSelectedPartId(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                }}
              >
                <option value="">-- Chọn phụ tùng --</option>
                {dropdownParts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.partCode} - {p.name} (Tồn: {p.currentStock} {p.unit})
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: activeModal === "IN" ? "1fr 1fr" : "1fr",
                gap: "10px",
                marginBottom: "12px",
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    marginBottom: "4px",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  Số lượng *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {activeModal === "IN" && (
                <div>
                  <label
                    style={{
                      display: "block",
                      marginBottom: "4px",
                      fontSize: "13px",
                      fontWeight: 600,
                    }}
                  >
                    Đơn giá nhập (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={unitPriceInput}
                    onChange={(e) => setUnitPriceInput(e.target.value)}
                    placeholder="Giữ nguyên nếu trống"
                    style={{
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      border: "1px solid #cbd5e1",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              )}
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "4px",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                {activeModal === "IN"
                  ? "Mã phiếu nhập / Hóa đơn (PO)"
                  : "Mã lệnh sản xuất / Phiếu xuất"}
              </label>
              <input
                type="text"
                value={referenceCodeInput}
                onChange={(e) => setReferenceCodeInput(e.target.value)}
                placeholder={
                  activeModal === "IN" ? "PNK-2026-001" : "PXK-2026-001"
                }
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {activeModal === "IN" && (
              <div style={{ marginBottom: "12px" }}>
                <label
                  style={{
                    display: "block",
                    marginBottom: "4px",
                    fontSize: "13px",
                    fontWeight: 600,
                  }}
                >
                  Nhà cung cấp
                </label>
                <input
                  type="text"
                  value={supplierInput}
                  onChange={(e) => setSupplierInput(e.target.value)}
                  placeholder="Công ty Vòng Bi SKF Việt Nam"
                  style={{
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            )}

            <div style={{ marginBottom: "18px" }}>
              <label
                style={{
                  display: "block",
                  marginBottom: "4px",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                {activeModal === "IN" ? "Ghi chú nhập kho" : "Lý do xuất kho"}
              </label>
              <input
                type="text"
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder={
                  activeModal === "IN"
                    ? "Nhập bổ sung định kỳ"
                    : "Thay thế bảo trì dây chuyền A"
                }
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: activeModal === "IN" ? "#16a34a" : "#ea580c",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: submitting ? "not-allowed" : "pointer",
                  fontWeight: "bold",
                }}
              >
                {submitting ? "Đang xử lý..." : "Xác nhận"}
              </button>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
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

      {/* Modal Lịch Sử Giao Dịch Từng Phụ Tùng */}
      {showTxModal && txPart && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "12px",
              width: "680px",
              maxWidth: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setShowTxModal(false)}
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
              Lịch sử giao dịch: {txPart.name}
            </h3>
            <p
              style={{
                margin: "0 0 16px 0",
                fontSize: "13px",
                color: "#0284c7",
                fontWeight: 600,
              }}
            >
              Mã: {txPart.partCode} • Tồn hiện tại: {txPart.currentStock}{" "}
              {txPart.unit}
            </p>

            {txLoading ? (
              <p style={{ textAlign: "center", color: "#64748b" }}>
                Đang tải lịch sử xuất/nhập kho...
              </p>
            ) : txList.length === 0 ? (
              <p style={{ textAlign: "center", color: "#64748b" }}>
                Chưa có giao dịch xuất/nhập nào cho phụ tùng này.
              </p>
            ) : (
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "13px",
                  marginBottom: "16px",
                }}
              >
                <thead>
                  <tr
                    style={{
                      background: "#f8fafc",
                      borderBottom: "1px solid #e2e8f0",
                      textAlign: "left",
                    }}
                  >
                    <th style={{ padding: "8px 10px" }}>Loại GD</th>
                    <th style={{ padding: "8px 10px" }}>Số lượng</th>
                    <th style={{ padding: "8px 10px" }}>Tồn trước → sau</th>
                    <th style={{ padding: "8px 10px" }}>Chứng từ / Ghi chú</th>
                    <th style={{ padding: "8px 10px" }}>Người TH</th>
                    <th style={{ padding: "8px 10px" }}>Thời gian</th>
                  </tr>
                </thead>
                <tbody>
                  {txList.map((tx) => {
                    const isImport = tx.transactionType === "IMPORT";
                    return (
                      <tr
                        key={tx.id}
                        style={{ borderBottom: "1px solid #f1f5f9" }}
                      >
                        <td style={{ padding: "8px 10px" }}>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "4px",
                              fontWeight: 600,
                              fontSize: "11px",
                              background: isImport ? "#dcfce7" : "#ffedd5",
                              color: isImport ? "#15803d" : "#c2410c",
                            }}
                          >
                            {isImport
                              ? "NHẬP KHO"
                              : tx.transactionType === "EXPORT"
                                ? "XUẤT KHO"
                                : "ĐIỀU CHỈNH"}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: "8px 10px",
                            fontWeight: 700,
                            color: isImport ? "#16a34a" : "#ea580c",
                          }}
                        >
                          {isImport ? `+${tx.quantity}` : `-${tx.quantity}`}
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          {tx.stockBefore} → <strong>{tx.stockAfter}</strong>
                        </td>
                        <td style={{ padding: "8px 10px", color: "#475569" }}>
                          {tx.referenceCode && (
                            <div style={{ fontWeight: 600 }}>
                              {tx.referenceCode}
                            </div>
                          )}
                          <div>{tx.notes || "-"}</div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          {tx.performedBy?.fullName ||
                            tx.performedBy?.username ||
                            "Hệ thống"}
                        </td>
                        <td style={{ padding: "8px 10px", color: "#64748b" }}>
                          {new Date(tx.createdAt).toLocaleString("vi-VN")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            <button
              type="button"
              onClick={() => setShowTxModal(false)}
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

      {/* Modal Xem Định Mức BOM Theo Máy */}
      {showBomModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "12px",
              width: "660px",
              maxWidth: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setShowBomModal(false)}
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

            <h3 style={{ margin: "0 0 12px 0", color: "#0f172a" }}>
              Định mức Phụ tùng (BOM) theo Thiết bị
            </h3>

            <div style={{ marginBottom: "16px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  fontWeight: 600,
                  marginBottom: "6px",
                }}
              >
                Chọn thiết bị cần tra cứu BOM:
              </label>
              <select
                value={selectedAssetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedAssetId(id);
                  fetchBomForAsset(id);
                }}
                style={{
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                }}
              >
                <option value="">-- Chọn thiết bị --</option>
                {assetsList.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.assetCode} - {a.name}
                  </option>
                ))}
              </select>
            </div>

            {bomLoading ? (
              <p style={{ textAlign: "center", color: "#64748b" }}>
                Đang tải định mức phụ tùng của máy...
              </p>
            ) : bomList.length === 0 ? (
              <p
                style={{
                  textAlign: "center",
                  color: "#64748b",
                  padding: "20px 0",
                }}
              >
                Thiết bị này chưa được thiết lập danh sách phụ tùng định mức
                (BOM).
              </p>
            ) : (
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "13px",
                  marginBottom: "16px",
                }}
              >
                <thead>
                  <tr
                    style={{
                      background: "#f8fafc",
                      borderBottom: "1px solid #e2e8f0",
                      textAlign: "left",
                    }}
                  >
                    <th style={{ padding: "8px 10px" }}>Mã VT</th>
                    <th style={{ padding: "8px 10px" }}>Tên phụ tùng</th>
                    <th style={{ padding: "8px 10px" }}>Định mức</th>
                    <th style={{ padding: "8px 10px" }}>Chu kỳ thay</th>
                    <th style={{ padding: "8px 10px" }}>Vị trí lắp</th>
                    <th style={{ padding: "8px 10px" }}>Tồn kho</th>
                  </tr>
                </thead>
                <tbody>
                  {bomList.map((item) => (
                    <tr
                      key={item.id}
                      style={{ borderBottom: "1px solid #f1f5f9" }}
                    >
                      <td style={{ padding: "8px 10px", fontWeight: 600 }}>
                        {item.part?.partCode || "-"}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {item.part?.name || "-"}
                        {item.isCritical && (
                          <span
                            style={{
                              marginLeft: "6px",
                              fontSize: "11px",
                              background: "#fee2e2",
                              color: "#b91c1c",
                              padding: "1px 6px",
                              borderRadius: "4px",
                            }}
                          >
                            Trọng yếu
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {item.standardQuantity} {item.part?.unit || "cái"}
                      </td>
                      <td style={{ padding: "8px 10px", color: "#64748b" }}>
                        {item.replacementIntervalHours
                          ? `${item.replacementIntervalHours} giờ`
                          : item.replacementIntervalDays
                            ? `${item.replacementIntervalDays} ngày`
                            : "Theo tình trạng"}
                      </td>
                      <td style={{ padding: "8px 10px", color: "#64748b" }}>
                        {item.installationPosition || "-"}
                      </td>
                      <td style={{ padding: "8px 10px", fontWeight: 600 }}>
                        {item.part?.currentStock ?? 0}{" "}
                        {item.part?.unit || "cái"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <button
              type="button"
              onClick={() => setShowBomModal(false)}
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

      {/* Modal Thêm Mã Phụ Tùng Mới */}
      {showCreatePartModal && (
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
            onSubmit={handleCreatePart}
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "10px",
              width: "440px",
              position: "relative",
            }}
          >
            <button
              type="button"
              onClick={() => setShowCreatePartModal(false)}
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
            <h3 style={{ marginTop: 0, marginBottom: "16px" }}>
              Thêm Mã Phụ Tùng Mới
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
                  Mã phụ tùng *
                </label>
                <input
                  type="text"
                  required
                  value={newPartCode}
                  onChange={(e) => setNewPartCode(e.target.value)}
                  placeholder="PART-051"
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
                  Danh mục *
                </label>
                <input
                  type="text"
                  required
                  value={newPartCategory}
                  onChange={(e) => setNewPartCategory(e.target.value)}
                  placeholder="Bạc đạn"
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
                  Tên phụ tùng *
                </label>
                <input
                  type="text"
                  required
                  value={newPartName}
                  onChange={(e) => setNewPartName(e.target.value)}
                  placeholder="Vòng bi SKF 6308-2RS"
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
                  Đơn vị tính
                </label>
                <input
                  type="text"
                  value={newPartUnit}
                  onChange={(e) => setNewPartUnit(e.target.value)}
                  placeholder="Cái"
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
                  Đơn giá (VNĐ)
                </label>
                <input
                  type="number"
                  min={0}
                  value={newPartPrice}
                  onChange={(e) => setNewPartPrice(Number(e.target.value))}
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
                  Tồn ban đầu
                </label>
                <input
                  type="number"
                  min={0}
                  value={newPartStock}
                  onChange={(e) => setNewPartStock(Number(e.target.value))}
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
                  Ngưỡng tối thiểu
                </label>
                <input
                  type="number"
                  min={0}
                  value={newPartMinStock}
                  onChange={(e) => setNewPartMinStock(Number(e.target.value))}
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
                  Vị trí kệ kho
                </label>
                <input
                  type="text"
                  value={newPartShelf}
                  onChange={(e) => setNewPartShelf(e.target.value)}
                  placeholder="Kệ B - Tầng 2 - Ngăn 03"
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

            <div style={{ display: "flex", gap: "8px" }}>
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
                  fontWeight: "bold",
                }}
              >
                {submitting ? "Đang lưu..." : "Lưu phụ tùng"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreatePartModal(false)}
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
