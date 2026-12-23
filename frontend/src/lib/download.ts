/** 浏览器文件下载辅助 —— 把后端返回的 Blob 落盘。 */

/**
 * 触发浏览器下载。
 * @param blob 文件内容
 * @param filename 建议文件名
 */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 延迟释放，避免部分浏览器下载被中断
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** 从 Content-Disposition 里解析文件名，失败则用兜底名。 */
export function filenameFromDisposition(
  disposition: string | undefined,
  fallback: string,
): string {
  if (!disposition) return fallback;
  const starMatch = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (starMatch) {
    try {
      return decodeURIComponent(starMatch[1]);
    } catch {
      /* 编码异常时退回普通 filename */
    }
  }
  const plainMatch = /filename="?([^";]+)"?/i.exec(disposition);
  return plainMatch ? plainMatch[1] : fallback;
}
