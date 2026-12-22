import { useEffect, useState, FormEvent } from "react";
import apiClient from "../services/api-client";

interface RoleItem {
  id: number | string;
  name: string;
  description?: string;
}

interface UserItem {
  id: string;
  username: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  role?: {
    id: number | string;
    name: string;
    description?: string;
  };
  isActive: boolean;
}

function isCurrentUserAdmin(): boolean {
  try {
    const raw = localStorage.getItem("user_info");
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const roleName =
      typeof parsed.role === "string" ? parsed.role : parsed.role?.name;
    return roleName?.toUpperCase() === "ADMIN";
  } catch {
    return false;
  }
}

export default function Users() {
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [rolesList, setRolesList] = useState<RoleItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>("");
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState<number>(0);

  const canManageUsers = isCurrentUserAdmin();

  const fetchUsersAndRoles = async () => {
    try {
      setLoading(true);
      setError("");
      const [usersRes, rolesRes] = await Promise.all([
        apiClient.get("/auth/users"),
        apiClient.get("/auth/roles"),
      ]);

      const rawUsers = Array.isArray(usersRes) ? usersRes : [];
      const rawRoles = Array.isArray(rolesRes) ? rolesRes : [];

      setUsersList(rawUsers);
      setRolesList(rawRoles);
      if (rawRoles.length > 0 && !roleId) {
        setRoleId(Number(rawRoles[0].id));
      }
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        "Không thể tải danh sách tài khoản từ server.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsersAndRoles();
  }, []);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !fullName.trim() || !email.trim() || !password) {
      return;
    }

    try {
      setSubmitting(true);
      setError("");
      await apiClient.post("/auth/users", {
        username: username.trim(),
        fullName: fullName.trim(),
        email: email.trim(),
        phoneNumber: phoneNumber.trim() || undefined,
        password,
        roleId: Number(roleId),
      });

      setUsername("");
      setFullName("");
      setEmail("");
      setPhoneNumber("");
      setPassword("");
      setShowCreateForm(false);
      await fetchUsersAndRoles();
    } catch (err: any) {
      const msg = err.response?.data?.message || "Tạo tài khoản mới thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (user: UserItem) => {
    try {
      setTogglingId(user.id);
      setError("");
      await apiClient.patch(`/auth/users/${user.id}/status`, {
        isActive: !user.isActive,
      });
      await fetchUsersAndRoles();
    } catch (err: any) {
      const msg =
        err.response?.data?.message ||
        "Cập nhật trạng thái tài khoản thất bại.";
      setError(Array.isArray(msg) ? msg.join(", ") : msg);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "16px",
        }}
      >
        <h2 style={{ margin: 0, color: "#0f172a" }}>
          Quản lý Tài khoản & Phân quyền
        </h2>
        {canManageUsers && (
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            style={{
              background: "#0284c7",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              padding: "10px 16px",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {showCreateForm ? "Đóng biểu mẫu" : "+ Tạo tài khoản"}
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

      {canManageUsers && showCreateForm && (
        <form
          onSubmit={handleCreateUser}
          style={{
            background: "#fff",
            padding: "20px",
            borderRadius: "8px",
            boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
            marginBottom: "20px",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "12px",
            alignItems: "end",
          }}
        >
          <div>
            <label
              style={{
                display: "block",
                fontSize: "13px",
                fontWeight: 600,
                marginBottom: "4px",
                color: "#334155",
              }}
            >
              Tên đăng nhập (Username)
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="tech01"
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
                color: "#334155",
              }}
            >
              Họ và tên
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Nguyễn Văn Kỹ Thuật"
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
                color: "#334155",
              }}
            >
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tech01@smartcmms.com"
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
                color: "#334155",
              }}
            >
              Số điện thoại
            </label>
            <input
              type="text"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="0901234567"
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
                color: "#334155",
              }}
            >
              Mật khẩu
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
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
                color: "#334155",
              }}
            >
              Vai trò (Role)
            </label>
            <select
              value={roleId}
              onChange={(e) => setRoleId(Number(e.target.value))}
              style={{
                width: "100%",
                padding: "8px 10px",
                border: "1px solid #cbd5e1",
                borderRadius: "6px",
                background: "#fff",
              }}
            >
              {rolesList.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} {r.description ? `- ${r.description}` : ""}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={submitting}
            style={{
              background: "#16a34a",
              color: "#fff",
              border: "none",
              borderRadius: "6px",
              padding: "9px 16px",
              fontWeight: 600,
              cursor: submitting ? "not-allowed" : "pointer",
            }}
          >
            {submitting ? "Đang lưu..." : "Lưu tài khoản"}
          </button>
        </form>
      )}

      <table
        style={{
          width: "100%",
          borderCollapse: "collapse",
          background: "#fff",
          borderRadius: "8px",
          overflow: "hidden",
          boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
        }}
      >
        <thead>
          <tr
            style={{
              background: "#f8fafc",
              textAlign: "left",
              borderBottom: "1px solid #e2e8f0",
            }}
          >
            <th style={{ padding: "12px 16px" }}>Username</th>
            <th style={{ padding: "12px 16px" }}>Họ và tên</th>
            <th style={{ padding: "12px 16px" }}>Vai trò (Role)</th>
            <th style={{ padding: "12px 16px" }}>Email</th>
            <th style={{ padding: "12px 16px" }}>Trạng thái</th>
            {canManageUsers && (
              <th style={{ padding: "12px 16px" }}>Thao tác</th>
            )}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td
                colSpan={canManageUsers ? 6 : 5}
                style={{
                  padding: "20px",
                  textAlign: "center",
                  color: "#64748b",
                }}
              >
                Đang tải danh sách tài khoản...
              </td>
            </tr>
          ) : usersList.length === 0 ? (
            <tr>
              <td
                colSpan={canManageUsers ? 6 : 5}
                style={{
                  padding: "20px",
                  textAlign: "center",
                  color: "#64748b",
                }}
              >
                Chưa có dữ liệu tài khoản.
              </td>
            </tr>
          ) : (
            usersList.map((u) => (
              <tr key={u.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                <td style={{ padding: "12px 16px", fontWeight: 500 }}>
                  {u.username}
                </td>
                <td style={{ padding: "12px 16px" }}>{u.fullName}</td>
                <td style={{ padding: "12px 16px" }}>
                  {u.role?.name || "N/A"}
                </td>
                <td style={{ padding: "12px 16px", color: "#64748b" }}>
                  {u.email}
                </td>
                <td style={{ padding: "12px 16px" }}>
                  <span
                    style={{
                      color: u.isActive ? "#16a34a" : "#dc2626",
                      fontWeight: "bold",
                    }}
                  >
                    {u.isActive ? "Hoạt động" : "Tạm khóa"}
                  </span>
                </td>
                {canManageUsers && (
                  <td style={{ padding: "12px 16px" }}>
                    <button
                      type="button"
                      disabled={togglingId === u.id}
                      onClick={() => handleToggleStatus(u)}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "6px",
                        border: "1px solid #cbd5e1",
                        background: u.isActive ? "#fef2f2" : "#f0fdf4",
                        color: u.isActive ? "#dc2626" : "#16a34a",
                        fontWeight: 600,
                        fontSize: "13px",
                        cursor: togglingId === u.id ? "not-allowed" : "pointer",
                      }}
                    >
                      {togglingId === u.id
                        ? "Đang xử lý..."
                        : u.isActive
                          ? "Khóa"
                          : "Mở khóa"}
                    </button>
                  </td>
                )}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
