/**
 * HTTP 客户端 —— 基于 axios 的薄封装。
 *
 * 统一处理：
 *   1. 自动附带 Bearer 令牌；
 *   2. 令牌滑动续期（响应头 `X-Refresh-Token`）；
 *   3. 401 时派发全局事件，让路由层跳登录页；
 *   4. 业务错误统一抛出 `ApiError`（带后端 detail 文案）。
 */
import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
} from "axios";

import {
  UNAUTHORIZED_EVENT,
  getToken,
  refreshToken,
} from "@/lib/auth";
import { SessionExpiredError } from "@/lib/errors";
import { filenameFromDisposition } from "@/lib/download";

const BASE_URL =
  (import.meta.env.VITE_API_BASE as string | undefined) ?? "/api";

/** 后端返回的业务错误 */
export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

const instance: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 30_000,
  headers: { "Content-Type": "application/json" },
});

// ─── 请求拦截：附加令牌 ──────────────────────────────────────────────────────
instance.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.set("Authorization", `Bearer ${token}`);
  }
  return config;
});

// ─── 响应拦截：续期 + 错误归一 ──────────────────────────────────────────────
instance.interceptors.response.use(
  (response) => {
    // 滑动续期：后端在每个成功响应里回传新令牌
    const renewed = response.headers?.["x-refresh-token"];
    if (typeof renewed === "string" && renewed) {
      refreshToken(renewed);
    }
    return response;
  },
  (error: AxiosError) => {
    const status = error.response?.status ?? 0;

    if (status === 401) {
      // 会话失效 —— 派发事件让 App 层统一跳转
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
      return Promise.reject(new SessionExpiredError());
    }

    const payload = error.response?.data as
      | { detail?: unknown; message?: unknown }
      | undefined;
    let detail = "请求失败，请稍后重试";
    if (typeof payload?.detail === "string") {
      detail = payload.detail;
    } else if (Array.isArray(payload?.detail)) {
      // FastAPI 参数校验错误
      const first = payload.detail[0] as { msg?: string };
      detail = first?.msg ? `${first.msg}` : detail;
    } else if (typeof payload?.message === "string") {
      detail = payload.message;
    } else if (error.message) {
      detail =
        error.code === "ECONNABORTED"
          ? "请求超时，请检查网络或后端服务"
          : error.message;
    }

    return Promise.reject(new ApiError(status, detail));
  },
);

/** 把 axios 的通用调用收敛成 get/post/patch/delete 四个方法。 */
export const http = {
  async get<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const resp = await instance.get<T>(url, config);
    return resp.data;
  },
  async post<T = unknown, B = unknown>(
    url: string,
    data?: B,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const resp = await instance.post<T>(url, data, config);
    return resp.data;
  },
  async patch<T = unknown, B = unknown>(
    url: string,
    data?: B,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const resp = await instance.patch<T>(url, data, config);
    return resp.data;
  },
  async delete<T = unknown>(
    url: string,
    config?: AxiosRequestConfig,
  ): Promise<T> {
    const resp = await instance.delete<T>(url, config);
    return resp.data;
  },
  /**
   * 二进制下载 —— 返回 Blob 与服务端建议的文件名。
   * 用于 Excel 模板 / 导出，文件名取自 `Content-Disposition`。
   */
  async getBlob(
    url: string,
    params?: Record<string, unknown>,
    fallbackName = "download.xlsx",
  ): Promise<{ blob: Blob; filename: string }> {
    const resp = await instance.get<Blob>(url, {
      params,
      responseType: "blob",
    });
    const disposition =
      (resp.headers?.["content-disposition"] as string | undefined) ?? undefined;
    return {
      blob: resp.data,
      filename: filenameFromDisposition(disposition, fallbackName),
    };
  },
};

export default http;
