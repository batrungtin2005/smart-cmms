import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Reports from "./Reports";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
  },
}));

describe("Reports Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hiển thị dữ liệu KPI và top thiết bị từ API đã unwrap", async () => {
    vi.mocked(apiClient.get).mockImplementation((url: string) => {
      if (url === "/reports/dashboard") {
        return Promise.resolve({
          topFailureAssets: [
            {
              asset_id: "a1",
              asset_code: "CNC-01",
              name: "Máy CNC 01",
              failures: 5,
            },
          ],
          topConsumedParts: [
            {
              id: "p1",
              part_code: "PT-01",
              name: "Vòng bi 6204",
              unit: "cái",
              quantity: 10,
              cost: 500000,
            },
          ],
        });
      }
      if (url === "/reports/kpi/mttr-mtbf") {
        return Promise.resolve({
          summary: {
            totalFailures: 5,
            totalRepairTimeHours: 10,
            totalDowntimeHours: 12,
            operatingHours: 200,
            mttrHours: 2.0,
            mtbfHours: 40.0,
            missingMeterAssets: 0,
          },
          items: [
            {
              assetId: "a1",
              assetCode: "CNC-01",
              assetName: "Máy CNC 01",
              totalFailures: 5,
              totalRepairTimeHours: 10,
              totalDowntimeHours: 12,
              operatingHours: 200,
              mttrHours: 2.0,
              mtbfHours: 40.0,
            },
          ],
          meta: { total: 1, page: 1, limit: 20 },
        });
      }
      return Promise.resolve({});
    });

    render(<Reports />);

    await waitFor(() => {
      expect(screen.getAllByText("CNC-01").length).toBeGreaterThan(0);
      expect(screen.getByText("Vòng bi 6204")).toBeInTheDocument();
      expect(screen.getByText("5 sự cố")).toBeInTheDocument();
    });
  });

  it("báo lỗi khi chọn Đến ngày trùng với Từ ngày", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({});

    render(<Reports />);

    fireEvent.change(screen.getByLabelText("Từ ngày:"), {
      target: { value: "2026-12-10" },
    });
    fireEvent.change(screen.getByLabelText("Đến ngày:"), {
      target: { value: "2026-12-10" },
    });

    expect(
      await screen.findByText(
        "Đến ngày phải lớn hơn Từ ngày (không được trùng hoặc nhỏ hơn).",
      ),
    ).toBeInTheDocument();
  });
});
