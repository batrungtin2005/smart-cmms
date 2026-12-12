import { describe, it, expect, beforeEach } from "vitest";
import apiClient from "./api-client";

describe("apiClient interceptors", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("tự động gắn Bearer token vào header Authorization khi có access_token", async () => {
    localStorage.setItem("access_token", "mock-jwt-token-123");
    const requestHandler = (apiClient.interceptors.request as any).handlers[0]
      .fulfilled;

    const config = await requestHandler({ headers: {} });
    expect(config.headers.Authorization).toBe("Bearer mock-jwt-token-123");
  });

  it("không gắn header Authorization khi chưa đăng nhập", async () => {
    const requestHandler = (apiClient.interceptors.request as any).handlers[0]
      .fulfilled;

    const config = await requestHandler({ headers: {} });
    expect(config.headers.Authorization).toBeUndefined();
  });

  it("tự động bóc tách response.data.data khi backend trả về wrapper { success, data }", () => {
    const responseHandler = (apiClient.interceptors.response as any).handlers[0]
      .fulfilled;
    const rawResponse = {
      data: {
        success: true,
        data: { items: [{ id: "1" }], total: 1 },
      },
    };

    const result = responseHandler(rawResponse);
    expect(result).toEqual({ items: [{ id: "1" }], total: 1 });
  });

  it("xóa access_token và user_info khi gặp lỗi 401 Unauthorized", async () => {
    localStorage.setItem("access_token", "expired-token");
    localStorage.setItem("user_info", '{"username":"admin"}');
    window.history.pushState({}, "", "/login");

    const errorHandler = (apiClient.interceptors.response as any).handlers[0]
      .rejected;
    await expect(errorHandler({ response: { status: 401 } })).rejects.toEqual({
      response: { status: 401 },
    });

    expect(localStorage.getItem("access_token")).toBeNull();
    expect(localStorage.getItem("user_info")).toBeNull();
  });
});
