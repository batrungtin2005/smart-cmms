import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Schedules from "./Schedules";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

describe("Schedules Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      "user_info",
      JSON.stringify({ fullName: "Admin", role: { name: "ADMIN" } }),
    );
  });

  it("hiển thị danh sách lịch bảo dưỡng và nạp dropdown /assets từ API đã unwrap", async () => {
    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/assets") {
        return Promise.resolve({
          data: [{ id: "a1", assetCode: "CNC-01", name: "Máy CNC 01" }],
        }) as any;
      }
      if (url === "/schedules") {
        return Promise.resolve({
          items: [
            {
              id: "sch-1",
              scheduleCode: "PM-2026-0001",
              assetId: "a1",
              asset: { id: "a1", assetCode: "CNC-01", name: "Máy CNC 01" },
              title: "Thay dầu định kỳ",
              scheduleType: "TIME_BASED",
              priority: "MEDIUM",
              isActive: true,
              revision: 1,
              intervalDays: 30,
              nextDueDate: "2026-12-30",
              advanceNoticeDays: 3,
              evaluation: { due: false, state: "UPCOMING" },
            },
          ],
          meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
        }) as any;
      }
      return Promise.resolve({}) as any;
    });

    render(<Schedules />);

    await waitFor(() => {
      expect(screen.getByText("Thay dầu định kỳ")).toBeInTheDocument();
      expect(screen.getByText("TIME_BASED")).toBeInTheDocument();
      expect(screen.getByText("UPCOMING")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Tạo lịch PM"));
    await waitFor(() => {
      expect(
        screen.getByRole("option", { name: "CNC-01 - Máy CNC 01" }),
      ).toBeInTheDocument();
    });
  });

  it("gọi đúng API tải file mẫu Excel (.xlsx) dưới dạng blob", async () => {
    const createObjectURL = vi.fn(() => "blob:mock-url");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", {
      ...window.URL,
      createObjectURL,
      revokeObjectURL,
    });

    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/assets") {
        return Promise.resolve({ data: [] }) as any;
      }
      if (url === "/schedules") {
        return Promise.resolve({
          items: [],
          meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
        }) as any;
      }
      if (url === "/reading-imports/template") {
        return Promise.resolve(new Blob(["mock-xlsx"])) as any;
      }
      return Promise.resolve({}) as any;
    });

    render(<Schedules />);

    await waitFor(() => {
      expect(screen.getByText("Import Excel")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Import Excel"));
    fireEvent.click(screen.getByText("Tải file mẫu (.xlsx)"));

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/reading-imports/template", {
        responseType: "blob",
      });
      expect(createObjectURL).toHaveBeenCalled();
    });

    vi.unstubAllGlobals();
  });
});
