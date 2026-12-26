import QRCode from "qrcode";

export interface WatermarkMeta {
  userId: string;
  userName: string;
  nip?: string;
  latitude?: number;
  longitude?: number;
  accuracyM?: number;
  locationName?: string;
  timestamp?: Date;
}

/** Format string QR unik berbasis NIP dan User ID agar mudah dipindai & diverifikasi. */
export function buildUserQrPayload(userId: string, nip?: string): string {
  const cleanNip = (nip ?? "").trim();
  return cleanNip ? `ABSENSIKU|${cleanNip}|${userId}` : `ABSENSIKU|${userId}|${userId}`;
}

/** Memeriksa apakah payload QR cocok dengan NIP atau User ID pengguna. */
export function matchUserQrPayload(scanned: string, userId: string, nip?: string): boolean {
  const raw = scanned.trim();
  if (!raw) return false;
  if (raw === userId || (nip && raw === nip)) return true;
  if (raw.startsWith("ABSENSIKU|")) {
    const parts = raw.split("|");
    return (
      parts.includes(userId) ||
      (Boolean(nip && nip.trim()) && parts.includes(nip!.trim()))
    );
  }
  return false;
}

/** Reverse geocode ringan untuk mendapatkan nama lokasi dari koordinat GPS. */
export async function resolveLocationName(lat: number, lng: number): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}&zoom=17`,
      { signal: controller.signal },
    );
    if (!res.ok) return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const data = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: {
        road?: string;
        suburb?: string;
        village?: string;
        city_district?: string;
        city?: string;
        town?: string;
      };
    };
    const addr = data.address;
    if (addr) {
      const parts = [
        data.name || addr.road,
        addr.suburb || addr.village || addr.city_district,
        addr.city || addr.town,
      ].filter(Boolean);
      if (parts.length > 0) return parts.join(", ");
    }
    if (data.display_name) {
      return data.display_name.split(",").slice(0, 3).join(",").trim();
    }
  } catch {
    // Abaikan jika offline / timeout; fallback ke koordinat.
  } finally {
    window.clearTimeout(timer);
  }
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

/** Menempelkan watermark geofencing (koordinat, nama lokasi, jam) & QR Code pada canvas foto absensi. */
export async function stampAttendanceWatermark(
  canvas: HTMLCanvasElement,
  meta: WatermarkMeta,
): Promise<void> {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const barH = Math.max(96, Math.round(h * 0.22));
  const pad = Math.max(12, Math.round(w * 0.025));

  // Latar gelap semi-transparan di bagian bawah foto
  ctx.save();
  ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
  ctx.fillRect(0, h - barH, w, barH);

  // QR code di sisi kanan watermark
  const qrSize = Math.max(68, barH - pad * 2);
  const qrPayload = buildUserQrPayload(meta.userId, meta.nip);
  try {
    const qrCanvas = document.createElement("canvas");
    await QRCode.toCanvas(qrCanvas, qrPayload, {
      width: qrSize,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    const qrX = w - qrSize - pad;
    const qrY = h - barH + Math.round((barH - qrSize) / 2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6);
    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
  } catch {
    // Jika QR gagal dibuat, lanjutkan tulis teks watermark.
  }

  // Teks info di sisi kiri
  const now = meta.timestamp ?? new Date();
  const timeText = now.toLocaleString("id-ID", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const nipLabel = meta.nip ? `NIP: ${meta.nip}` : `ID: ${meta.userId.slice(-6)}`;
  const coordText =
    meta.latitude != null && meta.longitude != null
      ? `${meta.latitude.toFixed(6)}, ${meta.longitude.toFixed(6)}${meta.accuracyM != null ? ` (±${Math.round(meta.accuracyM)} m)` : ""}`
      : "Koordinat tidak tersedia";
  const locText = meta.locationName?.trim() || "Lokasi GPS";

  const maxTextW = Math.max(120, w - qrSize - pad * 3);
  const baseFont = Math.max(11, Math.min(16, Math.round(barH * 0.14)));
  const startY = h - barH + pad + baseFont;
  const lineH = Math.round(baseFont * 1.42);

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f472b6";
  ctx.font = `700 ${baseFont}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(`${meta.userName} · ${nipLabel}`, pad, startY, maxTextW);

  ctx.fillStyle = "#ffffff";
  ctx.font = `600 ${Math.max(10, baseFont - 1)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(`Waktu: ${timeText} WIB`, pad, startY + lineH, maxTextW);
  ctx.fillText(`Lokasi: ${locText}`, pad, startY + lineH * 2, maxTextW);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = `500 ${Math.max(10, baseFont - 2)}px ui-monospace, monospace`;
  ctx.fillText(`GPS: ${coordText}`, pad, startY + lineH * 3, maxTextW);

  ctx.restore();
}

