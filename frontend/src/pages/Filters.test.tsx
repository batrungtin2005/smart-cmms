import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Assets from "./Assets";
import WorkOrders from "./WorkOrders";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe("Bộ lọc trang Assets & WorkOrders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("Assets: gọi API /assets kèm tham số search, status và locationId khi người dùng lọc", async () => {
    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/locations/tree") {
        return Promise.resolve([
          {
            id: "loc-1",
            code: "XUONG-A",
            name: "Xưởng Cơ Khí A",
            parentId: null,
            assetCount: 5,
            children: [],
          },
        ]) as any;
      }
      if (url === "/assets") {
        return Promise.resolve({
          data: [
            {
              id: "ast-1",
              assetCode: "AST-001",
              name: "Máy phay CNC",
              category: "Cơ khí",
              status: "OPERATIONAL",
            },
          ],
          meta: { total: 1, totalPages: 1 },
        }) as any;
      }
      return Promise.resolve([]) as any;
    });

    render(<Assets />);

    await waitFor(() => {
      expect(screen.getByText("AST-001")).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(
      "Tìm theo mã (AST-001), tên máy, model, hãng SX, seri...",
    );
    fireEvent.change(searchInput, { target: { value: "CNC" } });

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenLastCalledWith("/assets", {
        params: { page: 1, limit: 10, search: "CNC" },
      });
    });

    const statusSelect = screen.getByDisplayValue("Tất cả trạng thái");
    fireEvent.change(statusSelect, { target: { value: "DOWN" } });

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenLastCalledWith("/assets", {
        params: { page: 1, limit: 10, search: "CNC", status: "DOWN" },
      });
    });

    fireEvent.click(screen.getByText("Xưởng Cơ Khí A"));

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenLastCalledWith("/assets", {
        params: {
          page: 1,
          limit: 10,
          search: "CNC",
          status: "DOWN",
          locationId: "loc-1",
        },
      });
    });
  });

  it("WorkOrders: gọi API /work-orders kèm tham số search, status và priority khi lọc", async () => {
    localStorage.setItem(
      "user_info",
      JSON.stringify({ id: "u1", username: "admin", role: { name: "ADMIN" } }),
    );

    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/work-orders") {
        return Promise.resolve({
          items: [
            {
              id: "wo-1",
              workOrderCode: "WO-2026-001",
              title: "Sửa động cơ băng tải",
              type: "CORRECTIVE",
              priority: "HIGH",
              status: "OPEN",
              assetId: "ast-1",
              createdAt: "2026-12-10T08:00:00.000Z",
            },
          ],
          meta: { total: 1, totalPages: 1 },
        }) as any;
      }
      if (url === "/assets" || url === "/parts") {
        return Promise.resolve({ data: [], meta: { total: 0 } }) as any;
      }
      return Promise.resolve({ items: [] }) as any;
    });

    render(<WorkOrders />);

    await waitFor(() => {
      expect(screen.getByText("Sửa động cơ băng tải")).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(
      "Tìm mã phiếu hoặc tiêu đề...",
    );
    fireEvent.change(searchInput, { target: { value: "băng tải" } });

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/work-orders", {
        params: { page: 1, limit: 15, search: "băng tải" },
      });
    });

    const statusSelect = screen.getByDisplayValue("Tất cả trạng thái");
    fireEvent.change(statusSelect, { target: { value: "IN_PROGRESS" } });

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/work-orders", {
        params: {
          page: 1,
          limit: 15,
          search: "băng tải",
          status: "IN_PROGRESS",
        },
      });
    });

    const prioritySelect = screen.getByDisplayValue("Tất cả ưu tiên");
    fireEvent.change(prioritySelect, { target: { value: "CRITICAL" } });

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/work-orders", {
        params: {
          page: 1,
          limit: 15,
          search: "băng tải",
          status: "IN_PROGRESS",
          priority: "CRITICAL",
        },
      });
    });
  });
});
