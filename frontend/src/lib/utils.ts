import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合并 Tailwind className，自动去重 + 后写覆盖前写。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
