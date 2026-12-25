import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Layout from "./Layout";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

describe("Layout Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      "user_info",
      JSON.stringify({ fullName: "Nguyễn Hoàng Bảo", role: { name: "ADMIN" } }),
    );
  });

  it("hiển thị đúng số thông báo chưa đọc từ API đã unwrap", async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({
      items: [
        {
          id: "n1",
          type: "WORK_ORDER_OVERDUE",
          title: "Phiếu WO-001 quá hạn",
          body: "Cần xử lý ngay",
          is_read: false,
          created_at: new Date().toISOString(),
        },
      ],
      unread: 3,
    });

    render(
      <MemoryRouter>
        <Layout />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/notifications", {
        params: { page: 1, limit: 20 },
      });
      expect(screen.getByText("3")).toBeInTheDocument();
    });
  });
});
