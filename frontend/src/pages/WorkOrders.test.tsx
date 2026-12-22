import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import WorkOrders from "./WorkOrders";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe("WorkOrders Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      "user_info",
      JSON.stringify({ fullName: "Admin", role: { name: "ADMIN" } }),
    );
  });

  it("gọi /auth/users cho danh sách KTV và hiển thị Work Orders đã unwrap", async () => {
    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/work-orders") {
        return Promise.resolve({
          items: [
            {
              id: "wo-1",
              workOrderCode: "WO-2026-0001",
              title: "Bảo trì máy nén khí",
              type: "CORRECTIVE",
              priority: "HIGH",
              status: "OPEN",
              assetId: "a1",
              createdAt: new Date().toISOString(),
              asset: { id: "a1", assetCode: "MNK-01", name: "Máy nén khí 01" },
            },
          ],
          meta: { total: 1, page: 1, limit: 15, totalPages: 1 },
        });
      }
      if (url === "/assets") {
        return Promise.resolve({
          data: [{ id: "a1", assetCode: "MNK-01", name: "Máy nén khí 01" }],
        });
      }
      if (url === "/parts") {
        return Promise.resolve({
          data: [
            {
              id: "p1",
              partCode: "PT-01",
              name: "Lọc gió",
              unit: "cái",
              currentStock: 10,
            },
          ],
        });
      }
      if (url === "/auth/users") {
        return Promise.resolve({
          items: [
            {
              id: "u1",
              username: "ktv1",
              fullName: "Kỹ thuật viên 1",
              role: { name: "TECHNICIAN" },
              isActive: true,
            },
          ],
        });
      }
      return Promise.resolve({});
    });

    render(<WorkOrders />);

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/auth/users", {
        params: { page: 1, limit: 100 },
      });
      expect(screen.getByText("WO-2026-0001")).toBeInTheDocument();
      expect(screen.getByText("Bảo trì máy nén khí")).toBeInTheDocument();
    });
  });
});
