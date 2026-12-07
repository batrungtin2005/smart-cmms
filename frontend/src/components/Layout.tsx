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
} from "lucide-react";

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

function getCurrentUserInfo() {
  try {
    const raw = localStorage.getItem("user_info");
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

  const allMenuItems = [
    {
      path: "/",
      label: "Dashboard",
      icon: LayoutDashboard,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN"],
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
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN"],
    },
    {
      path: "/work-orders",
      label: "Work Orders",
      icon: ClipboardList,
      roles: ["ADMIN", "MAINTENANCE_MANAGER", "TECHNICIAN"],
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
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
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
