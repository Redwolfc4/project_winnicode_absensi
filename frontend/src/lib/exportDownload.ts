import { withLocaleHeader } from "./api";

/** URL unduhan export: baris terpilih bila ada, selain itu mengikuti filter aktif. */
export function buildExportUrl(
  basePath: string,
  format: "csv" | "xlsx",
  selectedKeys: ReadonlySet<string>,
  params: Record<string, string | undefined>,
): string {
  const search = new URLSearchParams();
  search.set("format", format);
  if (selectedKeys.size > 0) {
    search.set("ids", [...selectedKeys].join(","));
  } else {
    for (const [name, value] of Object.entries(params)) {
      if (value) search.set(name, value);
    }
  }
  return `${basePath}?${search.toString()}`;
}

function filenameFromDisposition(header: string | null, url: string): string {
  const match = header?.match(/filename="?([^";]+)"?/i);
  if (match?.[1]) return match[1];
  try {
    const parsed = new URL(url, window.location.href);
    const format = parsed.searchParams.get("format");
    return format === "xlsx" ? "export.xlsx" : "export.csv";
  } catch {
    return "export.csv";
  }
}

/**
 * Unduh lewat fetch (bukan navigasi langsung) supaya access token yang kedaluwarsa
 * bisa diperbarui sekali lewat refresh token sebelum mengulang permintaan.
 */
export async function downloadExport(url: string): Promise<void> {
  const attempt = () =>
    fetch(url, { headers: withLocaleHeader(), credentials: "same-origin" });
  let res = await attempt();
  if (res.status === 401) {
    const refreshed = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: withLocaleHeader(undefined, "POST"),
      credentials: "same-origin",
    }).catch(() => null);
    if (refreshed?.ok) res = await attempt();
  }
  if (!res.ok) return;
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filenameFromDisposition(res.headers.get("content-disposition"), url);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
