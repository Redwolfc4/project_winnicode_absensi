"use client";

import { useRef, useState } from "react";
import { getDictionary } from "../../languages";
import { DOCUMENT_URL_PREFIX, validateDocument, uploadDocument } from "../../lib/uploads";
import { useLanguage } from "../../lib/useLanguage";
import type { LinkOrUploadFieldProps } from "../../types/components/ui/form";
import type { LinkOrUploadMode } from "../../types/components/ui/LinkOrUploadField";
import { fieldInputClass } from "./FormField";
import FormHelper from "./FormHelper";

/** Field berisi tautan ATAU file unggahan (MinIO). Nilai akhirnya selalu satu string: URL tautan atau URL unggahan. */
export default function LinkOrUploadField({ name, value, onChange, id, invalid, describedBy }: LinkOrUploadFieldProps) {
  const dict = getDictionary(useLanguage());
  const t = dict.forms.upload;
  const uploaded = value.startsWith(DOCUMENT_URL_PREFIX);
  const [mode, setMode] = useState<LinkOrUploadMode>(uploaded ? "file" : "link");
  const [linkText, setLinkText] = useState(uploaded ? "" : value);
  const [fileUrl, setFileUrl] = useState(uploaded ? value : "");
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const switchMode = (next: LinkOrUploadMode) => {
    setMode(next);
    setProblem("");
    onChange(next === "link" ? linkText : fileUrl);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const invalid = validateDocument(file);
    if (invalid) {
      setProblem(dict.forms.err[invalid]);
      return;
    }
    setProblem("");
    setBusy(true);
    try {
      const url = await uploadDocument(file);
      setFileUrl(url);
      setFileName(file.name);
      onChange(url);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : dict.common.failed);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const tab = (m: LinkOrUploadMode, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === m}
      onClick={() => switchMode(m)}
      className={`rounded-lg px-3 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] ${
        mode === m ? "bg-[#ff66c4] text-white" : "border border-slate-300 dark:border-slate-700"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label={dict.forms.label.link} className="flex gap-2">
        {tab("link", t.link)}
        {tab("file", t.file)}
      </div>

      {mode === "link" ? (
        <input
          id={id}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          name={name}
          type="text"
          inputMode="url"
          value={linkText}
          maxLength={500}
          placeholder={t.urlPlaceholder}
          onChange={(e) => {
            setLinkText(e.target.value);
            onChange(e.target.value);
          }}
          className={fieldInputClass(invalid)}
        />
      ) : (
        <div className="space-y-1.5">
          <input
            ref={fileRef}
            type="file"
            tabIndex={-1}
            hidden
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <button
            id={id}
            data-invalid={invalid}
            aria-describedby={describedBy}
            name={name}
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ff66c4] disabled:opacity-50 data-[invalid=true]:border-rose-500 dark:border-slate-600 dark:hover:bg-slate-800"
          >
            {busy ? t.uploading : fileUrl ? (fileName || t.done) : t.choose}
          </button>
          {fileUrl && !busy && (
            <p className="flex items-center gap-3 text-xs">
              <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-[#fa1fa6] hover:underline">
                {t.open}
              </a>
              <button
                type="button"
                onClick={() => {
                  setFileUrl("");
                  setFileName("");
                  onChange("");
                }}
                className="text-rose-600 hover:underline"
              >
                {t.remove}
              </button>
            </p>
          )}
          <FormHelper variant="note">{t.hint}</FormHelper>
        </div>
      )}
      {problem && <FormHelper variant="invalid">{problem}</FormHelper>}
    </div>
  );
}
