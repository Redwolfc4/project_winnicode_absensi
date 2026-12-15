/** Hanya menyisakan digit 0-9 (untuk input yang hanya menerima angka). */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Mencegah karakter non-digit masuk saat mengetik. Tombol kontrol (Backspace, panah,
 * Ctrl/Cmd kombinasi) tetap berfungsi. Paste dan drop disaring oleh onChange.
 */
export function blockNonDigitKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; preventDefault: () => void }) {
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !/\d/.test(e.key)) {
    e.preventDefault();
  }
}
