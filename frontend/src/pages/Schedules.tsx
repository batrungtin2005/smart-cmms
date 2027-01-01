import { useCallback, useEffect, useState } from "react";
import {
  Calendar as CalendarIcon,
  Clock,
  AlertTriangle,
  Plus,
  List,
  Search,
  Gauge,
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  X,
  Power,
  Edit3,
  Eye,
  AlertCircle,
} from "lucide-react";
import apiClient from "../services/api-client";

function getApiErrorMessage(err: unknown): string {
  const error = err as {
    response?: {
      data?: {
        message?: string | string[] | { message?: string; errors?: unknown[] };
      };
    };
    message?: string;
  };
  const raw = error?.response?.data?.message;
  if (Array.isArray(raw)) return raw.join(", ");
  if (typeof raw === "string" && raw.trim()) return raw;
  if (
    raw &&
    typeof raw === "object" &&
    "message" in raw &&
    typeof raw.message === "string"
  ) {
    return raw.message;
  }
  return error?.message || "Đã xảy ra lỗi khi kết nối máy chủ.";
}

type ScheduleType = "TIME_BASED" | "USAGE_BASED" | "CONDITION_BASED";
type WorkOrderPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

interface AssetOption {
  id: string;
  assetCode: string;
  name: string;
  status?: string;
  operatingHours?: number | string;
}

interface ScheduleEvaluation {
  due: boolean;
  state: string;
  conditionState?: string;
  blockingWorkOrderId?: string | null;
  latestReading?: {
    id: string;
    parameter: string;
    value: string | number;
    unit?: string;
    measuredAt: string;
  } | null;
}

interface MaintenanceScheduleItem {
  id: string;
  scheduleCode: string;
  assetId: string;
  asset?: AssetOption;
  title: string;
  description?: string | null;
  scheduleType: ScheduleType;
  priority: WorkOrderPriority;
  isActive: boolean;
  revision: number;
  intervalDays?: number | null;
  nextDueDate?: string | null;
  intervalHours?: number | string | null;
  nextDueHours?: number | string | null;
  conditionParameter?: "TEMPERATURE" | "VIBRATION" | null;
  conditionThreshold?: number | string | null;
  conditionOperator?: ">" | ">=" | null;
  maxReadingAgeMinutes?: number | null;
  cooldownMinutes?: number | null;
  measurementLocation?: string | null;
  advanceNoticeDays: number;
  evaluation?: ScheduleEvaluation;
}

interface ReadingImportRow {
  row: number;
  assetCode: string;
  measuredAt: string;
  operatingHours?: number;
  temperature?: number;
  vibration?: number;
  notes?: string;
}

interface ReadingImportError {
  row: number;
  column: string;
  message: string;
}

interface ReadingImportBatch {
  id: string;
  filename: string;
  status: "PREVIEW" | "CONFIRMED";
  evaluationStatus?: string | null;
  evaluationError?: string | null;
  rows: ReadingImportRow[];
  errors: ReadingImportError[];
  expiresAt?: string;
  confirmedAt?: string | null;
}

interface AssetReadingRecord {
  id: string;
  parameter: string;
  value: string | number;
  unit?: string;
  measuredAt: string;
  isCurrentVersion: boolean;
  submission?: {
    source: string;
    notes?: string | null;
  };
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
        typeof payload?.role === "string" ? payload?.role : payload?.role?.name;
      if (roleName) return String(roleName).toUpperCase();
    }
  } catch {
    // ignore
  }
  return "ADMIN";
}

function toLocalDatetimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function Schedules() {
  const userRole = getCurrentUserRole();
  const isManager = userRole === "ADMIN" || userRole === "MAINTENANCE_MANAGER";
  const isTechnician = userRole === "TECHNICIAN";

  // Danh sách lịch & phân trang
  const [schedules, setSchedules] = useState<MaintenanceScheduleItem[]>([]);
  const [totalSchedules, setTotalSchedules] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // Bộ lọc
  const [dueOnly, setDueOnly] = useState(false);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [stateFilter, setStateFilter] = useState<string>("ALL");
  const [activeFilter, setActiveFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });

  // Danh sách thiết bị cho dropdown
  const [assetsList, setAssetsList] = useState<AssetOption[]>([]);

  // Thông báo
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Modal Tạo / Sửa Lịch PM
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingSchedule, setEditingSchedule] =
    useState<MaintenanceScheduleItem | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const [formAssetId, setFormAssetId] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formType, setFormType] = useState<ScheduleType>("TIME_BASED");
  const [formPriority, setFormPriority] = useState<WorkOrderPriority>("MEDIUM");
  const [formAdvanceDays, setFormAdvanceDays] = useState("3");
  // TIME_BASED
  const [formIntervalDays, setFormIntervalDays] = useState("30");
  const [formNextDueDate, setFormNextDueDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  // USAGE_BASED
  const [formIntervalHours, setFormIntervalHours] = useState("500");
  const [formNextDueHours, setFormNextDueHours] = useState("500");
  // CONDITION_BASED
  const [formCondParam, setFormCondParam] = useState<
    "TEMPERATURE" | "VIBRATION"
  >("TEMPERATURE");
  const [formCondOperator, setFormCondOperator] = useState<">" | ">=">(">");
  const [formCondThreshold, setFormCondThreshold] = useState("85");
  const [formMaxAgeMinutes, setFormMaxAgeMinutes] = useState("60");
  const [formCooldownMinutes, setFormCooldownMinutes] = useState("240");
  const [formLocation, setFormLocation] = useState("Vỏ động cơ chính");

  // Modal Chi tiết lịch
  const [detailSchedule, setDetailSchedule] =
    useState<MaintenanceScheduleItem | null>(null);

  // Modal Nhập chỉ số thủ công (POST /api/v1/readings)
  const [showReadingModal, setShowReadingModal] = useState(false);
  const [readingAssetId, setReadingAssetId] = useState("");
  const [readingParam, setReadingParam] = useState<
    "OPERATING_HOURS" | "TEMPERATURE" | "VIBRATION"
  >("OPERATING_HOURS");
  const [readingValue, setReadingValue] = useState("");
  const [readingMeasuredAt, setReadingMeasuredAt] = useState(() =>
    toLocalDatetimeInputValue(),
  );
  const [readingNotes, setReadingNotes] = useState("");
  const [submittingReading, setSubmittingReading] = useState(false);
  const [recentReadings, setRecentReadings] = useState<AssetReadingRecord[]>(
    [],
  );

  // Modal Import Excel (POST /api/v1/reading-imports/preview & /:id/confirm)
  const [showImportModal, setShowImportModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewBatch, setPreviewBatch] = useState<ReadingImportBatch | null>(
    null,
  );
  const [uploadingExcel, setUploadingExcel] = useState(false);
  const [confirmingExcel, setConfirmingExcel] = useState(false);

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setErrorMsg("");
    setTimeout(() => setSuccessMsg(""), 4500);
  };

  const fetchAssets = useCallback(async () => {
    try {
      const res: any = await apiClient.get("/assets", {
        params: { page: 1, limit: 100 },
      });
      const list =
        res?.data?.items ??
        res?.items ??
        (Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : []);
      if (Array.isArray(list)) {
        setAssetsList(list);
        if (list.length > 0) {
          setFormAssetId((prev) => prev || list[0].id);
          setReadingAssetId((prev) => prev || list[0].id);
        }
      }
    } catch {
      // ignore if restricted
    }
  }, []);

  const fetchSchedules = useCallback(async () => {
    if (!isManager) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const endpoint = dueOnly ? "/schedules/due" : "/schedules";
      const params: Record<string, string | number> = {
        page: viewMode === "calendar" ? 1 : page,
        limit: viewMode === "calendar" ? 100 : 20,
      };
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (filterType !== "ALL") params.scheduleType = filterType;
      if (!dueOnly && stateFilter !== "ALL") params.state = stateFilter;
      if (activeFilter !== "ALL") params.active = activeFilter;

      const res: any = await apiClient.get(endpoint, { params });
      const payload = res?.items ? res : (res?.data ?? res);
      setSchedules(payload?.items ?? []);
      setTotalSchedules(payload?.meta?.total ?? 0);
      setTotalPages(payload?.meta?.totalPages ?? 1);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    isManager,
    dueOnly,
    viewMode,
    page,
    searchTerm,
    filterType,
    stateFilter,
    activeFilter,
  ]);

  useEffect(() => {
    fetchAssets();
  }, [fetchAssets]);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const fetchAssetReadings = useCallback(async (assetId: string) => {
    if (!assetId) return;
    try {
      const res: any = await apiClient.get(`/assets/${assetId}/readings`, {
        params: { page: 1, limit: 5 },
      });
      const payload = res?.items ? res : (res?.data ?? res);
      setRecentReadings(payload?.items ?? []);
    } catch {
      setRecentReadings([]);
    }
  }, []);

  useEffect(() => {
    if (showReadingModal && readingAssetId) {
      fetchAssetReadings(readingAssetId);
    }
  }, [showReadingModal, readingAssetId, fetchAssetReadings]);

  const openCreateScheduleModal = () => {
    setEditingSchedule(null);
    setFormTitle("");
    setFormDescription("");
    setFormType("TIME_BASED");
    setFormPriority("MEDIUM");
    setFormAdvanceDays("3");
    setFormIntervalDays("30");
    setFormNextDueDate(new Date().toISOString().slice(0, 10));
    setFormIntervalHours("500");
    setFormNextDueHours("500");
    setFormCondParam("TEMPERATURE");
    setFormCondOperator(">");
    setFormCondThreshold("85");
    setFormMaxAgeMinutes("60");
    setFormCooldownMinutes("240");
    setFormLocation("Vỏ động cơ chính");
    setShowScheduleModal(true);
  };

  const openEditScheduleModal = (item: MaintenanceScheduleItem) => {
    setEditingSchedule(item);
    setFormAssetId(item.assetId);
    setFormTitle(item.title);
    setFormDescription(item.description ?? "");
    setFormType(item.scheduleType);
    setFormPriority(item.priority);
    setFormAdvanceDays(String(item.advanceNoticeDays ?? 3));
    setFormIntervalDays(String(item.intervalDays ?? 30));
    setFormNextDueDate(
      item.nextDueDate
        ? String(item.nextDueDate).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    );
    setFormIntervalHours(String(item.intervalHours ?? 500));
    setFormNextDueHours(String(item.nextDueHours ?? 500));
    setFormCondParam(item.conditionParameter ?? "TEMPERATURE");
    setFormCondOperator(item.conditionOperator ?? ">");
    setFormCondThreshold(String(item.conditionThreshold ?? 85));
    setFormMaxAgeMinutes(String(item.maxReadingAgeMinutes ?? 60));
    setFormCooldownMinutes(String(item.cooldownMinutes ?? 240));
    setFormLocation(item.measurementLocation ?? "");
    setShowScheduleModal(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formAssetId) {
      setErrorMsg("Vui lòng chọn thiết bị áp dụng.");
      return;
    }
    setSavingSchedule(true);
    setErrorMsg("");
    try {
      const body: Record<string, unknown> = {
        assetId: formAssetId,
        title: formTitle.trim(),
        scheduleType: formType,
        priority: formPriority,
        advanceNoticeDays: Number(formAdvanceDays) || 0,
      };
      if (formDescription.trim()) body.description = formDescription.trim();

      if (formType === "TIME_BASED") {
        body.intervalDays = Number(formIntervalDays);
        body.nextDueDate = formNextDueDate;
      } else if (formType === "USAGE_BASED") {
        body.intervalHours = Number(formIntervalHours);
        body.nextDueHours = Number(formNextDueHours);
      } else if (formType === "CONDITION_BASED") {
        body.conditionParameter = formCondParam;
        body.conditionOperator = formCondOperator;
        body.conditionThreshold = Number(formCondThreshold);
        body.maxReadingAgeMinutes = Number(formMaxAgeMinutes);
        body.cooldownMinutes = Number(formCooldownMinutes);
        body.measurementLocation = formLocation.trim();
      }

      if (editingSchedule) {
        body.expectedRevision = editingSchedule.revision;
        await apiClient.patch(`/schedules/${editingSchedule.id}`, body);
        notifySuccess("Đã cập nhật cấu hình lịch bảo dưỡng.");
      } else {
        await apiClient.post("/schedules", body);
        notifySuccess("Đã tạo lịch bảo dưỡng mới thành công.");
      }

      setShowScheduleModal(false);
      fetchSchedules();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleToggleActivation = async (item: MaintenanceScheduleItem) => {
    try {
      await apiClient.patch(`/schedules/${item.id}/activation`, {
        isActive: !item.isActive,
        expectedRevision: item.revision,
      });
      notifySuccess(
        !item.isActive
          ? `Đã kích hoạt lịch ${item.scheduleCode.slice(0, 12)}.`
          : `Đã tạm tắt lịch ${item.scheduleCode.slice(0, 12)}.`,
      );
      fetchSchedules();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  const handleViewDetail = async (id: string) => {
    try {
      const res: any = await apiClient.get(`/schedules/${id}`);
      setDetailSchedule(res?.id ? res : (res?.data ?? res));
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  const handleSubmitManualReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readingAssetId) {
      setErrorMsg("Vui lòng chọn thiết bị.");
      return;
    }
    const numVal = Number(readingValue);
    if (Number.isNaN(numVal)) {
      setErrorMsg("Giá trị số đo không hợp lệ.");
      return;
    }
    setSubmittingReading(true);
    setErrorMsg("");
    try {
      const measuredAtIso = new Date(readingMeasuredAt).toISOString();
      const body: Record<string, unknown> = {
        assetId: readingAssetId,
        measuredAt: measuredAtIso,
        parameter: readingParam,
        value: numVal,
      };
      if (readingNotes.trim()) body.notes = readingNotes.trim();

      const res: any = await apiClient.post("/readings", body);
      const result = res?.evaluationStatus ? res : (res?.data ?? res);
      setReadingValue("");
      setReadingNotes("");
      notifySuccess(
        `Đã lưu chỉ số thành công (Đánh giá lịch: ${result?.evaluationStatus ?? "SUCCEEDED"}).`,
      );
      fetchAssetReadings(readingAssetId);
      if (isManager) fetchSchedules();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setSubmittingReading(false);
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      const res: any = await apiClient.get("/reading-imports/template", {
        responseType: "blob",
      });
      const blobData = res instanceof Blob ? res : (res?.data ?? res);
      const blob = new Blob([blobData], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "cmms-readings-v1.xlsx";
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    }
  };

  const handlePreviewExcel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg("Vui lòng chọn file Excel (.xlsx) để xem trước.");
      return;
    }
    setUploadingExcel(true);
    setErrorMsg("");
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      const res: any = await apiClient.post(
        "/reading-imports/preview",
        formData,
        {
          headers: { "Content-Type": "multipart/form-data" },
        },
      );
      const batch: ReadingImportBatch = res?.id ? res : (res?.data ?? res);
      setPreviewBatch(batch);
      if (batch.errors?.length > 0) {
        setErrorMsg(
          `File có ${batch.errors.length} lỗi dữ liệu. Vui lòng kiểm tra bảng bên dưới trước khi xác nhận.`,
        );
      } else {
        notifySuccess(
          `Đã phân tích ${batch.rows?.length ?? 0} dòng hợp lệ. Sẵn sàng xác nhận lưu!`,
        );
      }
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setUploadingExcel(false);
    }
  };

  const handleConfirmExcel = async () => {
    if (!previewBatch) return;
    setConfirmingExcel(true);
    setErrorMsg("");
    try {
      const res: any = await apiClient.post(
        `/reading-imports/${previewBatch.id}/confirm`,
      );
      const confirmed: ReadingImportBatch = res?.id ? res : (res?.data ?? res);
      setPreviewBatch(confirmed);
      notifySuccess(
        `Đã import thành công ${confirmed.rows?.length ?? 0} dòng chỉ số và kích hoạt đánh giá lịch PM!`,
      );
      fetchSchedules();
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err));
    } finally {
      setConfirmingExcel(false);
    }
  };

  const renderEvaluationBadge = (evalObj?: ScheduleEvaluation) => {
    if (!evalObj) return <span style={{ color: "#64748b" }}>—</span>;
    const state = evalObj.state;
    const isDanger =
      state === "OVERDUE" ||
      state === "THRESHOLD_EXCEEDED" ||
      state === "ASSET_UNAVAILABLE";
    const isDue = state === "DUE" || state === "UPCOMING";
    const isWarn =
      state === "NO_READING" ||
      state === "STALE_READING" ||
      state === "WORK_ORDER_OPEN";

    const bg = isDanger
      ? "#fee2e2"
      : isDue
        ? "#fef3c7"
        : isWarn
          ? "#f3e8ff"
          : "#dcfce7";
    const color = isDanger
      ? "#b91c1c"
      : isDue
        ? "#b45309"
        : isWarn
          ? "#7e22ce"
          : "#15803d";

    return (
      <span
        style={{
          padding: "3px 8px",
          borderRadius: "4px",
          fontSize: "11px",
          fontWeight: 700,
          background: bg,
          color,
          display: "inline-block",
        }}
      >
        {state}
      </span>
    );
  };

  const renderRuleSummary = (item: MaintenanceScheduleItem) => {
    if (item.scheduleType === "TIME_BASED") {
      return `Mỗi ${item.intervalDays ?? "?"} ngày • Hạn kế: ${item.nextDueDate ? String(item.nextDueDate).slice(0, 10) : "—"}`;
    }
    if (item.scheduleType === "USAGE_BASED") {
      const latest = item.evaluation?.latestReading?.value;
      return `Mỗi ${item.intervalHours ?? "?"}h • Mốc kế: ${item.nextDueHours ?? "?"}h${latest !== undefined ? ` (Hiện tại: ${latest}h)` : ""}`;
    }
    const latestCond = item.evaluation?.latestReading?.value;
    return `${item.conditionParameter} ${item.conditionOperator} ${item.conditionThreshold} tại "${item.measurementLocation || "—"}"${latestCond !== undefined ? ` (Đo: ${latestCond})` : ""}`;
  };

  const [calYear, calMon] = calendarMonth.split("-").map(Number);
  const daysInMonth =
    calYear && calMon ? new Date(calYear, calMon, 0).getDate() : 30;

  return (
    <div>
      {/* Header */}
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
            Lịch bảo dưỡng định kỳ & Chỉ số vận hành (PM)
          </h2>
          <p
            style={{ margin: "4px 0 0 0", color: "#64748b", fontSize: "14px" }}
          >
            Quản lý lịch bảo dưỡng theo thời gian, giờ chạy, cảm biến & ghi nhận
            số đo thiết bị
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {(isManager || isTechnician) && (
            <button
              onClick={() => {
                setShowReadingModal(true);
                setErrorMsg("");
              }}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "8px 14px",
                background: "#0f766e",
                color: "#fff",
                border: "none",
                borderRadius: "6px",
                cursor: "pointer",
                fontWeight: "bold",
                fontSize: "13px",
              }}
            >
              <Gauge size={16} /> Nhập chỉ số (Readings)
            </button>
          )}

          {isManager && (
            <>
              <button
                onClick={() => {
                  setPreviewBatch(null);
                  setSelectedFile(null);
                  setShowImportModal(true);
                  setErrorMsg("");
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 14px",
                  background: "#4338ca",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                <FileSpreadsheet size={16} /> Import Excel
              </button>

              <button
                onClick={openCreateScheduleModal}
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
                <Plus size={16} /> Tạo lịch PM
              </button>
            </>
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

      {!isManager ? (
        <div
          style={{
            background: "#fff",
            padding: "24px",
            borderRadius: "8px",
            border: "1px solid #e2e8f0",
            color: "#475569",
          }}
        >
          <h3 style={{ marginTop: 0, color: "#0f172a" }}>
            Ghi nhận chỉ số vận hành thiết bị
          </h3>
          <p style={{ fontSize: "14px" }}>
            Tài khoản <strong>{userRole}</strong> có thể bấm nút{" "}
            <strong>"Nhập chỉ số (Readings)"</strong> ở góc trên để cập nhật số
            giờ chạy máy, nhiệt độ hoặc độ rung cho thiết bị đang được phân công
            sửa chữa.
          </p>
        </div>
      ) : (
        <>
          {/* Card 3 kiểu lịch */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: "14px",
              marginBottom: "18px",
            }}
          >
            <div
              onClick={() => {
                setFilterType(
                  filterType === "TIME_BASED" ? "ALL" : "TIME_BASED",
                );
                setPage(1);
              }}
              style={{
                background: "#fff",
                padding: "14px",
                borderRadius: "8px",
                border:
                  filterType === "TIME_BASED"
                    ? "2px solid #0284c7"
                    : "1px solid #e2e8f0",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  color: "#0284c7",
                  fontWeight: "bold",
                  marginBottom: "4px",
                  fontSize: "14px",
                }}
              >
                <CalendarIcon size={18} /> 1. Theo thời gian (TIME_BASED)
              </div>
              <p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
                Kích hoạt định kỳ theo số ngày (intervalDays & nextDueDate)
              </p>
            </div>

            <div
              onClick={() => {
                setFilterType(
                  filterType === "USAGE_BASED" ? "ALL" : "USAGE_BASED",
                );
                setPage(1);
              }}
              style={{
                background: "#fff",
                padding: "14px",
                borderRadius: "8px",
                border:
                  filterType === "USAGE_BASED"
                    ? "2px solid #d97706"
                    : "1px solid #e2e8f0",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  color: "#d97706",
                  fontWeight: "bold",
                  marginBottom: "4px",
                  fontSize: "14px",
                }}
              >
                <Clock size={18} /> 2. Theo giờ chạy (USAGE_BASED)
              </div>
              <p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
                Kích hoạt khi giờ vận hành chạm mốc (OPERATING_HOURS)
              </p>
            </div>

            <div
              onClick={() => {
                setFilterType(
                  filterType === "CONDITION_BASED" ? "ALL" : "CONDITION_BASED",
                );
                setPage(1);
              }}
              style={{
                background: "#fff",
                padding: "14px",
                borderRadius: "8px",
                border:
                  filterType === "CONDITION_BASED"
                    ? "2px solid #dc2626"
                    : "1px solid #e2e8f0",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  color: "#dc2626",
                  fontWeight: "bold",
                  marginBottom: "4px",
                  fontSize: "14px",
                }}
              >
                <AlertTriangle size={18} /> 3. Theo ngưỡng (CONDITION_BASED)
              </div>
              <p style={{ margin: 0, fontSize: "12px", color: "#64748b" }}>
                Báo động khi TEMPERATURE / VIBRATION vượt ngưỡng cho phép
              </p>
            </div>
          </div>

          {/* Thanh công cụ lọc & chuyển chế độ */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              marginBottom: "16px",
              background: "#fff",
              padding: "12px 14px",
              borderRadius: "8px",
              border: "1px solid #e2e8f0",
              alignItems: "center",
            }}
          >
            <div
              style={{
                display: "flex",
                background: "#e2e8f0",
                padding: "3px",
                borderRadius: "6px",
              }}
            >
              <button
                onClick={() => {
                  setDueOnly(false);
                  setPage(1);
                }}
                style={{
                  padding: "5px 10px",
                  border: "none",
                  borderRadius: "4px",
                  background: !dueOnly ? "#fff" : "transparent",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "12px",
                }}
              >
                Tất cả lịch ({!dueOnly ? totalSchedules : "—"})
              </button>
              <button
                onClick={() => {
                  setDueOnly(true);
                  setPage(1);
                }}
                style={{
                  padding: "5px 10px",
                  border: "none",
                  borderRadius: "4px",
                  background: dueOnly ? "#fff" : "transparent",
                  color: dueOnly ? "#b45309" : "#0f172a",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "12px",
                }}
              >
                Đến hạn / Sắp hạn (/due)
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                background: "#f8fafc",
                padding: "6px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                flex: 1,
                minWidth: "190px",
              }}
            >
              <Search size={15} color="#64748b" />
              <input
                type="text"
                placeholder="Tìm mã lịch, tiêu đề, mã/tên thiết bị..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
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

            {!dueOnly && (
              <select
                value={stateFilter}
                onChange={(e) => {
                  setStateFilter(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: "#f8fafc",
                  fontSize: "13px",
                }}
              >
                <option value="ALL">Tất cả trạng thái đánh giá</option>
                <option value="DUE">DUE (Đến hạn)</option>
                <option value="OVERDUE">OVERDUE (Quá hạn)</option>
                <option value="UPCOMING">UPCOMING (Sắp đến hạn)</option>
                <option value="THRESHOLD_EXCEEDED">THRESHOLD_EXCEEDED</option>
                <option value="WORK_ORDER_OPEN">WORK_ORDER_OPEN</option>
                <option value="NOT_DUE">NOT_DUE</option>
                <option value="NO_READING">NO_READING</option>
                <option value="STALE_READING">STALE_READING</option>
                <option value="DISABLED">DISABLED</option>
              </select>
            )}

            <select
              value={activeFilter}
              onChange={(e) => {
                setActiveFilter(e.target.value);
                setPage(1);
              }}
              style={{
                padding: "6px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: "#f8fafc",
                fontSize: "13px",
              }}
            >
              <option value="ALL">Bật & Tắt</option>
              <option value="true">Đang bật (Active)</option>
              <option value="false">Đã tắt (Inactive)</option>
            </select>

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
                onClick={() => setViewMode("list")}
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
                <List size={14} /> Danh sách
              </button>
              <button
                onClick={() => setViewMode("calendar")}
                style={{
                  padding: "5px 10px",
                  border: "none",
                  borderRadius: "4px",
                  background: viewMode === "calendar" ? "#fff" : "transparent",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "12px",
                  display: "flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <CalendarIcon size={14} /> Lịch tháng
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
              Đang tải danh sách lịch bảo dưỡng...
            </div>
          ) : viewMode === "list" ? (
            /* BẢNG DANH SÁCH */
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
                    <th style={{ padding: "12px" }}>Mã lịch</th>
                    <th style={{ padding: "12px" }}>Tiêu đề & Thiết bị</th>
                    <th style={{ padding: "12px" }}>Loại lịch</th>
                    <th style={{ padding: "12px" }}>Cấu hình kích hoạt</th>
                    <th style={{ padding: "12px" }}>Đánh giá</th>
                    <th style={{ padding: "12px" }}>Kích hoạt</th>
                    <th style={{ padding: "12px" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        style={{
                          padding: "24px",
                          textAlign: "center",
                          color: "#64748b",
                        }}
                      >
                        Không có lịch bảo dưỡng nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    schedules.map((item) => {
                      const isOverdue =
                        item.evaluation?.state === "OVERDUE" ||
                        item.evaluation?.state === "THRESHOLD_EXCEEDED";
                      return (
                        <tr
                          key={item.id}
                          style={{
                            borderBottom: "1px solid #f1f5f9",
                            background: isOverdue ? "#fef2f2" : "#fff",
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
                            {item.scheduleCode.slice(0, 14)}
                          </td>
                          <td style={{ padding: "12px" }}>
                            <div style={{ fontWeight: 600 }}>{item.title}</div>
                            <div style={{ fontSize: "12px", color: "#64748b" }}>
                              {item.asset
                                ? `${item.asset.assetCode} - ${item.asset.name}`
                                : item.assetId}
                            </div>
                          </td>
                          <td style={{ padding: "12px" }}>
                            <span
                              style={{
                                padding: "3px 7px",
                                borderRadius: "4px",
                                fontSize: "11px",
                                fontWeight: "bold",
                                background: "#f1f5f9",
                                color: "#334155",
                              }}
                            >
                              {item.scheduleType}
                            </span>
                          </td>
                          <td style={{ padding: "12px", color: "#334155" }}>
                            {renderRuleSummary(item)}
                          </td>
                          <td style={{ padding: "12px" }}>
                            {renderEvaluationBadge(item.evaluation)}
                          </td>
                          <td style={{ padding: "12px" }}>
                            <button
                              onClick={() => handleToggleActivation(item)}
                              title="Bật / Tắt lịch"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "4px 8px",
                                borderRadius: "4px",
                                border: "1px solid #cbd5e1",
                                background: item.isActive
                                  ? "#dcfce7"
                                  : "#f1f5f9",
                                color: item.isActive ? "#15803d" : "#64748b",
                                cursor: "pointer",
                                fontSize: "11px",
                                fontWeight: "bold",
                              }}
                            >
                              <Power size={12} />
                              {item.isActive ? "BẬT" : "TẮT"}
                            </button>
                          </td>
                          <td style={{ padding: "12px", whiteSpace: "nowrap" }}>
                            <button
                              onClick={() => handleViewDetail(item.id)}
                              style={{
                                padding: "4px 8px",
                                marginRight: "6px",
                                borderRadius: "4px",
                                border: "1px solid #cbd5e1",
                                background: "#fff",
                                cursor: "pointer",
                                fontSize: "12px",
                              }}
                              title="Chi tiết"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              onClick={() => openEditScheduleModal(item)}
                              style={{
                                padding: "4px 8px",
                                borderRadius: "4px",
                                border: "1px solid #cbd5e1",
                                background: "#fff",
                                cursor: "pointer",
                                fontSize: "12px",
                              }}
                              title="Sửa cấu hình"
                            >
                              <Edit3 size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })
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
                  Trang {page} / {totalPages || 1} (Tổng {totalSchedules} lịch)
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
          ) : (
            /* CALENDAR VIEW THEO THÁNG */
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
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "16px",
                }}
              >
                <h3 style={{ margin: 0, color: "#0f172a" }}>
                  Lịch Bảo Dưỡng Tháng {calendarMonth}
                </h3>
                <input
                  type="month"
                  value={calendarMonth}
                  onChange={(e) => setCalendarMonth(e.target.value)}
                  style={{
                    padding: "6px 10px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                  }}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: "8px",
                }}
              >
                {Array.from({ length: daysInMonth }, (_, idx) => {
                  const day = idx + 1;
                  const datePrefix = `${calendarMonth}-${String(day).padStart(2, "0")}`;
                  const dayEvents = schedules.filter((s) =>
                    s.nextDueDate?.startsWith(datePrefix),
                  );
                  return (
                    <div
                      key={day}
                      style={{
                        minHeight: "88px",
                        border: "1px solid #e2e8f0",
                        borderRadius: "6px",
                        padding: "8px",
                        background: "#fff",
                      }}
                    >
                      <div
                        style={{
                          fontSize: "12px",
                          fontWeight: "bold",
                          color: "#64748b",
                          marginBottom: "6px",
                        }}
                      >
                        Ngày {day}
                      </div>
                      {dayEvents.map((ev) => {
                        const isOverdue = ev.evaluation?.state === "OVERDUE";
                        return (
                          <div
                            key={ev.id}
                            onClick={() => handleViewDetail(ev.id)}
                            style={{
                              fontSize: "11px",
                              padding: "4px 6px",
                              borderRadius: "4px",
                              marginBottom: "4px",
                              fontWeight: "bold",
                              cursor: "pointer",
                              background: isOverdue ? "#fee2e2" : "#dcfce7",
                              color: isOverdue ? "#b91c1c" : "#15803d",
                            }}
                          >
                            {ev.title} ({ev.asset?.assetCode || ""})
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL TẠO / CẬP NHẬT LỊCH PM */}
      {showScheduleModal && (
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
            onSubmit={handleSaveSchedule}
            style={{
              background: "#fff",
              padding: "24px",
              borderRadius: "10px",
              width: "100%",
              maxWidth: "500px",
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
              <h3 style={{ margin: 0 }}>
                {editingSchedule
                  ? `Cập nhật lịch (Rev #${editingSchedule.revision})`
                  : "Tạo Lịch Bảo Dưỡng Định Kỳ (PM)"}
              </h3>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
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
                Thiết bị áp dụng *
              </label>
              <select
                required
                disabled={!!editingSchedule}
                value={formAssetId}
                onChange={(e) => setFormAssetId(e.target.value)}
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
                Tiêu đề lịch bảo dưỡng *
              </label>
              <input
                type="text"
                required
                maxLength={255}
                placeholder="VD: Bảo dưỡng định kỳ thay dầu máy nén khí"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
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
                  Kiểu kích hoạt *
                </label>
                <select
                  disabled={!!editingSchedule}
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as ScheduleType)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                  }}
                >
                  <option value="TIME_BASED">TIME_BASED (Theo ngày)</option>
                  <option value="USAGE_BASED">USAGE_BASED (Giờ chạy)</option>
                  <option value="CONDITION_BASED">
                    CONDITION_BASED (Cảm biến)
                  </option>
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
                  value={formPriority}
                  onChange={(e) =>
                    setFormPriority(e.target.value as WorkOrderPriority)
                  }
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                  }}
                >
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
            </div>

            {formType === "TIME_BASED" && (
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
                    Chu kỳ lặp lại (ngày) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={36500}
                    required
                    value={formIntervalDays}
                    onChange={(e) => setFormIntervalDays(e.target.value)}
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
                    Ngày đến hạn kế tiếp *
                  </label>
                  <input
                    type="date"
                    required
                    value={formNextDueDate}
                    onChange={(e) => setFormNextDueDate(e.target.value)}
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
            )}

            {formType === "USAGE_BASED" && (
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
                    Chu kỳ giờ chạy (intervalHours) *
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={formIntervalHours}
                    onChange={(e) => setFormIntervalHours(e.target.value)}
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
                    Mốc giờ kế tiếp (nextDueHours) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={formNextDueHours}
                    onChange={(e) => setFormNextDueHours(e.target.value)}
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
            )}

            {formType === "CONDITION_BASED" && (
              <>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 80px 1fr",
                    gap: "8px",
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
                      Thông số đo *
                    </label>
                    <select
                      value={formCondParam}
                      onChange={(e) =>
                        setFormCondParam(
                          e.target.value as "TEMPERATURE" | "VIBRATION",
                        )
                      }
                      style={{
                        width: "100%",
                        padding: "8px",
                        borderRadius: "4px",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      <option value="TEMPERATURE">TEMPERATURE</option>
                      <option value="VIBRATION">VIBRATION</option>
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "13px",
                        marginBottom: "4px",
                      }}
                    >
                      Toán tử
                    </label>
                    <select
                      value={formCondOperator}
                      onChange={(e) =>
                        setFormCondOperator(e.target.value as ">" | ">=")
                      }
                      style={{
                        width: "100%",
                        padding: "8px",
                        borderRadius: "4px",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      <option value=">">&gt;</option>
                      <option value=">=">&gt;=</option>
                    </select>
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "13px",
                        marginBottom: "4px",
                      }}
                    >
                      Ngưỡng cảnh báo *
                    </label>
                    <input
                      type="number"
                      step="0.0001"
                      required
                      value={formCondThreshold}
                      onChange={(e) => setFormCondThreshold(e.target.value)}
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
                      Tuổi tối đa số đo (phút) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={formMaxAgeMinutes}
                      onChange={(e) => setFormMaxAgeMinutes(e.target.value)}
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
                      Thời gian chờ lặp (phút) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={formCooldownMinutes}
                      onChange={(e) => setFormCooldownMinutes(e.target.value)}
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
                    Vị trí đặt cảm biến / điểm đo *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!!editingSchedule?.measurementLocation}
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px",
                      borderRadius: "4px",
                      border: "1px solid #cbd5e1",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              </>
            )}

            <div style={{ marginBottom: "12px" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "13px",
                  marginBottom: "4px",
                }}
              >
                Số ngày báo trước (advanceNoticeDays)
              </label>
              <input
                type="number"
                min={0}
                max={365}
                value={formAdvanceDays}
                onChange={(e) => setFormAdvanceDays(e.target.value)}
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
                Mô tả công việc bảo trì
              </label>
              <textarea
                rows={2}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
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
                disabled={savingSchedule}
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
                {savingSchedule ? "Đang lưu..." : "Lưu lịch PM"}
              </button>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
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

      {/* MODAL CHI TIẾT LỊCH PM */}
      {detailSchedule && (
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
              maxWidth: "500px",
              position: "relative",
            }}
          >
            <button
              onClick={() => setDetailSchedule(null)}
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
            <h3 style={{ marginTop: 0 }}>{detailSchedule.title}</h3>
            <p style={{ fontSize: "13px", color: "#64748b" }}>
              Mã: <strong>{detailSchedule.scheduleCode}</strong> • Revision:{" "}
              <strong>#{detailSchedule.revision}</strong>
            </p>
            <div
              style={{
                background: "#f8fafc",
                padding: "12px",
                borderRadius: "6px",
                fontSize: "13px",
                lineHeight: 1.6,
                border: "1px solid #e2e8f0",
              }}
            >
              <div>
                <strong>Loại lịch:</strong> {detailSchedule.scheduleType}
              </div>
              <div>
                <strong>Quy tắc:</strong> {renderRuleSummary(detailSchedule)}
              </div>
              <div>
                <strong>Trạng thái đánh giá:</strong>{" "}
                {detailSchedule.evaluation?.state ?? "—"}
              </div>
              {detailSchedule.evaluation?.blockingWorkOrderId && (
                <div style={{ color: "#b45309" }}>
                  <strong>Phiếu mở đang chặn:</strong>{" "}
                  {detailSchedule.evaluation.blockingWorkOrderId}
                </div>
              )}
              {detailSchedule.description && (
                <div>
                  <strong>Mô tả:</strong> {detailSchedule.description}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL NHẬP CHỈ SỐ THỦ CÔNG (POST /api/v1/readings) */}
      {showReadingModal && (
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
              maxHeight: "90vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            <button
              onClick={() => setShowReadingModal(false)}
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
              Ghi nhận chỉ số vận hành / cảm biến
            </h3>
            <form onSubmit={handleSubmitManualReading}>
              <div style={{ marginBottom: "12px" }}>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                    fontWeight: 500,
                  }}
                >
                  Thiết bị *
                </label>
                <select
                  required
                  value={readingAssetId}
                  onChange={(e) => setReadingAssetId(e.target.value)}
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
                    Thông số đo *
                  </label>
                  <select
                    value={readingParam}
                    onChange={(e) =>
                      setReadingParam(
                        e.target.value as
                          "OPERATING_HOURS" | "TEMPERATURE" | "VIBRATION",
                      )
                    }
                    style={{
                      width: "100%",
                      padding: "8px",
                      borderRadius: "4px",
                      border: "1px solid #cbd5e1",
                    }}
                  >
                    <option value="OPERATING_HOURS">
                      OPERATING_HOURS (Giờ chạy)
                    </option>
                    <option value="TEMPERATURE">TEMPERATURE (°C)</option>
                    <option value="VIBRATION">VIBRATION (mm/s)</option>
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
                    Giá trị đo được *
                  </label>
                  <input
                    type="number"
                    step="0.0001"
                    required
                    placeholder="VD: 520.5"
                    value={readingValue}
                    onChange={(e) => setReadingValue(e.target.value)}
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
                    fontWeight: 500,
                  }}
                >
                  Thời điểm đo (không vượt quá hiện tại) *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={readingMeasuredAt}
                  onChange={(e) => setReadingMeasuredAt(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div style={{ marginBottom: "14px" }}>
                <label
                  style={{
                    display: "block",
                    fontSize: "13px",
                    marginBottom: "4px",
                  }}
                >
                  Ghi chú (tùy chọn)
                </label>
                <input
                  type="text"
                  maxLength={1000}
                  placeholder="VD: Kiểm tra đồng hồ đầu ca sáng"
                  value={readingNotes}
                  onChange={(e) => setReadingNotes(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #cbd5e1",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={submittingReading}
                style={{
                  width: "100%",
                  padding: "10px",
                  background: "#0f766e",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                }}
              >
                {submittingReading ? "Đang lưu chỉ số..." : "Lưu chỉ số"}
              </button>
            </form>

            {recentReadings.length > 0 && (
              <div style={{ marginTop: "18px" }}>
                <div
                  style={{
                    fontSize: "12px",
                    fontWeight: "bold",
                    color: "#475569",
                    marginBottom: "6px",
                  }}
                >
                  5 chỉ số gần nhất của thiết bị này:
                </div>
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
                      }}
                    >
                      <th style={{ padding: "6px" }}>Thông số</th>
                      <th style={{ padding: "6px" }}>Giá trị</th>
                      <th style={{ padding: "6px" }}>Thời điểm</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentReadings.map((r) => (
                      <tr
                        key={r.id}
                        style={{ borderBottom: "1px solid #f1f5f9" }}
                      >
                        <td style={{ padding: "6px" }}>{r.parameter}</td>
                        <td style={{ padding: "6px", fontWeight: "bold" }}>
                          {r.value} {r.unit || ""}
                        </td>
                        <td style={{ padding: "6px", color: "#64748b" }}>
                          {new Date(r.measuredAt).toLocaleString("vi-VN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL IMPORT EXCEL CHỈ SỐ (PREVIEW -> CONFIRM) */}
      {showImportModal && (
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
              maxWidth: "700px",
              maxHeight: "90vh",
              overflowY: "auto",
              position: "relative",
            }}
          >
            <button
              onClick={() => setShowImportModal(false)}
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
                justifyContent: "space-between",
                alignItems: "center",
                paddingRight: "28px",
                marginBottom: "12px",
              }}
            >
              <h3 style={{ margin: 0 }}>Import Chỉ Số Vận Hành Từ Excel</h3>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "6px 10px",
                  background: "#f1f5f9",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                <Download size={14} /> Tải file mẫu (.xlsx)
              </button>
            </div>

            <form
              onSubmit={handlePreviewExcel}
              style={{
                display: "flex",
                gap: "10px",
                alignItems: "center",
                marginBottom: "16px",
                background: "#f8fafc",
                padding: "12px",
                borderRadius: "8px",
                border: "1px dashed #94a3b8",
              }}
            >
              <input
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] ?? null);
                  setPreviewBatch(null);
                }}
                style={{ flex: 1, fontSize: "13px" }}
              />
              <button
                type="submit"
                disabled={uploadingExcel || !selectedFile}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 14px",
                  background: "#4338ca",
                  color: "#fff",
                  border: "none",
                  borderRadius: "6px",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "13px",
                }}
              >
                <Upload size={15} />
                {uploadingExcel ? "Đang kiểm tra..." : "Xem trước (Preview)"}
              </button>
            </form>

            {previewBatch && (
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "10px",
                    fontSize: "13px",
                  }}
                >
                  <span>
                    File: <strong>{previewBatch.filename}</strong> • Trạng thái:{" "}
                    <strong>{previewBatch.status}</strong> (
                    {previewBatch.rows?.length ?? 0} dòng,{" "}
                    {previewBatch.errors?.length ?? 0} lỗi)
                  </span>

                  {previewBatch.status === "PREVIEW" &&
                    (previewBatch.errors?.length ?? 0) === 0 &&
                    (previewBatch.rows?.length ?? 0) > 0 && (
                      <button
                        type="button"
                        disabled={confirmingExcel}
                        onClick={handleConfirmExcel}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          padding: "8px 14px",
                          background: "#16a34a",
                          color: "#fff",
                          border: "none",
                          borderRadius: "6px",
                          cursor: "pointer",
                          fontWeight: "bold",
                          fontSize: "13px",
                        }}
                      >
                        <CheckCircle2 size={15} />
                        {confirmingExcel
                          ? "Đang lưu..."
                          : "Xác nhận Import (Confirm)"}
                      </button>
                    )}
                </div>

                {previewBatch.errors && previewBatch.errors.length > 0 && (
                  <div
                    style={{
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      borderRadius: "6px",
                      padding: "10px",
                      marginBottom: "12px",
                      fontSize: "12px",
                      color: "#b91c1c",
                    }}
                  >
                    <strong>Chi tiết lỗi cần sửa trong file Excel:</strong>
                    <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                      {previewBatch.errors.map((err, i) => (
                        <li key={i}>
                          Dòng {err.row} ({err.column}): {err.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {previewBatch.rows && previewBatch.rows.length > 0 && (
                  <div style={{ overflowX: "auto" }}>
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
                          <th style={{ padding: "7px" }}>Dòng</th>
                          <th style={{ padding: "7px" }}>Mã TB</th>
                          <th style={{ padding: "7px" }}>Thời điểm đo</th>
                          <th style={{ padding: "7px" }}>Giờ chạy</th>
                          <th style={{ padding: "7px" }}>Nhiệt độ</th>
                          <th style={{ padding: "7px" }}>Độ rung</th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewBatch.rows.map((r, idx) => (
                          <tr
                            key={idx}
                            style={{ borderBottom: "1px solid #f1f5f9" }}
                          >
                            <td style={{ padding: "7px" }}>{r.row}</td>
                            <td style={{ padding: "7px", fontWeight: "bold" }}>
                              {r.assetCode}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {new Date(r.measuredAt).toLocaleString("vi-VN")}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {r.operatingHours ?? "—"}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {r.temperature ?? "—"}
                            </td>
                            <td style={{ padding: "7px" }}>
                              {r.vibration ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
