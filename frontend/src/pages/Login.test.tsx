import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Login from "./Login";
import apiClient from "../services/api-client";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual =
    await vi.importActual<typeof import("react-router-dom")>(
      "react-router-dom",
    );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../services/api-client", () => ({
  default: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

describe("Login Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("hiển thị đầy đủ form đăng nhập Smart CMMS", () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );

    expect(screen.getByText("Smart CMMS")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("admin@zentech.vn")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("••••••••")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Đăng nhập" }),
    ).toBeInTheDocument();
  });

  it("đăng nhập thành công, lưu token + user_info và chuyển hướng về trang chủ", async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      access_token: "valid-token-xyz",
    });
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      id: "u1",
      username: "admin",
      role: { name: "ADMIN" },
    });

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("admin@zentech.vn"), {
      target: { value: "admin@zentech.vn" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), {
      target: { value: "Admin@123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith("/auth/login", {
        username: "admin@zentech.vn",
        password: "Admin@123",
      });
      expect(localStorage.getItem("access_token")).toBe("valid-token-xyz");
      expect(localStorage.getItem("user_info")).toContain("ADMIN");
      expect(mockNavigate).toHaveBeenCalledWith("/");
    });
  });

  it("hiển thị thông báo lỗi khi sai tài khoản hoặc mật khẩu", async () => {
    vi.mocked(apiClient.post).mockRejectedValueOnce({
      response: { data: { message: "Email hoặc mật khẩu không đúng" } },
    });

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByPlaceholderText("admin@zentech.vn"), {
      target: { value: "wrong@zentech.vn" },
    });
    fireEvent.change(screen.getByPlaceholderText("••••••••"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(
      await screen.findByText("Email hoặc mật khẩu không đúng"),
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
