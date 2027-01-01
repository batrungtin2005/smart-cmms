import { useState } from "react";
import { useNavigate } from "react-router-dom";
import apiClient from "../services/api-client";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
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
    <div className="cmms-login-page">
      <style>{css}</style>

      <div className="cmms-glow cmms-glow-1" />
      <div className="cmms-glow cmms-glow-2" />
      <div className="cmms-grid-bg" />

      <div className="cmms-shell">
        <section className="cmms-left">
          <div className="cmms-brand">
            <div className="cmms-logo">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
            </div>
            <div>
              <div className="cmms-brand-name">Smart CMMS</div>
              <div className="cmms-brand-sub">Industrial Maintenance OS</div>
            </div>
          </div>

          <div className="cmms-hero">
            <div className="cmms-status-pill">
              <span className="cmms-pulse-dot" />
              <span>Hệ thống sẵn sàng • v1.0</span>
            </div>

            <h1 className="cmms-title">
              Vận hành thông minh.
              <br />
              <span className="cmms-gradient-text">Giảm thiểu dừng máy.</span>
            </h1>

            <p className="cmms-desc">
              Nền tảng quản trị bảo trì thiết bị tập trung: theo dõi tài sản
              thời gian thực, tự động hóa lịch bảo dưỡng định kỳ (PM) và tối ưu
              chi phí vật tư.
            </p>
          </div>

          <div className="cmms-metrics">
            <div className="cmms-metric-card">
              <span className="cmms-metric-label">
                Độ sẵn sàng (Availability)
              </span>
              <span className="cmms-metric-value">98.4%</span>
              <span className="cmms-metric-trend">+2.1% tháng này</span>
            </div>
            <div className="cmms-metric-card">
              <span className="cmms-metric-label">MTTR trung bình</span>
              <span className="cmms-metric-value">1.8h</span>
              <span className="cmms-metric-trend">Giảm 18% sự cố</span>
            </div>
          </div>

          <div className="cmms-footer">
            © 2026 Smart CMMS • Built for Modern Operations
          </div>
        </section>

        <section className="cmms-right">
          <div className="cmms-card">
            <div className="cmms-card-head">
              <h2>Smart CMMS</h2>
              <p>Đăng nhập hệ thống Quản trị</p>
            </div>

            {errorMsg && (
              <div className="cmms-error" role="alert">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  style={{ flexShrink: 0, marginTop: 1 }}
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleLogin} className="cmms-form">
              <div className="cmms-field">
                <label htmlFor="username">Tài khoản / Email</label>
                <div className="cmms-input-wrap">
                  <svg
                    className="cmms-icon"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <input
                    id="username"
                    type="text"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin hoặc admin@smartcmms.com"
                    autoComplete="username"
                  />
                </div>
              </div>

              <div className="cmms-field">
                <div className="cmms-label-row">
                  <label htmlFor="password">Mật khẩu</label>
                  <span
                    className="cmms-link"
                    title="Liên hệ Admin để đặt lại mật khẩu"
                  >
                    Quên mật khẩu?
                  </span>
                </div>
                <div className="cmms-input-wrap">
                  <svg
                    className="cmms-icon"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    style={{ paddingRight: 44 }}
                  />
                  <button
                    type="button"
                    className="cmms-eye"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showPassword ? (
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                        <line x1="1" y1="1" x2="23" y2="23" />
                      </svg>
                    ) : (
                      <svg
                        width="18"
                        height="18"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              <label className="cmms-remember">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Ghi nhớ đăng nhập trên thiết bị này</span>
              </label>

              <button type="submit" className="cmms-btn" disabled={loading}>
                {loading ? (
                  <>
                    <span className="cmms-spinner" />
                    <span>Đang xác thực...</span>
                  </>
                ) : (
                  <>
                    <span>Đăng nhập</span>
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                    >
                      <line x1="5" y1="12" x2="19" y2="12" />
                      <polyline points="12 5 19 12 12 19" />
                    </svg>
                  </>
                )}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}

const css = `
  .cmms-login-page {
    position: relative;
    min-height: 100vh;
    width: 100%;
    background: #060a13;
    color: #f8fafc;
    font-family: 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .cmms-grid-bg {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px);
    background-size: 28px 28px;
    mask-image: radial-gradient(circle at center, black 45%, transparent 90%);
    pointer-events: none;
  }
  .cmms-glow {
    position: absolute;
    border-radius: 999px;
    filter: blur(110px);
    opacity: 0.45;
    pointer-events: none;
  }
  .cmms-glow-1 {
    width: 480px;
    height: 480px;
    background: #0284c7;
    top: -120px;
    left: -100px;
  }
  .cmms-glow-2 {
    width: 460px;
    height: 460px;
    background: #4f46e5;
    bottom: -140px;
    right: -80px;
  }
  .cmms-shell {
    position: relative;
    z-index: 2;
    width: 100%;
    max-width: 1180px;
    min-height: 680px;
    display: grid;
    grid-template-columns: 1.15fr 0.85fr;
    gap: 48px;
    padding: 40px;
    box-sizing: border-box;
    align-items: center;
  }
  .cmms-left {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 36px;
    padding-right: 20px;
  }
  .cmms-brand { display: flex; align-items: center; gap: 14px; }
  .cmms-logo {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: linear-gradient(135deg, rgba(56, 189, 248, 0.25), rgba(99, 102, 241, 0.25));
    border: 1px solid rgba(125, 211, 252, 0.35);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #38bdf8;
    box-shadow: 0 0 24px rgba(56, 189, 248, 0.2);
  }
  .cmms-brand-name { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
  .cmms-brand-sub { font-size: 12px; color: #94a3b8; letter-spacing: 0.04em; text-transform: uppercase; }
  .cmms-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    border-radius: 999px;
    background: rgba(16, 185, 129, 0.1);
    border: 1px solid rgba(16, 185, 129, 0.28);
    color: #6ee7b7;
    font-size: 12.5px;
    font-weight: 500;
    margin-bottom: 18px;
  }
  .cmms-pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #10b981;
    box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.2);
  }
  .cmms-title { font-size: 46px; line-height: 1.12; font-weight: 800; margin: 0 0 18px 0; letter-spacing: -0.03em; }
  .cmms-gradient-text {
    background: linear-gradient(90deg, #38bdf8 0%, #818cf8 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .cmms-desc { font-size: 15.5px; line-height: 1.65; color: #94a3b8; max-width: 500px; margin: 0; }
  .cmms-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; max-width: 480px; }
  .cmms-metric-card {
    background: rgba(15, 23, 42, 0.55);
    border: 1px solid rgba(148, 163, 184, 0.16);
    backdrop-filter: blur(14px);
    border-radius: 14px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .cmms-metric-label { font-size: 12px; color: #94a3b8; }
  .cmms-metric-value { font-size: 26px; font-weight: 700; color: #f8fafc; letter-spacing: -0.02em; }
  .cmms-metric-trend { font-size: 12px; color: #38bdf8; font-weight: 500; }
  .cmms-footer { font-size: 12.5px; color: #64748b; }
  .cmms-right { display: flex; justify-content: center; }
  .cmms-card {
    width: 100%;
    max-width: 430px;
    background: rgba(15, 23, 42, 0.68);
    backdrop-filter: blur(22px);
    -webkit-backdrop-filter: blur(22px);
    border: 1px solid rgba(148, 163, 184, 0.2);
    border-radius: 22px;
    padding: 38px 34px;
    box-shadow: 0 25px 60px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  }
  .cmms-card-head h2 { margin: 0 0 6px 0; font-size: 26px; font-weight: 700; letter-spacing: -0.02em; }
  .cmms-card-head p { margin: 0 0 24px 0; font-size: 14px; color: #94a3b8; }
  .cmms-error {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    background: rgba(239, 68, 68, 0.12);
    border: 1px solid rgba(248, 113, 113, 0.35);
    color: #fca5a5;
    border-radius: 12px;
    padding: 11px 13px;
    font-size: 13px;
    line-height: 1.45;
    margin-bottom: 18px;
  }
  .cmms-form { display: flex; flex-direction: column; gap: 18px; }
  .cmms-field { display: flex; flex-direction: column; gap: 7px; }
  .cmms-label-row { display: flex; justify-content: space-between; align-items: center; }
  .cmms-field label { font-size: 13px; font-weight: 500; color: #cbd5e1; }
  .cmms-link { font-size: 12.5px; color: #38bdf8; cursor: pointer; }
  .cmms-link:hover { opacity: 0.8; text-decoration: underline; }
  .cmms-input-wrap { position: relative; display: flex; align-items: center; }
  .cmms-icon { position: absolute; left: 14px; color: #64748b; pointer-events: none; }
  .cmms-input-wrap input {
    width: 100%;
    box-sizing: border-box;
    padding: 12px 14px 12px 42px;
    border-radius: 12px;
    border: 1px solid rgba(148, 163, 184, 0.22);
    background: rgba(2, 6, 23, 0.55);
    color: #f8fafc;
    font-size: 14px;
    outline: none;
    transition: all 0.2s ease;
  }
  .cmms-input-wrap input::placeholder { color: #475569; }
  .cmms-input-wrap input:focus {
    border-color: #38bdf8;
    background: rgba(2, 6, 23, 0.8);
    box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.18);
  }
  .cmms-eye {
    position: absolute;
    right: 12px;
    background: none;
    border: none;
    color: #64748b;
    cursor: pointer;
    padding: 4px;
    display: flex;
    align-items: center;
  }
  .cmms-eye:hover { color: #cbd5e1; }
  .cmms-remember {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    color: #94a3b8;
    cursor: pointer;
    user-select: none;
  }
  .cmms-remember input { accent-color: #0284c7; width: 15px; height: 15px; cursor: pointer; }
  .cmms-btn {
    margin-top: 6px;
    height: 46px;
    border: none;
    border-radius: 12px;
    background: linear-gradient(90deg, #0284c7 0%, #4f46e5 100%);
    color: #ffffff;
    font-size: 14.5px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(56, 189, 248, 0.28);
    transition: transform 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease;
  }
  .cmms-btn:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 12px 30px rgba(79, 70, 229, 0.42);
  }
  .cmms-btn:disabled { opacity: 0.7; cursor: not-allowed; }
  .cmms-spinner {
    width: 16px;
    height: 16px;
    border: 2px solid rgba(255, 255, 255, 0.35);
    border-top-color: #ffffff;
    border-radius: 50%;
    animation: cmms-spin 0.7s linear infinite;
  }
  @keyframes cmms-spin { to { transform: rotate(360deg); } }
  @media (max-width: 900px) {
    .cmms-shell { grid-template-columns: 1fr; padding: 24px; }
    .cmms-left { display: none; }
  }
`;
