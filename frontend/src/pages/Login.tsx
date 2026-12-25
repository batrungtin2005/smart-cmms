import { useState } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../services/api-client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const loginData: any = await apiClient.post("/auth/login", {
        username: email.trim(),
        password,
      });
      const token = loginData?.access_token || loginData?.accessToken;
      if (token) {
        localStorage.setItem("access_token", token);
        const meData = await apiClient.get("/auth/me");
        localStorage.setItem("user_info", JSON.stringify(meData));
        navigate("/");
      } else {
        setErrorMsg("Không nhận được token đăng nhập từ hệ thống.");
      }
    } catch (err: any) {
      setErrorMsg(
        err.response?.data?.message ||
          "Sai tài khoản/mật khẩu hoặc chưa kết nối được Backend.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        alignItems: "center",
        justifyContent: "center",
        background: "#f1f5f9",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <form
        onSubmit={handleLogin}
        style={{
          background: "#fff",
          padding: "32px",
          borderRadius: "8px",
          boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
          width: "360px",
        }}
      >
        <h2 style={{ marginTop: 0, textAlign: "center", color: "#0284c7" }}>
          Smart CMMS
        </h2>
        <p
          style={{
            textAlign: "center",
            color: "#64748b",
            fontSize: "14px",
            marginBottom: "20px",
          }}
        >
          Đăng nhập hệ thống Quản trị
        </p>

        {errorMsg && (
          <div
            style={{
              background: "#fee2e2",
              color: "#b91c1c",
              padding: "10px",
              borderRadius: "4px",
              fontSize: "13px",
              marginBottom: "16px",
            }}
          >
            {errorMsg}
          </div>
        )}

        <div style={{ marginBottom: "16px" }}>
          <label
            style={{
              display: "block",
              marginBottom: "6px",
              fontSize: "14px",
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
            style={{
              width: "100%",
              padding: "8px 12px",
              borderRadius: "4px",
              border: "1px solid #cbd5e1",
              boxSizing: "border-box",
            }}
            placeholder="admin@zentech.vn"
          />
        </div>

        <div style={{ marginBottom: "24px" }}>
          <label
            style={{
              display: "block",
              marginBottom: "6px",
              fontSize: "14px",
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
            style={{
              width: "100%",
              padding: "8px 12px",
              borderRadius: "4px",
              border: "1px solid #cbd5e1",
              boxSizing: "border-box",
            }}
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%",
            padding: "10px",
            background: "#0284c7",
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
            fontWeight: "bold",
          }}
        >
          {loading ? "Đang xác thực..." : "Đăng nhập"}
        </button>
      </form>
    </div>
  );
}
