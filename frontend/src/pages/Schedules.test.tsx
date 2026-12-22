import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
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

  it("hiển thị danh sách lịch bảo dưỡng từ API đã unwrap", async () => {
    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/assets") {
        return Promise.resolve({
          data: [{ id: "a1", assetCode: "CNC-01", name: "Máy CNC 01" }],
        });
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
        });
      }
      return Promise.resolve({});
    });

    render(<Schedules />);

    await waitFor(() => {
      expect(screen.getByText("Thay dầu định kỳ")).toBeInTheDocument();
      expect(screen.getByText("TIME_BASED")).toBeInTheDocument();
      expect(screen.getByText("UPCOMING")).toBeInTheDocument();
    });
  });
});
