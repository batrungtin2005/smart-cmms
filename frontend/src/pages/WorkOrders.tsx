import { useCallback, useEffect, useState } from "react";
import {
  Search,
  Filter,
  LayoutGrid,
  List,
  Plus,
  X,
  Wrench,
  UserCheck,
  CheckCircle2,
  XCircle,
  Play,
  Pause,
  PackagePlus,
  ClipboardList,
  AlertCircle,
  History,
  Trash2,
} from "lucide-react";
import apiClient from "../services/api-client";

function getApiErrorMessage(err: unknown): string {
  const error = err as {
    response?: { data?: { message?: string | string[] } };
    message?: string;
  };
  const msg = error?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(", ");
  if (typeof msg === "string" && msg.trim()) return msg;
  return error?.message || "Đã xảy ra lỗi khi kết nối máy chủ.";
}

type WorkOrderStatus =
  | "OPEN"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "ON_HOLD"
  | "COMPLETED"
  | "REWORK_REQUIRED"
  | "CLOSED"
  | "CANCELLED";

type WorkOrderPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
type WorkOrderType = "CORRECTIVE" | "PREVENTIVE" | "EMERGENCY" | "INSPECTION";

interface UserSummary {
  id: string;
  username: string;
  fullName?: string | null;
}

interface AssetSummary {
  id: string;
  assetCode: string;
  name: string;
  status?: string;
}

interface WorkOrderPartUsage {
  id: string;
  quantityUsed: number;
  unitPrice: string | number;
  subtotal?: string | number;
  part?: {
    id: string;
    partCode: string;
    name: string;
    unit: string;
  };
}

interface WorkOrderHistoryItem {
  id: string;
  sequence: number;
  fromStatus: WorkOrderStatus | null;
  toStatus: WorkOrderStatus;
  reason?: string | null;
  createdAt: string;
  performedBy?: UserSummary | null;
}

interface WorkOrderItem {
  id: string;
  workOrderCode: string;
  title: string;
  description?: string | null;
  type: WorkOrderType;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  assetId: string;
  asset?: AssetSummary;
  assignedTechnicianId?: string | null;
  assignedTechnician?: UserSummary | null;
  createdBy?: UserSummary | null;
  breakdownTime?: string | null;
  scheduledStartDate?: string | null;
  scheduledEndDate?: string | null;
  startTime?: string | null;
  completedTime?: string | null;
  rootCause?: string | null;
  solution?: string | null;
  completionNotes?: string | null;
  verificationNotes?: string | null;
  estimatedCost?: string | number;
  totalActualCost?: string | number;
  createdAt: string;
  parts?: WorkOrderPartUsage[];
  statusHistory?: WorkOrderHistoryItem[];
}

interface MaterialRequestItemDetail {
  id: string;
  partId: string;
  quantity: number;
  unitPrice?: string | number | null;
  part?: {
    id: string;
    partCode: string;
    name: string;
    unit: string;
    currentStock: number;
  };
}

interface MaterialRequestRecord {
  id: string;
  workOrderId: string;
  requestedById: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  notes?: string | null;
  resolutionReason?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  workOrder?: {
    id: string;
    workOrderCode: string;
    title: string;
    status: WorkOrderStatus;
  };
  items?: MaterialRequestItemDetail[];
}

interface PartOption {
  id: string;
  partCode: string;
  name: string;
  unit: string;
  currentStock: number;
}

function getCurrentUserRole(): string {
  try {
    const rawUser =
      localStorage.getItem("user_info") || localStorage.getItem("user");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const roleName =
        typeof parsed?.role === "string" ? parsed.role : parsed?.role?.name;
      if (roleName) return String(roleName).toUpperCase();
    }
    const token =
      localStorage.getItem("access_token") ||
      localStorage.getItem("accessToken") ||
      localStorage.getItem("token");
    if (token && token.split(".").length === 3) {
      const payload = JSON.parse(atob(token.split(".")[1]));
      const roleName =
        typeof payload?.role === "string" ? payload.role : payload?.role?.name;
      if (roleName) return String(roleName).toUpperCase();
    }
  } catch {
    // ignore parse errors
  }
  return "ADMIN";
}

function toLocalDatetimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function WorkOrders() {
  const userRole = getCurrentUserRole();
  const isManager = userRole === "ADMIN" || userRole === "MAINTENANCE_MANAGER";
  const isTechnician = userRole === "TECHNICIAN";
  const canApproveMaterial =
    userRole === "WAREHOUSE_KEEPER" || userRole === "ADMIN";

  const [activeTab, setActiveTab] = useState<"orders" | "materials">(
    userRole === "WAREHOUSE_KEEPER" ? "materials" : "orders",
  );

  // State danh sách Work Orders
  const [orders, setOrders] = useState<WorkOrderItem[]>([]);
  const [totalOrders, setTotalOrders] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [viewMode, setViewMode] = useState<"kanban" | "list">("list");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [techFilter, setTechFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = viewMode === "kanban" ? 100 : 15;

  // Dữ liệu danh mục phục vụ form
  const [assetsList, setAssetsList] = useState<AssetSummary[]>([]);
  const [technicians, setTechnicians] = useState<UserSummary[]>([]);
  const [partsList, setPartsList] = useState<PartOption[]>([]);

  // Modal Tạo Phiếu Mới
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newAssetId, setNewAssetId] = useState("");
  const [newType, setNewType] = useState<WorkOrderType>("CORRECTIVE");
  const [newPriority, setNewPriority] = useState<WorkOrderPriority>("MEDIUM");
  const [newBreakdownTime, setNewBreakdownTime] = useState(() =>
    toLocalDatetimeInputValue(),
  );
  const [newScheduledStart, setNewScheduledStart] = useState("");
  const [newScheduledEnd, setNewScheduledEnd] = useState("");
  const [newEstimatedCost, setNewEstimatedCost] = useState("0");

  // Modal Chi Tiết Phiếu
  const [selectedWO, setSelectedWO] = useState<WorkOrderItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Form con trong Modal Chi Tiết
  const [assignTechId, setAssignTechId] = useState("");
  const [statusReason, setStatusReason] = useState("");
  const [rootCause, setRootCause] = useState("");
  const [solution, setSolution] = useState("");
  const [completionNotes, setCompletionNotes] = useState("");
  const [verifyDecision, setVerifyDecision] = useState<"ACCEPT" | "REJECT">(
    "ACCEPT",
  );
  const [verifyNotes, setVerifyNotes] = useState("");

  // Form gửi yêu cầu vật tư (KTV)
  const [showMatReqForm, setShowMatReqForm] = useState(false);
  const [matReqNotes, setMatReqNotes] = useState("");
  const [matReqItems, setMatReqItems] = useState<
    { partId: string; quantity: number }[]
  >([{ partId: "", quantity: 1 }]);

  // Tab Yêu cầu vật tư
  const [matRequests, setMatRequests] = useState<MaterialRequestRecord[]>([]);
  const [matTotal, setMatTotal] = useState(0);
  const [matPage, setMatPage] = useState(1);
  const [matTotalPages, setMatTotalPages] = useState(1);
  const [matStatusFilter, setMatStatusFilter] = useState("PENDING");
  const [matLoading, setMatLoading] = useState(false);
  const [selectedMatReq, setSelectedMatReq] =
    useState<MaterialRequestRecord | null>(null);
  const [matActionReason, setMatActionReason] = useState("");

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setErrorMsg("");
    setTimeout(() => setSuccessMsg(""), 4000);
  };

  const fetchOrders = useCallback(async () => {
    if (userRole === "WAREHOUSE_KEEPER") return;
    setLoading(true);
    setErrorMsg("");
    try {
      const endpoint = isTechnician ? "/work-orders/my-tasks" : "/work-orders";
      const params: Record<string, string | number> = {
        page: currentPage,
        limit: pageSize,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (statusFilter !== "ALL") params.status = statusFilter;
      if (priorityFilter !== "ALL") params.priority = priorityFilter;
      if (isManager && techFilter !== "ALL") {
        params.assignedTechnicianId = techFilter;
      }

      const res: any = await apiClient.get(endpoint, { params });
      const payload = res?.items ? res : (res?.data ?? res);
      setOrders(payload?.items ?? []);
      setTotalOrders(payload?.meta?.total ?? 0);
      setTotalPages(payload?.meta?.totalPages ?? 1);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    userRole,
    isTechnician,
    isManager,
    currentPage,
    pageSize,
    searchTerm,
    statusFilter,
    priorityFilter,
    techFilter,
  ]);

  const fetchLookups = useCallback(async () => {
    try {
      const [assetsRes, partsRes] = await Promise.allSettled([
        apiClient.get("/assets", { params: { page: 1, limit: 100 } }),
        apiClient.get("/parts", { params: { page: 1, limit: 100 } }),
      ]);

      if (assetsRes.status === "fulfilled") {
        const val = assetsRes.value as any;
        const list =
          val?.data?.items ??
          val?.items ??
          (Array.isArray(val?.data) ? val.data : Array.isArray(val) ? val : []);
        setAssetsList(list);
        if (list.length > 0 && !newAssetId) {
          setNewAssetId(list[0].id);
        }
      }

      if (partsRes.status === "fulfilled") {
        const val = partsRes.value as any;
        const list =
          val?.data?.items ??
          val?.items ??
          (Array.isArray(val?.data) ? val.data : Array.isArray(val) ? val : []);
        setPartsList(list);
      }

      if (isManager) {
        const usersRes: any = await apiClient.get("/auth/users", {
          params: { page: 1, limit: 100 },
        });
        const usersData =
          usersRes?.items ??
          usersRes?.data?.items ??
          (Array.isArray(usersRes)
            ? usersRes
            : Array.isArray(usersRes?.data)
              ? usersRes.data
              : []);
        const techs = Array.isArray(usersData)
          ? usersData.filter(
              (u: {
                role?: { name?: string } | string;
                isActive?: boolean;
              }) => {
                const r = typeof u.role === "string" ? u.role : u.role?.name;
                return r === "TECHNICIAN" && u.isActive !== false;
              },
            )
          : [];
        setTechnicians(techs);
      }
    } catch {
      // Optional lookups may be restricted by role
    }
  }, [isManager, newAssetId]);

  const fetchMaterialRequests = useCallback(async () => {
    setMatLoading(true);
    setErrorMsg("");
    try {
      const params: Record<string, string | number> = {
        page: matPage,
        limit: 15,
      };
      if (matStatusFilter !== "ALL") params.status = matStatusFilter;
      const res: any = await apiClient.get("/material-requests", { params });
      const payload = res?.items ? res : (res?.data ?? res);
      setMatRequests(payload?.items ?? []);
      setMatTotal(payload?.meta?.total ?? 0);
      setMatTotalPages(payload?.meta?.totalPages ?? 1);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setMatLoading(false);
    }
  }, [matPage, matStatusFilter]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    if (activeTab === "orders") {
      fetchOrders();
    } else {
      fetchMaterialRequests();
    }
  }, [activeTab, fetchOrders, fetchMaterialRequests]);

  const openWorkOrderDetail = async (id: string) => {
    setDetailLoading(true);
    setShowMatReqForm(false);
    setStatusReason("");
    setRootCause("");
    setSolution("");
    setCompletionNotes("");
    setVerifyNotes("");
    try {
      const res: any = await apiClient.get(`/work-orders/${id}`);
      const wo: WorkOrderItem = res?.id ? res : (res?.data ?? res);
      setSelectedWO(wo);
      setAssignTechId(wo.assignedTechnicianId ?? technicians[0]?.id ?? "");
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreateWO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssetId) {
      setErrorMsg("Vui lòng chọn thiết bị gặp sự cố.");
      return;
    }
    setCreating(true);
    setErrorMsg("");
    try {
      const isFailure = newType === "CORRECTIVE" || newType === "EMERGENCY";
      const body: Record<string, unknown> = {
        assetId: newAssetId,
        title: newTitle.trim(),
        type: newType,
        priority: newPriority,
      };
      if (newDescription.trim()) body.description = newDescription.trim();
      if (isFailure && newBreakdownTime) {
        body.breakdownTime = new Date(newBreakdownTime).toISOString();
      }
      if (newScheduledStart) body.scheduledStartDate = newScheduledStart;
      if (newScheduledEnd) body.scheduledEndDate = newScheduledEnd;
      const cost = Number(newEstimatedCost);
      if (!Number.isNaN(cost) && cost >= 0) body.estimatedCost = cost;

      await apiClient.post("/work-orders", body);
      setShowCreateModal(false);
      setNewTitle("");
      setNewDescription("");
      notifySuccess("Đã tạo phiếu công việc mới thành công.");
      fetchOrders();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleAssignTechnician = async () => {
    if (!selectedWO || !assignTechId) return;
    setActionLoading(true);
    try {
      const res: any = await apiClient.patch(
        `/work-orders/${selectedWO.id}/assign`,
        { assignedTechnicianId: assignTechId },
      );
      setSelectedWO(res?.id ? res : (res?.data ?? res));
      notifySuccess("Đã phân công kỹ thuật viên.");
      fetchOrders();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleChangeStatus = async (
    targetStatus: "IN_PROGRESS" | "ON_HOLD" | "CANCELLED",
  ) => {
    if (!selectedWO) return;
    if (
      (targetStatus === "ON_HOLD" || targetStatus === "CANCELLED") &&
      !statusReason.trim()
    ) {
      setErrorMsg("Vui lòng nhập lý do khi tạm dừng hoặc hủy phiếu.");
      return;
    }
    setActionLoading(true);
    try {
      const body: Record<string, string> = { status: targetStatus };
      if (statusReason.trim()) body.reason = statusReason.trim();
      const res: any = await apiClient.patch(
        `/work-orders/${selectedWO.id}/status`,
        body,
      );
      setSelectedWO(res?.id ? res : (res?.data ?? res));
      setStatusReason("");
      notifySuccess(`Đã chuyển trạng thái phiếu sang ${targetStatus}.`);
      fetchOrders();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteWO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    setActionLoading(true);
    try {
      const res: any = await apiClient.patch(
        `/work-orders/${selectedWO.id}/complete`,
        {
          rootCause: rootCause.trim(),
          solution: solution.trim(),
          completionNotes: completionNotes.trim() || undefined,
        },
      );
      setSelectedWO(res?.id ? res : (res?.data ?? res));
      notifySuccess("Đã hoàn thành phiếu, chờ quản lý nghiệm thu.");
      fetchOrders();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleVerifyWO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    setActionLoading(true);
    try {
      const res: any = await apiClient.patch(
        `/work-orders/${selectedWO.id}/verify`,
        {
          decision: verifyDecision,
          verificationNotes: verifyNotes.trim(),
        },
      );
      setSelectedWO(res?.id ? res : (res?.data ?? res));
      notifySuccess(
        verifyDecision === "ACCEPT"
          ? "Đã nghiệm thu đạt và đóng phiếu."
          : "Đã trả phiếu yêu cầu sửa lại (REWORK_REQUIRED).",
      );
      fetchOrders();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateMaterialRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    const validItems = matReqItems.filter((i) => i.partId && i.quantity >= 1);
    if (validItems.length === 0) {
      setErrorMsg("Vui lòng chọn ít nhất 1 phụ tùng hợp lệ.");
      return;
    }
    setActionLoading(true);
    try {
      await apiClient.post(`/work-orders/${selectedWO.id}/material-requests`, {
        items: validItems,
        notes: matReqNotes.trim() || undefined,
      });
      setShowMatReqForm(false);
      setMatReqNotes("");
      setMatReqItems([{ partId: "", quantity: 1 }]);
      notifySuccess("Đã gửi yêu cầu xuất vật tư tới thủ kho.");
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const openMaterialRequestDetail = async (id: string) => {
    setMatActionReason("");
    try {
      const res: any = await apiClient.get(`/material-requests/${id}`);
      setSelectedMatReq(res?.id ? res : (res?.data ?? res));
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  const handleResolveMaterialRequest = async (
    action: "approve" | "reject" | "cancel",
  ) => {
    if (!selectedMatReq) return;
    if (action !== "approve" && !matActionReason.trim()) {
      setErrorMsg("Vui lòng nhập lý do từ chối hoặc hủy yêu cầu vật tư.");
      return;
    }
    setActionLoading(true);
    try {
      const url = `/material-requests/${selectedMatReq.id}/${action}`;
      const res: any =
        action === "approve"
          ? await apiClient.patch(url)
          : await apiClient.patch(url, { reason: matActionReason.trim() });
      setSelectedMatReq(res?.id ? res : (res?.data ?? res));
      notifySuccess(
        action === "approve"
          ? "Đã duyệt và xuất kho vật tư thành công."
          : action === "reject"
            ? "Đã từ chối yêu cầu vật tư."
            : "Đã hủy yêu cầu vật tư.",
      );
      fetchMaterialRequests();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setActionLoading(false);
    }
  };

  const columns: { key: WorkOrderStatus; label: string; color: string }[] = [
    { key: "OPEN", label: "Mới ghi nhận (OPEN)", color: "#64748b" },
    { key: "ASSIGNED", label: "Đã phân công", color: "#0284c7" },
    { key: "IN_PROGRESS", label: "Đang sửa chữa", color: "#d97706" },
    { key: "ON_HOLD", label: "Tạm dừng", color: "#9333ea" },
    { key: "COMPLETED", label: "Chờ nghiệm thu", color: "#16a34a" },
    { key: "REWORK_REQUIRED", label: "Yêu cầu sửa lại", color: "#dc2626" },
    { key: "CLOSED", label: "Đã đóng", color: "#475569" },
  ];

  const renderPriorityBadge = (priority: WorkOrderPriority) => {
    const styles: Record<WorkOrderPriority, { bg: string; color: string }> = {
      CRITICAL: { bg: "#7f1d1d", color: "#fff" },
      HIGH: { bg: "#fee2e2", color: "#dc2626" },
      MEDIUM: { bg: "#fef3c7", color: "#b45309" },
      LOW: { bg: "#f1f5f9", color: "#475569" },
    };
    const s = styles[priority] ?? styles.LOW;
    return (
      <span
        style={{
          fontSize: "11px",
          padding: "2px 7px",
          borderRadius: "4px",
          fontWeight: 600,
          background: s.bg,
          color: s.color,
        }}
      >
        {priority}
      </span>
    );
  };

  return (
    <div>
      {/* Header & Tabs */}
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
            {activeTab === "orders"
              ? `Quản lý Work Orders (${totalOrders} phiếu)`
              : `Yêu cầu vật tư (${matTotal} phiếu)`}
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            Vai trò hiện tại: <strong>{userRole}</strong> • Điều phối bảo trì,
            nghiệm thu & duyệt vật tư xuất kho
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          {userRole !== "WAREHOUSE_KEEPER" && (
            <div
              style={{
                display: "flex",
                background: "#e2e8f0",
                padding: "4px",
                borderRadius: "6px",
              }}
            >
              <button
                onClick={() => setActiveTab("orders")}
                style={{
                  padding: "6px 12px",
                  border: "none",
                  borderRadius: "4px",
                  background: activeTab === "orders" ? "#fff" : "transparent",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "13px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <Wrench size={15} /> Phiếu bảo trì
              </button>
              <button
                onClick={() => setActiveTab("materials")}
                style={{
                  padding: "6px 12px",
                  border: "none",
                  borderRadius: "4px",
                  background:
                    activeTab === "materials" ? "#fff" : "transparent",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "13px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <ClipboardList size={15} /> Yêu cầu vật tư
              </button>
            </div>
          )}

          {activeTab === "orders" && isManager && (
            <button
              onClick={() => setShowCreateModal(true)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                background: "#0284c7",
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              <Plus size={16} /> Tạo phiếu mới
            </button>
          )}
        </div>
      </div>

      {/* Thông báo */}
      {errorMsg && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            padding: "10px 14px",
            borderRadius: "6px",
            marginBottom: "14px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "13px",
          }}
        >
          <AlertCircle size={16} />
          <span style={{ flex: 1 }}>{errorMsg}</span>
          <button
            onClick={() => setErrorMsg("")}
            style={{
              border: "none",
              background: "transparent",
              cursor: "pointer",
              color: "#b91c1c",
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          style={{
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            color: "#15803d",
            padding: "10px 14px",
            borderRadius: "6px",
            marginBottom: "14px",
            fontSize: "13px",
            fontWeight: 500,
          }}
        >
          {successMsg}
        </div>
      )}

      {activeTab === "orders" ? (
        <>
          {/* Thanh lọc Work Orders */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              marginBottom: "16px",
              background: "#fff",
              padding: "14px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                background: "#f8fafc",
                padding: "7px 12px",
                borderRadius: "6px",
                flex: 1,
                minWidth: "200px",
                border: "1px solid #cbd5e1",
              }}
            >
              <Search size={16} color="#64748b" />
              <input
                type="text"
                placeholder="Tìm mã phiếu hoặc tiêu đề..."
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
                  fontSize: "13px",
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                background: "#f8fafc",
                padding: "7px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
              }}
            >
              <Filter size={15} color="#64748b" />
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
                  fontSize: "13px",
                }}
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="OPEN">OPEN</option>
                <option value="ASSIGNED">ASSIGNED</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="ON_HOLD">ON_HOLD</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="REWORK_REQUIRED">REWORK_REQUIRED</option>
                <option value="CLOSED">CLOSED</option>
                <option value="CANCELLED">CANCELLED</option>
              </select>
            </div>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setCurrentPage(1);
              }}
              style={{
                padding: "7px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                fontSize: "13px",
              }}
            >
              <option value="ALL">Tất cả ưu tiên</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>

            {isManager && (
              <select
                value={techFilter}
                onChange={(e) => {
                  setTechFilter(e.target.value);
                  setCurrentPage(1);
                }}
                style={{
                  padding: "7px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "#f8fafc",
                  fontSize: "13px",
                }}
              >
                <option value="ALL">Tất cả KTV</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName || t.username}
                  </option>
                ))}
              </select>
            )}

            <div
              style={{
                display: "flex",
                gap: "4px",
                background: "#e2e8f0",
                padding: "3px",
                borderRadius: "6px",
              }}
            >
              <button
                onClick={() => {
                  setViewMode("list");
                  setCurrentPage(1);
                }}
                style={{
                  padding: "5px 10px",
                  border: "none",
                  borderRadius: "4px",
                  background: viewMode === "list" ? "#fff" : "transparent",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <List size={15} /> Danh sách
              </button>
              <button
                onClick={() => {
                  setViewMode("kanban");
                  setCurrentPage(1);
                }}
                style={{
                  padding: "5px 10px",
                  border: "none",
                  borderRadius: "4px",
                  background: viewMode === "kanban" ? "#fff" : "transparent",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <LayoutGrid size={15} /> Kanban
              </button>
            </div>
          </div>

          {loading ? (
            <div
              style={{
                padding: "40px",
                textAlign: "center",
                background: "#fff",
                borderRadius: "8px",
                border: "1px solid #e2e8f0",
                color: "#64748b",
              }}
            >
              Đang tải danh sách phiếu công việc...
            </div>
          ) : viewMode === "kanban" ? (
            /* Chế độ Kanban */
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7, minmax(220px, 1fr))",
                gap: "12px",
                overflowX: "auto",
                minHeight: "500px",
                paddingBottom: "8px",
              }}
            >
              {columns.map((col) => {
                const colOrders = orders.filter((wo) => wo.status === col.key);
                return (
                  <div
                    key={col.key}
                    style={{
                      background: "#f8fafc",
                      padding: "10px",
                      borderRadius: "8px",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "10px",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: "bold",
                          fontSize: "12px",
                          color: col.color,
                        }}
                      >
                        {col.label}
                      </span>
                      <span
                        style={{
                          background: "#e2e8f0",
                          padding: "2px 8px",
                          borderRadius: "10px",
                          fontSize: "11px",
                          fontWeight: 600,
                        }}
                      >
                        {colOrders.length}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                      }}
                    >
                      {colOrders.map((wo) => (
                        <div
                          key={wo.id}
                          onClick={() => openWorkOrderDetail(wo.id)}
                          style={{
                            background: "#fff",
                            padding: "10px",
                            borderRadius: "6px",
                            border: "1px solid #cbd5e1",
                            boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
                            cursor: "pointer",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: "4px",
                              marginBottom: "4px",
                            }}
                          >
                            <span
                              style={{
                                fontWeight: "bold",
                                color: "#0284c7",
                                fontSize: "11px",
                              }}
                            >
                              {wo.workOrderCode.slice(0, 16)}
                            </span>
                            {renderPriorityBadge(wo.priority)}
                          </div>
                          <p
                            style={{
                              margin: "0 0 6px 0",
                              fontSize: "13px",
                              fontWeight: 500,
                              color: "#0f172a",
                            }}
                          >
                            {wo.title}
                          </p>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>
                            Thiết bị: {wo.asset?.name || "—"}
                          </div>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>
                            KTV:{" "}
                            {wo.assignedTechnician?.fullName ||
                              wo.assignedTechnician?.username ||
                              "Chưa giao"}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Chế độ Danh sách */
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
                    <th style={{ padding: "12px" }}>Mã phiếu</th>
                    <th style={{ padding: "12px" }}>Tiêu đề / Loại</th>
                    <th style={{ padding: "12px" }}>Thiết bị</th>
                    <th style={{ padding: "12px" }}>Ưu tiên</th>
                    <th style={{ padding: "12px" }}>Trạng thái</th>
                    <th style={{ padding: "12px" }}>KTV phụ trách</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        style={{
                          padding: "24px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        Không có phiếu công việc nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    orders.map((wo) => (
                      <tr
                        key={wo.id}
                        onClick={() => openWorkOrderDetail(wo.id)}
                        style={{
                          borderBottom: "1px solid #f1f5f9",
                          fontSize: "13px",
                          cursor: "pointer",
                        }}
                      >
                        <td
                          style={{
                            padding: "12px",
                            fontWeight: "bold",
                            color: "#0284c7",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {wo.workOrderCode.slice(0, 18)}
                        </td>
                        <td style={{ padding: "12px" }}>
                          <div style={{ fontWeight: 500 }}>{wo.title}</div>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>
                            {wo.type} •{" "}
                            {new Date(wo.createdAt).toLocaleDateString("vi-VN")}
                          </div>
                        </td>
                        <td style={{ padding: "12px", color: "#334155" }}>
                          {wo.asset
                            ? `${wo.asset.assetCode} - ${wo.asset.name}`
                            : "—"}
                        </td>
                        <td style={{ padding: "12px" }}>
                          {renderPriorityBadge(wo.priority)}
                        </td>
                        <td style={{ padding: "12px", fontWeight: "bold" }}>
                          {wo.status}
                        </td>
                        <td style={{ padding: "12px", color: "#64748b" }}>
                          {wo.assignedTechnician?.fullName ||
                            wo.assignedTechnician?.username ||
                            "Chưa phân công"}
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
                  Trang {currentPage} / {totalPages || 1} (Tổng {totalOrders}{" "}
                  phiếu)
                </span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => p - 1)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "4px",
                      border: "1px solid #cbd5e1",
                      background: "#fff",
                      cursor: currentPage <= 1 ? "not-allowed" : "pointer",
                    }}
                  >
                    Trước
                  </button>
                  <button
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => p + 1)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "4px",
                      border: "1px solid #cbd5e1",
                      background: "#fff",
                      cursor:
                        currentPage >= totalPages ? "not-allowed" : "pointer",
                    }}
                  >
                    Sau
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        /* TAB YÊU CẦU VẬT TƯ */
        <div
          style={{
            background: "#fff",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
            overflowX: "auto",
          }}
        >
          <div
            style={{
              padding: "14px 16px",
              borderBottom: "1px solid #e2e8f0",
              display: "flex",
              gap: "12px",
              alignItems: "center",
            }}
          >
            <span style={{ fontSize: "13px", fontWeight: 600 }}>
              Lọc trạng thái:
            </span>
            <select
              value={matStatusFilter}
              onChange={(e) => {
                setMatStatusFilter(e.target.value);
                setMatPage(1);
              }}
              style={{
                padding: "6px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                fontSize: "13px",
              }}
            >
              <option value="ALL">Tất cả</option>
              <option value="PENDING">PENDING (Chờ duyệt)</option>
              <option value="APPROVED">APPROVED (Đã xuất kho)</option>
              <option value="REJECTED">REJECTED (Từ chối)</option>
              <option value="CANCELLED">CANCELLED (Đã hủy)</option>
            </select>
          </div>

          {matLoading ? (
            <div style={{ padding: "32px", textAlign: "center" }}>
              Đang tải danh sách yêu cầu vật tư...
            </div>
          ) : (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                textAlign: "left",
                fontSize: "13px",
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
                  <th style={{ padding: "12px" }}>Mã yêu cầu</th>
                  <th style={{ padding: "12px" }}>Phiếu công việc</th>
                  <th style={{ padding: "12px" }}>Ghi chú</th>
                  <th style={{ padding: "12px" }}>Trạng thái</th>
                  <th style={{ padding: "12px" }}>Ngày tạo</th>
                  <th style={{ padding: "12px" }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {matRequests.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      style={{
                        padding: "24px",
                        textAlign: "center",
                        color: "#64748b",
                      }}
                    >
                      Không có yêu cầu vật tư nào.
                    </td>
                  </tr>
                ) : (
                  matRequests.map((mr) => (
                    <tr
                      key={mr.id}
                      style={{ borderBottom: "1px solid #f1f5f9" }}
                    >
                      <td
                        style={{
                          padding: "12px",
                          fontWeight: "bold",
                          color: "#0284c7",
                        }}
                      >
                        MR-{mr.id.slice(0, 8)}
                      </td>
                      <td style={{ padding: "12px" }}>
                        <div style={{ fontWeight: 500 }}>
                          {mr.workOrder?.title || mr.workOrderId}
                        </div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>
                          {mr.workOrder?.workOrderCode?.slice(0, 18)}
                        </div>
                      </td>
                      <td style={{ padding: "12px", color: "#475569" }}>
                        {mr.notes || "—"}
                      </td>
                      <td style={{ padding: "12px", fontWeight: "bold" }}>
                        {mr.status}
                      </td>
                      <td style={{ padding: "12px", color: "#64748b" }}>
                        {new Date(mr.createdAt).toLocaleString("vi-VN")}
                      </td>
                      <td style={{ padding: "12px" }}>
                        <button
                          onClick={() => openMaterialRequestDetail(mr.id)}
                          style={{
                            padding: "5px 10px",
                            background: "#f1f5f9",
                            border: "1px solid #cbd5e1",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "12px",
                            fontWeight: 600,
                          }}
                        >
                          Xem & Xử lý
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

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
              Trang {matPage} / {matTotalPages || 1}
            </span>
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                disabled={matPage <= 1}
                onClick={() => setMatPage((p) => p - 1)}
                style={{ padding: "6px 12px" }}
              >
                Trước
              </button>
              <button
                disabled={matPage >= matTotalPages}
                onClick={() => setMatPage((p) => p + 1)}
                style={{ padding: "6px 12px" }}
              >
                Sau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TẠO PHIẾU MỚI (ADMIN / MAINTENANCE_MANAGER) */}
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
            padding: "16px",
          }}
        >
          <form
            onSubmit={handleCreateWO}
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "10px",
              width: "100%",
              maxWidth: "480px",
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "14px",
              }}
            >
              <h3 style={{ margin: 0 }}>Tạo Phiếu Công Việc Mới</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                style={{
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  marginBottom: "4px",
                  fontWeight: 500,
                }}
              >
                Thiết bị gặp sự cố *
              </label>
              <select
                required
                value={newAssetId}
                onChange={(e) => setNewAssetId(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  borderRadius: "4px",
                  border: "1px solid #cbd5e1",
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

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  marginBottom: "4px",
                  fontWeight: 500,
                }}
              >
                Tiêu đề công việc / sự cố *
              </label>
              <input
                type="text"
                required
                maxLength={255}
                placeholder="VD: Máy nén khí quá nhiệt..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  borderRadius: "4px",
                  border: "1px solid #cbd5e1",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "10px",
                marginBottom: "12px",
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                    fontWeight: 500,
                  }}
                >
                  Loại phiếu *
                </label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as WorkOrderType)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                  }}
                >
                  <option value="CORRECTIVE">CORRECTIVE (Sửa chữa)</option>
                  <option value="EMERGENCY">EMERGENCY (Khẩn cấp)</option>
                  <option value="PREVENTIVE">PREVENTIVE (Định kỳ)</option>
                  <option value="INSPECTION">INSPECTION (Kiểm tra)</option>
                </select>
              </div>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                    fontWeight: 500,
                  }}
                >
                  Mức độ ưu tiên
                </label>
                <select
                  value={newPriority}
                  onChange={(e) =>
                    setNewPriority(e.target.value as WorkOrderPriority)
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                  }}
                >
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
            </div>

            {(newType === "CORRECTIVE" || newType === "EMERGENCY") && (
              <div style={{ marginBottom: "12px" }}>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                    fontWeight: 500,
                  }}
                >
                  Thời điểm phát hiện hỏng (breakdownTime) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={newBreakdownTime}
                  onChange={(e) => setNewBreakdownTime(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "10px",
                marginBottom: "12px",
              }}
            >
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                  }}
                >
                  Ngày bắt đầu dự kiến
                </label>
                <input
                  type="date"
                  value={newScheduledStart}
                  onChange={(e) => setNewScheduledStart(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>
              <div>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                  }}
                >
                  Ngày kết thúc dự kiến
                </label>
                <input
                  type="date"
                  value={newScheduledEnd}
                  onChange={(e) => setNewScheduledEnd(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>
            </div>

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  marginBottom: "4px",
                }}
              >
                Chi phí ước tính (VNĐ)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={newEstimatedCost}
                onChange={(e) => setNewEstimatedCost(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  borderRadius: "4px",
                  border: "1px solid #cbd5e1",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div style={{ marginBottom: "16px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  marginBottom: "4px",
                }}
              >
                Mô tả chi tiết
              </label>
              <textarea
                rows={3}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  borderRadius: "4px",
                  border: "1px solid #cbd5e1",
                  boxSizing: "border-box",
                }}
              />
            </div>

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="submit"
                disabled={creating}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#0284c7",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                {creating ? "Đang tạo..." : "Tạo phiếu"}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                style={{
                  flex: 1,
                  padding: "10px",
                  background: "#e2e8f0",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                }}
              >
                Hủy
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL CHI TIẾT WORK ORDER & THAO TÁC NGHIỆP VỤ */}
      {(selectedWO || detailLoading) && (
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
              borderRadius: "10px",
              width: "100%",
              maxWidth: "640px",
              maxHeight: "90vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            {detailLoading || !selectedWO ? (
              <div style={{ padding: "30px", textAlign: "center" }}>
                Đang tải chi tiết phiếu...
              </div>
            ) : (
              <>
                <button
                  onClick={() => setSelectedWO(null)}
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

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    marginBottom: "4px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: "bold",
                      color: "#0284c7",
                    }}
                  >
                    {selectedWO.workOrderCode}
                  </span>
                  {renderPriorityBadge(selectedWO.priority)}
                  <span
                    style={{
                      fontSize: "11px",
                      fontWeight: "bold",
                      padding: "2px 8px",
                      borderRadius: "4px",
                      background: "#e0f2fe",
                      color: "#0369a1",
                    }}
                  >
                    {selectedWO.status}
                  </span>
                </div>

                <h3 style={{ margin: "4px 0 8px 0" }}>{selectedWO.title}</h3>
                <p
                  style={{
                    margin: "0 0 14px 0",
                    fontSize: "13px",
                    color: "#64748b",
                  }}
                >
                  Thiết bị:{" "}
                  <strong>
                    {selectedWO.asset
                      ? `${selectedWO.asset.assetCode} - ${selectedWO.asset.name}`
                      : selectedWO.assetId}
                  </strong>{" "}
                  • KTV:{" "}
                  <strong>
                    {selectedWO.assignedTechnician?.fullName ||
                      selectedWO.assignedTechnician?.username ||
                      "Chưa phân công"}
                  </strong>
                </p>

                {selectedWO.description && (
                  <div
                    style={{
                      background: "#f8fafc",
                      padding: "10px",
                      borderRadius: "6px",
                      fontSize: "13px",
                      marginBottom: "14px",
                      border: "1px solid #e2e8f0",
                    }}
                  >
                    {selectedWO.description}
                  </div>
                )}

                {/* 1. PHÂN CÔNG KTV (ADMIN / MANAGER với phiếu OPEN / ASSIGNED) */}
                {isManager &&
                  ["OPEN", "ASSIGNED"].includes(selectedWO.status) && (
                    <div
                      style={{
                        background: "#f8fafc",
                        padding: "12px",
                        borderRadius: "8px",
                        marginBottom: "14px",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          fontWeight: "bold",
                          fontSize: "13px",
                          marginBottom: "8px",
                        }}
                      >
                        <UserCheck size={16} color="#0284c7" /> Phân công / Giao
                        lại kỹ thuật viên
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <select
                          value={assignTechId}
                          onChange={(e) => setAssignTechId(e.target.value)}
                          style={{
                            flex: 1,
                            padding: "7px",
                            borderRadius: "4px",
                            border: "1px solid #cbd5e1",
                          }}
                        >
                          <option value="">-- Chọn KTV hoạt động --</option>
                          {technicians.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.fullName || t.username} ({t.username})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={actionLoading || !assignTechId}
                          onClick={handleAssignTechnician}
                          style={{
                            padding: "7px 14px",
                            background: "#0284c7",
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontWeight: "bold",
                            fontSize: "13px",
                          }}
                        >
                          Phân công
                        </button>
                      </div>
                    </div>
                  )}

                {/* 2. HỦY PHIẾU (ADMIN / MANAGER với OPEN / ASSIGNED) */}
                {isManager &&
                  ["OPEN", "ASSIGNED"].includes(selectedWO.status) && (
                    <div
                      style={{
                        background: "#fef2f2",
                        padding: "12px",
                        borderRadius: "8px",
                        marginBottom: "14px",
                        border: "1px solid #fecaca",
                      }}
                    >
                      <div
                        style={{
                          fontWeight: "bold",
                          fontSize: "13px",
                          color: "#b91c1c",
                          marginBottom: "6px",
                        }}
                      >
                        Hủy phiếu công việc
                      </div>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          type="text"
                          placeholder="Nhập lý do hủy phiếu..."
                          value={statusReason}
                          onChange={(e) => setStatusReason(e.target.value)}
                          style={{
                            flex: 1,
                            padding: "7px",
                            borderRadius: "4px",
                            border: "1px solid #fca5a5",
                          }}
                        />
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleChangeStatus("CANCELLED")}
                          style={{
                            padding: "7px 14px",
                            background: "#dc2626",
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontWeight: "bold",
                            fontSize: "13px",
                          }}
                        >
                          Hủy phiếu
                        </button>
                      </div>
                    </div>
                  )}

                {/* 3. ĐIỀU KHIỂN TIẾN ĐỘ CHO KTV */}
                {isTechnician &&
                  ["ASSIGNED", "ON_HOLD", "REWORK_REQUIRED"].includes(
                    selectedWO.status,
                  ) && (
                    <div style={{ marginBottom: "14px" }}>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleChangeStatus("IN_PROGRESS")}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "8px 16px",
                          background: "#16a34a",
                          color: "#fff",
                          border: "none",
                          borderRadius: "6px",
                          cursor: "pointer",
                          fontWeight: "bold",
                          fontSize: "13px",
                        }}
                      >
                        <Play size={15} /> Bắt đầu / Tiếp tục sửa chữa
                      </button>
                    </div>
                  )}

                {isTechnician && selectedWO.status === "IN_PROGRESS" && (
                  <div
                    style={{
                      background: "#fffbeb",
                      padding: "12px",
                      borderRadius: "8px",
                      marginBottom: "14px",
                      border: "1px solid #fde68a",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: "bold",
                        fontSize: "13px",
                        marginBottom: "6px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <Pause size={15} color="#d97706" /> Tạm dừng công việc
                      (ON_HOLD)
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <input
                        type="text"
                        placeholder="Lý do tạm dừng (VD: Chờ vật tư)..."
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        style={{
                          flex: 1,
                          padding: "7px",
                          borderRadius: "4px",
                          border: "1px solid #fcd34d",
                        }}
                      />
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleChangeStatus("ON_HOLD")}
                        style={{
                          padding: "7px 14px",
                          background: "#d97706",
                          color: "#fff",
                          border: "none",
                          borderRadius: "4px",
                          cursor: "pointer",
                          fontWeight: "bold",
                          fontSize: "13px",
                        }}
                      >
                        Tạm dừng
                      </button>
                    </div>
                  </div>
                )}

                {/* 4. KTV GỬI YÊU CẦU VẬT TƯ (IN_PROGRESS / ON_HOLD) */}
                {isTechnician &&
                  ["IN_PROGRESS", "ON_HOLD"].includes(selectedWO.status) && (
                    <div
                      style={{
                        background: "#f0f9ff",
                        padding: "12px",
                        borderRadius: "8px",
                        marginBottom: "14px",
                        border: "1px solid #bae6fd",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <span
                          style={{
                            fontWeight: "bold",
                            fontSize: "13px",
                            color: "#0369a1",
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                          }}
                        >
                          <PackagePlus size={16} /> Yêu cầu xuất vật tư từ kho
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowMatReqForm(!showMatReqForm)}
                          style={{
                            padding: "5px 10px",
                            background: "#0284c7",
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: "pointer",
                            fontSize: "12px",
                            fontWeight: 600,
                          }}
                        >
                          {showMatReqForm ? "Đóng form" : "+ Tạo yêu cầu"}
                        </button>
                      </div>

                      {showMatReqForm && (
                        <form
                          onSubmit={handleCreateMaterialRequest}
                          style={{ marginTop: "10px" }}
                        >
                          {matReqItems.map((item, idx) => (
                            <div
                              key={idx}
                              style={{
                                display: "flex",
                                gap: "8px",
                                marginBottom: "8px",
                              }}
                            >
                              <select
                                required
                                value={item.partId}
                                onChange={(e) => {
                                  const next = [...matReqItems];
                                  next[idx].partId = e.target.value;
                                  setMatReqItems(next);
                                }}
                                style={{
                                  flex: 1,
                                  padding: "6px",
                                  borderRadius: "4px",
                                  border: "1px solid #cbd5e1",
                                }}
                              >
                                <option value="">-- Chọn phụ tùng --</option>
                                {partsList.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.partCode} - {p.name} (Tồn:{" "}
                                    {p.currentStock} {p.unit})
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={1}
                                max={1000000}
                                required
                                value={item.quantity}
                                onChange={(e) => {
                                  const next = [...matReqItems];
                                  next[idx].quantity = Number(e.target.value);
                                  setMatReqItems(next);
                                }}
                                style={{
                                  width: "80px",
                                  padding: "6px",
                                  borderRadius: "4px",
                                  border: "1px solid #cbd5e1",
                                }}
                              />
                              {matReqItems.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMatReqItems(
                                      matReqItems.filter((_, i) => i !== idx),
                                    )
                                  }
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    color: "#dc2626",
                                    cursor: "pointer",
                                  }}
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          ))}
                          <div
                            style={{
                              display: "flex",
                              gap: "8px",
                              marginBottom: "8px",
                            }}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setMatReqItems([
                                  ...matReqItems,
                                  { partId: "", quantity: 1 },
                                ])
                              }
                              style={{
                                fontSize: "12px",
                                padding: "4px 8px",
                                borderRadius: "4px",
                                border: "1px solid #0284c7",
                                background: "#fff",
                                color: "#0284c7",
                                cursor: "pointer",
                              }}
                            >
                              + Thêm dòng vật tư
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="Ghi chú cho thủ kho (tùy chọn)..."
                            value={matReqNotes}
                            onChange={(e) => setMatReqNotes(e.target.value)}
                            style={{
                              width: "100%",
                              padding: "6px",
                              borderRadius: "4px",
                              border: "1px solid #cbd5e1",
                              marginBottom: "8px",
                              boxSizing: "border-box",
                            }}
                          />
                          <button
                            type="submit"
                            disabled={actionLoading}
                            style={{
                              width: "100%",
                              padding: "8px",
                              background: "#0284c7",
                              color: "#fff",
                              border: "none",
                              borderRadius: "4px",
                              cursor: "pointer",
                              fontWeight: "bold",
                            }}
                          >
                            Gửi yêu cầu vật tư
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                {/* 5. FORM HOÀN THÀNH PHIẾU (KTV khi IN_PROGRESS) */}
                {isTechnician && selectedWO.status === "IN_PROGRESS" && (
                  <form
                    onSubmit={handleCompleteWO}
                    style={{
                      background: "#f0fdf4",
                      padding: "12px",
                      borderRadius: "8px",
                      marginBottom: "14px",
                      border: "1px solid #bbf7d0",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: "bold",
                        fontSize: "13px",
                        color: "#15803d",
                        marginBottom: "8px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <CheckCircle2 size={16} /> Báo cáo hoàn thành sửa chữa
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={255}
                      placeholder="Nguyên nhân hư hỏng (rootCause) *"
                      value={rootCause}
                      onChange={(e) => setRootCause(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "7px",
                        borderRadius: "4px",
                        border: "1px solid #86efac",
                        marginBottom: "8px",
                        boxSizing: "border-box",
                      }}
                    />
                    <textarea
                      required
                      rows={2}
                      placeholder="Biện pháp khắc phục (solution) *"
                      value={solution}
                      onChange={(e) => setSolution(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "7px",
                        borderRadius: "4px",
                        border: "1px solid #86efac",
                        marginBottom: "8px",
                        boxSizing: "border-box",
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Ghi chú hoàn thành (tùy chọn)"
                      value={completionNotes}
                      onChange={(e) => setCompletionNotes(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "7px",
                        borderRadius: "4px",
                        border: "1px solid #86efac",
                        marginBottom: "8px",
                        boxSizing: "border-box",
                      }}
                    />
                    <button
                      type="submit"
                      disabled={actionLoading}
                      style={{
                        width: "100%",
                        padding: "9px",
                        background: "#16a34a",
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                        fontWeight: "bold",
                      }}
                    >
                      Xác nhận hoàn thành (COMPLETED)
                    </button>
                  </form>
                )}

                {/* 6. NGHIỆM THU PHIẾU (ADMIN / MANAGER khi COMPLETED) */}
                {isManager && selectedWO.status === "COMPLETED" && (
                  <form
                    onSubmit={handleVerifyWO}
                    style={{
                      background: "#eff6ff",
                      padding: "12px",
                      borderRadius: "8px",
                      marginBottom: "14px",
                      border: "1px solid #bfdbfe",
                    }}
                  >
                    <div
                      style={{
                        fontWeight: "bold",
                        fontSize: "13px",
                        color: "#1d4ed8",
                        marginBottom: "8px",
                      }}
                    >
                      Nghiệm thu kết quả bảo trì
                    </div>
                    <div
                      style={{
                        fontSize: "12px",
                        marginBottom: "8px",
                        color: "#334155",
                      }}
                    >
                      <div>
                        <strong>Nguyên nhân:</strong>{" "}
                        {selectedWO.rootCause || "—"}
                      </div>
                      <div>
                        <strong>Giải pháp:</strong> {selectedWO.solution || "—"}
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: "12px",
                        marginBottom: "8px",
                        fontSize: "13px",
                      }}
                    >
                      <label>
                        <input
                          type="radio"
                          checked={verifyDecision === "ACCEPT"}
                          onChange={() => setVerifyDecision("ACCEPT")}
                        />{" "}
                        Nghiệm thu đạt (CLOSED)
                      </label>
                      <label>
                        <input
                          type="radio"
                          checked={verifyDecision === "REJECT"}
                          onChange={() => setVerifyDecision("REJECT")}
                        />{" "}
                        Trả sửa lại (REWORK_REQUIRED)
                      </label>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Ghi chú nghiệm thu bắt buộc..."
                      value={verifyNotes}
                      onChange={(e) => setVerifyNotes(e.target.value)}
                      style={{
                        width: "100%",
                        padding: "7px",
                        borderRadius: "4px",
                        border: "1px solid #93c5fd",
                        marginBottom: "8px",
                        boxSizing: "border-box",
                      }}
                    />
                    <button
                      type="submit"
                      disabled={actionLoading}
                      style={{
                        width: "100%",
                        padding: "9px",
                        background:
                          verifyDecision === "ACCEPT" ? "#16a34a" : "#dc2626",
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: "pointer",
                        fontWeight: "bold",
                      }}
                    >
                      {verifyDecision === "ACCEPT"
                        ? "Xác nhận nghiệm thu & Đóng phiếu"
                        : "Trả phiếu yêu cầu làm lại"}
                    </button>
                  </form>
                )}

                {/* 7. PHỤ TÙNG ĐÃ XUẤT SỬ DỤNG */}
                <div style={{ marginBottom: "16px" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      fontWeight: "bold",
                      fontSize: "13px",
                      marginBottom: "8px",
                    }}
                  >
                    <Wrench size={15} color="#d97706" /> Phụ tùng vật tư đã cấp
                    cho phiếu
                  </div>
                  {selectedWO.parts && selectedWO.parts.length > 0 ? (
                    <table
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "12px",
                        border: "1px solid #e2e8f0",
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
                          <th style={{ padding: "7px" }}>Mã PT</th>
                          <th style={{ padding: "7px" }}>Tên phụ tùng</th>
                          <th style={{ padding: "7px" }}>SL</th>
                          <th style={{ padding: "7px" }}>Đơn giá</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedWO.parts.map((p) => (
                          <tr
                            key={p.id}
                            style={{ borderBottom: "1px solid #f1f5f9" }}
                          >
                            <td style={{ padding: "7px", fontWeight: "bold" }}>
                              {p.part?.partCode || "—"}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {p.part?.name || "—"}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {p.quantityUsed} {p.part?.unit || ""}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {Number(p.unitPrice).toLocaleString("vi-VN")} đ
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p
                      style={{
                        margin: 0,
                        fontSize: "12px",
                        color: "#64748b",
                        fontStyle: "italic",
                      }}
                    >
                      Chưa ghi nhận vật tư xuất kho cho phiếu này.
                    </p>
                  )}
                </div>

                {/* 8. LỊCH SỬ TRẠNG THÁI */}
                {selectedWO.statusHistory &&
                  selectedWO.statusHistory.length > 0 && (
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          fontWeight: "bold",
                          fontSize: "13px",
                          marginBottom: "8px",
                        }}
                      >
                        <History size={15} color="#475569" /> Lịch sử trạng thái
                      </div>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px",
                          fontSize: "12px",
                        }}
                      >
                        {selectedWO.statusHistory.map((h) => (
                          <div
                            key={h.id}
                            style={{
                              background: "#f8fafc",
                              padding: "6px 10px",
                              borderRadius: "4px",
                              border: "1px solid #e2e8f0",
                            }}
                          >
                            <strong>
                              {h.fromStatus ? `${h.fromStatus} → ` : ""}
                              {h.toStatus}
                            </strong>{" "}
                            •{" "}
                            {h.performedBy?.fullName ||
                              h.performedBy?.username ||
                              "System"}{" "}
                            • {new Date(h.createdAt).toLocaleString("vi-VN")}
                            {h.reason && (
                              <div style={{ color: "#475569" }}>
                                Ghi chú: {h.reason}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL CHI TIẾT & DUYỆT YÊU CẦU VẬT TƯ */}
      {selectedMatReq && (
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
              borderRadius: "10px",
              width: "100%",
              maxWidth: "520px",
              position: "relative",
            }}
          >
            <button
              onClick={() => setSelectedMatReq(null)}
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

            <h3 style={{ marginTop: 0 }}>
              Chi tiết yêu cầu vật tư • {selectedMatReq.status}
            </h3>
            {selectedMatReq.notes && (
              <p style={{ fontSize: "13px", color: "#475569" }}>
                Ghi chú KTV: {selectedMatReq.notes}
              </p>
            )}

            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "13px",
                border: "1px solid #e2e8f0",
                marginBottom: "14px",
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
                  <th style={{ padding: "8px" }}>Mã PT</th>
                  <th style={{ padding: "8px" }}>Tên phụ tùng</th>
                  <th style={{ padding: "8px" }}>SL xin</th>
                  <th style={{ padding: "8px" }}>Tồn kho</th>
                </tr>
              </thead>
              <tbody>
                {(selectedMatReq.items ?? []).map((item) => (
                  <tr
                    key={item.id}
                    style={{ borderBottom: "1px solid #f1f5f9" }}
                  >
                    <td style={{ padding: "8px", fontWeight: "bold" }}>
                      {item.part?.partCode || item.partId}
                    </td>
                    <td style={{ padding: "8px" }}>{item.part?.name || "—"}</td>
                    <td style={{ padding: "8px", fontWeight: "bold" }}>
                      {item.quantity} {item.part?.unit || ""}
                    </td>
                    <td style={{ padding: "8px" }}>
                      {item.part?.currentStock ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selectedMatReq.status === "PENDING" &&
              (canApproveMaterial || isTechnician) && (
                <div>
                  <input
                    type="text"
                    placeholder="Lý do (bắt buộc nếu từ chối hoặc hủy)..."
                    value={matActionReason}
                    onChange={(e) => setMatActionReason(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px",
                      borderRadius: "4px",
                      border: "1px solid #cbd5e1",
                      marginBottom: "10px",
                      boxSizing: "border-box",
                    }}
                  />
                  <div style={{ display: "flex", gap: "8px" }}>
                    {canApproveMaterial && (
                      <>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() =>
                            handleResolveMaterialRequest("approve")
                          }
                          style={{
                            flex: 1,
                            padding: "9px",
                            background: "#16a34a",
                            color: "#fff",
                            border: "none",
                            borderRadius: "6px",
                            cursor: "pointer",
                            fontWeight: "bold",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "4px",
                          }}
                        >
                          <CheckCircle2 size={16} /> Duyệt & Xuất kho
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleResolveMaterialRequest("reject")}
                          style={{
                            flex: 1,
                            padding: "9px",
                            background: "#dc2626",
                            color: "#fff",
                            border: "none",
                            borderRadius: "6px",
                            cursor: "pointer",
                            fontWeight: "bold",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "4px",
                          }}
                        >
                          <XCircle size={16} /> Từ chối
                        </button>
                      </>
                    )}
                    {isTechnician && (
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleResolveMaterialRequest("cancel")}
                        style={{
                          flex: 1,
                          padding: "9px",
                          background: "#64748b",
                          color: "#fff",
                          border: "none",
                          borderRadius: "6px",
                          cursor: "pointer",
                          fontWeight: "bold",
                        }}
                      >
                        Hủy yêu cầu của tôi
                      </button>
                    )}
                  </div>
                </div>
              )}
          </div>
        </div>
      )}
    </div>
  );
}
