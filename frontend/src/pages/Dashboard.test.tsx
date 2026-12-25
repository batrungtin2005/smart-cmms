import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "./Dashboard";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
  },
}));

describe("Dashboard Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      "user_info",
      JSON.stringify({ fullName: "Admin", role: { name: "ADMIN" } }),
    );
  });

  it("hiển thị dữ liệu KPI và Work Orders khẩn cấp từ API đã unwrap", async () => {
    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/work-orders") {
        return Promise.resolve({
          items: [
            {
              id: "wo-1",
              workOrderCode: "WO-1001",
              title: "Thay vòng bi trục chính",
              status: "IN_PROGRESS",
              priority: "HIGH",
              asset: { assetCode: "CNC-01", name: "Máy CNC 01" },
            },
          ],
        });
      }
      if (url === "/reports/dashboard") {
        return Promise.resolve({
          assetStatus: [{ status: "ACTIVE", count: 250 }],
          workOrderStatus: [{ status: "OPEN", count: 1000 }],
          workOrderPriority: [{ priority: "HIGH", count: 120 }],
          topFailureAssets: [],
        });
      }
      if (url === "/reports/kpi/mttr-mtbf") {
        return Promise.resolve({
          summary: {
            totalFailures: 10,
            totalRepairTimeHours: 25,
            totalDowntimeHours: 30,
            operatingHours: 500,
            mttrHours: 2.5,
            mtbfHours: 50,
            availabilityPercent: 94.3,
          },
        });
      }
      return Promise.resolve({});
    });

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("WO-1001")).toBeInTheDocument();
      expect(screen.getByText("2.50 giờ")).toBeInTheDocument();
      expect(screen.getByText("50.00 giờ")).toBeInTheDocument();
      expect(screen.getByText("94.3%")).toBeInTheDocument();
    });
  });
});
