import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MaterialRequests from "./MaterialRequests";
import apiClient from "../services/api-client";

vi.mock("../services/api-client", () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

describe("MaterialRequests Page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem(
      "user_info",
      JSON.stringify({ id: "wk1", username: "thukho01", role: { name: "WAREHOUSE_KEEPER" } }),
    );
  });

  it("hiển thị đúng danh sách phụ tùng từ items[].part, tồn kho, người yêu cầu và gửi chỉ { reason } khi từ chối", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({
      items: [
        {
          id: "mr-1",
          status: "PENDING",
          notes: "Thay gấp trong ca sáng",
          workOrder: {
            id: "wo-1",
            workOrderCode: "WO-101",
            title: "Bảo dưỡng CNC",
          },
          requestedBy: {
            id: "tech-1",
            username: "ktv01",
            fullName: "Nguyễn Văn A",
          },
          items: [
            {
              id: "line-1",
              partId: "p-1",
              quantity: 3,
              part: {
                id: "p-1",
                partCode: "PRT-001",
                name: "Vòng bi SKF 6205",
                unit: "Cái",
                currentStock: 2,
              },
            },
          ],
        },
        {
          id: "mr-2",
          status: "REJECTED",
          resolutionReason: "Kho đang tạm hết hàng",
          workOrder: {
            id: "wo-2",
            workOrderCode: "WO-102",
            title: "Sửa máy nén khí",
          },
          items: [
            {
              id: "line-2",
              partId: "p-2",
              quantity: 1,
              part: {
                id: "p-2",
                partCode: "PRT-002",
                name: "Lọc gió",
                unit: "Bộ",
                currentStock: 0,
              },
            },
          ],
        },
      ],
      meta: { total: 2, page: 1, limit: 20, totalPages: 1 },
    });
    vi.mocked(apiClient.patch).mockResolvedValueOnce({});

    render(
      <MemoryRouter>
        <MaterialRequests />
      </MemoryRouter>,
    );

    expect(await screen.findByText("PRT-001")).toBeInTheDocument();
    expect(screen.getByText("Vòng bi SKF 6205")).toBeInTheDocument();
    expect(screen.getByText("3 Cái")).toBeInTheDocument();
    expect(screen.getByText("Tồn: 2 Cái")).toBeInTheDocument();
    expect(screen.getByText("Nguyễn Văn A")).toBeInTheDocument();
    expect(
      screen.getByText("Lý do từ chối: Kho đang tạm hết hàng"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Từ chối" }));
    fireEvent.change(
      screen.getByPlaceholderText(
        "Ví dụ: Không đủ tồn kho, vui lòng chờ nhập bổ sung...",
      ),
      { target: { value: "Thiếu 1 cái" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận từ chối" }));

    await waitFor(() => {
      expect(apiClient.patch).toHaveBeenCalledWith(
        "/material-requests/mr-1/reject",
        { reason: "Thiếu 1 cái" },
      );
    });
  });
});
