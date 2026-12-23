/** 认证相关 API。 */
import { http } from "./http";
import type { UserInfo } from "@/types";

export interface LoginResponse {
  token: string;
  username: string;
  display_name: string;
  role: "admin" | "operator";
  expires_in: number;
}

export async function login(
  username: string,
  password: string,
): Promise<LoginResponse> {
  return http.post<LoginResponse, { username: string; password: string }>(
    "/auth/login",
    { username, password },
  );
}

export async function logout(): Promise<{ ok: boolean }> {
  return http.post<{ ok: boolean }>("/auth/logout");
}

export async function fetchMe(): Promise<UserInfo> {
  return http.get<UserInfo>("/auth/me");
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  return http.post<{ ok: boolean }>("/auth/password", {
    old_password: oldPassword,
    new_password: newPassword,
  });
}
