/** Menampilkan tautan/unggahan sebagai link yang aman dibuka; kosong → "-". */
export default function LinkValue({ url }: { url?: string }) {
  if (!url) return <>-</>;
  const safe = /^(https?:\/\/|\/api\/uploads\/document\/)/i.test(url);
  return safe ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-[#fa1fa6] hover:underline">
      {url}
    </a>
  ) : (
    <span className="break-all">{url}</span>
  );
}
