import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Box,
  Wrench,
  ClipboardList,
  Calendar,
  BarChart3,
  UserCheck,
  LogOut,
  Bell,
  CheckCheck,
  AlertTriangle,
  PackageCheck,
} from "lucide-react";
import apiClient from "../services/api-client";

interface StoredUserInfo {
  id?: string;
  username?: string;
  fullName?: string;
  email?: string;
  role?:
    | {
        id?: string;
        name?: string;
        description?: string;
      }
    | string;
}

interface NotificationItem {
  id: string;
  type: "WORK_ORDER_OVERDUE" | "SCHEDULE_OVERDUE" | string;
  title: string;
  body: string;
  is_read: boolean;
  ref_table?: string;
  ref_id?: string;
  created_at: string;
  read_at?: string | null;
  resolved_at?: string | null;
}

function getCurrentUserInfo() {
  try {
    const raw =
      localStorage.getItem("user_info") || localStorage.getItem("user");
    if (!raw) {
      return { displayName: "SV04 - Admin", roleName: "ADMIN" };
    }
    const parsed: StoredUserInfo = JSON.parse(raw);
    const roleName =
      typeof parsed.role === "string"
        ? parsed.role.toUpperCase()
        : (parsed.role?.name || "TECHNICIAN").toUpperCase();

    const displayName =
      parsed.fullName || parsed.username || parsed.email || "User";
    return { displayName, roleName };
  } catch {
    return { displayName: "SV04 - Admin", roleName: "ADMIN" };
  }
}

export default function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { displayName, roleName } = getCurrentUserInfo();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);
  const [loadingNotif, setLoadingNotif] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(async () => {
    setLoadingNotif(true);
    try {
      const res = await apiClient.get("/notifications", {
        params: { page: 1, limit: 20 },
      });
      const payload = res.data?.data ?? res.data;
      setNotifications(payload?.items ?? []);
      setUnreadCount(Number(payload?.unread) || 0);
    } catch {
      // ignore if token expired or offline
    } finally {
      setLoadingNotif(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 60000);
    return () => clearInterval(timer);
  }, [fetchNotifications]);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setShowNotifDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkAsRead = async (
    notif: NotificationItem,
    navigateTarget = false,
  ) => {
    try {
      if (!notif.is_read) {
        await apiClient.patch(`/notifications/${notif.id}/read`);
        setNotifications((prev) =>
          prev.map((item) =>
            item.id === notif.id
              ? { ...item, is_read: true, read_at: new Date().toISOString() }
              : item,
          ),
        );
        if (!notif.resolved_at) {
          setUnreadCount((c) => Math.max(0, c - 1));
        }
      }
      if (navigateTarget) {
        setShowNotifDropdown(false);
        if (notif.ref_table === "work_orders") {
          navigate("/work-orders");
        } else if (notif.ref_table === "maintenance_schedules") {
          navigate("/schedules");
        }
      }
    } catch {
      // ignore
    }
  };

  const allMenuItems = [
    {
      path: "/",
      label: "Dashboard",
      icon: LayoutDashboard,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN", "WAREHOUSE_KEEPER"],
    },
    {
      path: "/assets",
      label: "Quản lý Tài sản",
      icon: Box,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN"],
    },
    {
      path: "/parts",
      label: "Quản lý Phụ tùng",
      icon: Wrench,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN", "WAREHOUSE_KEEPER"],
    },
    {
      path: "/material-requests",
      label: "Yêu cầu Vật tư",
      icon: PackageCheck,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN", "WAREHOUSE_KEEPER"],
    },
    {
      path: "/work-orders",
      label: "Work Orders",
      icon: ClipboardList,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN", "WAREHOUSE_KEEPER"],
    },
    {
      path: "/schedules",
      label: "Lịch bảo dưỡng",
      icon: Calendar,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN"],
    },
    {
      path: "/reports",
      label: "Báo cáo",
      icon: BarChart3,
      roles: ["ADMIN", "MAINTENANCE_MANAGER"],
    },
    {
      path: "/users",
      label: "Quản lý Tài khoản",
      icon: UserCheck,
      roles: ["ADMIN", "MAINTENANCE_MANAGER"],
    },
  ];

  const menuItems = allMenuItems.filter((item) =>
    item.roles.includes(roleName),
  );

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("user_info");
    navigate("/login", { replace: true });
  };

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        background: "#f8fafc",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <aside
        style={{
          width: "240px",
          background: "#1e293b",
          color: "#fff",
          padding: "20px 0",
          flexShrink: 0,
        }}
      >
        <div
          style={{ padding: "0 20px 20px", borderBottom: "1px solid #334155" }}
        >
          <h2 style={{ margin: 0, fontSize: "20px", color: "#38bdf8" }}>
            Smart CMMS
          </h2>
          <span style={{ fontSize: "12px", color: "#94a3b8" }}>
            {roleName} Portal
          </span>
        </div>
        <nav style={{ marginTop: "20px" }}>
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "12px",
                  padding: "12px 20px",
                  color: isActive ? "#fff" : "#94a3b8",
                  background: isActive ? "#0284c7" : "transparent",
                  textDecoration: "none",
                  fontWeight: isActive ? 600 : 400,
                  transition: "all 0.2s",
                }}
              >
                <Icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minWidth: 0,
        }}
      >
        <header
          style={{
            height: "60px",
            background: "#fff",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 24px",
          }}
        >
          <div style={{ fontSize: "14px", color: "#64748b" }}>
            Trang chủ /{" "}
            <strong style={{ color: "#0f172a" }}>
              {menuItems.find((m) => m.path === location.pathname)?.label ||
                "Trang chủ"}
            </strong>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            {/* Mục Thông báo quá hạn */}
            <div ref={dropdownRef} style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => {
                  const next = !showNotifDropdown;
                  setShowNotifDropdown(next);
                  if (next) fetchNotifications();
                }}
                title="Thông báo quá hạn"
                style={{
                  position: "relative",
                  background: showNotifDropdown ? "#f1f5f9" : "transparent",
                  border: "1px solid #e2e8f0",
                  borderRadius: "8px",
                  padding: "7px 10px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  color: "#334155",
                  fontSize: "13px",
                  fontWeight: 500,
                }}
              >
                <Bell
                  size={17}
                  color={unreadCount > 0 ? "#dc2626" : "#475569"}
                />
                <span>Cảnh báo quá hạn</span>
                {unreadCount > 0 && (
                  <span
                    style={{
                      background: "#dc2626",
                      color: "#fff",
                      fontSize: "11px",
                      fontWeight: "bold",
                      padding: "1px 6px",
                      borderRadius: "999px",
                      lineHeight: 1.4,
                    }}
                  >
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifDropdown && (
                <div
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "44px",
                    width: "380px",
                    maxWidth: "90vw",
                    background: "#fff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "10px",
                    boxShadow: "0 10px 25px rgba(15, 23, 42, 0.14)",
                    zIndex: 1000,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      padding: "12px 14px",
                      background: "#f8fafc",
                      borderBottom: "1px solid #e2e8f0",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontWeight: 700,
                        fontSize: "13px",
                        color: "#0f172a",
                      }}
                    >
                      <AlertTriangle size={15} color="#dc2626" />
                      Thông báo quá hạn ({unreadCount} chưa đọc)
                    </div>
                    <button
                      type="button"
                      onClick={fetchNotifications}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "#0284c7",
                        fontSize: "12px",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      {loadingNotif ? "Đang tải..." : "Làm mới"}
                    </button>
                  </div>

                  <div style={{ maxHeight: "340px", overflowY: "auto" }}>
                    {notifications.length === 0 ? (
                      <div
                        style={{
                          padding: "24px 16px",
                          textAlign: "center",
                          color: "#64748b",
                          fontSize: "13px",
                        }}
                      >
                        Không có thông báo quá hạn nào.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          style={{
                            padding: "12px 14px",
                            borderBottom: "1px solid #f1f5f9",
                            background: n.is_read ? "#fff" : "#fef2f2",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "10px",
                          }}
                        >
                          <div
                            onClick={() => handleMarkAsRead(n, true)}
                            style={{ flex: 1, cursor: "pointer" }}
                          >
                            <div
                              style={{
                                fontSize: "13px",
                                fontWeight: n.is_read ? 500 : 700,
                                color: n.is_read ? "#334155" : "#b91c1c",
                                marginBottom: "3px",
                              }}
                            >
                              {n.title}
                            </div>
                            <div
                              style={{
                                fontSize: "12px",
                                color: "#475569",
                                marginBottom: "4px",
                              }}
                            >
                              {n.body}
                            </div>
                            <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                              {new Date(n.created_at).toLocaleString("vi-VN")}
                              {n.resolved_at ? " • Đã xử lý" : ""}
                            </div>
                          </div>

                          {!n.is_read && (
                            <button
                              type="button"
                              onClick={() => handleMarkAsRead(n, false)}
                              title="Đánh dấu đã đọc"
                              style={{
                                border: "1px solid #cbd5e1",
                                background: "#fff",
                                borderRadius: "4px",
                                padding: "4px 6px",
                                cursor: "pointer",
                                color: "#0284c7",
                                display: "flex",
                                alignItems: "center",
                                gap: "3px",
                                fontSize: "11px",
                                flexShrink: 0,
                              }}
                            >
                              <CheckCheck size={13} /> Đã đọc
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <span
              style={{ fontSize: "14px", fontWeight: 500, color: "#334155" }}
            >
              {displayName} ({roleName})
            </span>
            <button
              type="button"
              onClick={handleLogout}
              style={{
                color: "#ef4444",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "14px",
                padding: 0,
              }}
            >
              <LogOut size={16} /> Đăng xuất
            </button>
          </div>
        </header>

        <main style={{ flex: 1, padding: "24px", overflowY: "auto" }}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
