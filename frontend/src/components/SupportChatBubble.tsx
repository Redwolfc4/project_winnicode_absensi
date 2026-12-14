"use client";

import { useMutation } from "@tanstack/react-query";
import { FormEvent, useEffect, useRef, useState } from "react";
import { getDictionary } from "../languages";
import { apiFetch } from "../lib/api";
import { AskSchema } from "../lib/schemas";
import { useLanguage } from "../lib/useLanguage";
import ResponseAlert from "./ResponseAlert";

function ChatIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6"
      aria-hidden="true"
    >
      <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.7 9.7 0 0 1-2.6-.4L4 21l1.5-4.1A8.2 8.2 0 0 1 4.1 11.5 8.4 8.4 0 0 1 12.5 3 8.4 8.4 0 0 1 21 11.5z" />
      <path d="M8.5 11.5h.01" />
      <path d="M12 11.5h.01" />
      <path d="M15.5 11.5h.01" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className="h-4 w-4"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export default function SupportChatBubble() {
  const language = useLanguage();
  const dict = getDictionary(language);
  const t = dict.signIn;

  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [askName, setAskName] = useState("");
  const [askEmail, setAskEmail] = useState("");
  const [askMsg, setAskMsg] = useState("");

  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const askMutation = useMutation({
    mutationFn: (payload: { name: string; email: string; message: string }) =>
      apiFetch<{ no_ticket?: string; msg?: string }>("/api/ask", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setMessage({ type: "ok", text: `${res.msg} (${t.ticketLabel}: ${res.no_ticket})` });
      setAskMsg("");
    },
    onError: (err: Error) => setMessage({ type: "err", text: err.message }),
  });

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    firstFieldRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const handleAsk = (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const parsed = AskSchema.safeParse({
      name: askName,
      email: askEmail,
      message: askMsg,
    });
    if (!parsed.success) {
      setMessage({
        type: "err",
        text: parsed.error.issues[0]?.message || dict.common.invalidInput,
      });
      return;
    }
    askMutation.mutate(parsed.data);
  };

  const busy = askMutation.isPending;
  const response =
    message &&
    ({ type: message.type === "ok" ? "success" : "error", message: message.text } as const);

  const inputClass =
    "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ff66c4]";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={open ? dict.common.close : t.tabAsk}
        aria-expanded={open}
        aria-controls="support-chat-panel"
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#ff66c4] text-white shadow-xl transition hover:bg-[#fa1fa6] focus:outline-none focus:ring-2 focus:ring-[#ff66c4] focus:ring-offset-2 dark:focus:ring-offset-slate-950"
      >
        {open ? <CloseIcon /> : <ChatIcon />}
      </button>

      {open && (
        <div
          id="support-chat-panel"
          role="dialog"
          aria-labelledby="support-chat-title"
          className="fixed bottom-24 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between bg-gradient-to-r from-[#ff66c4] to-[#fa1fa6] px-4 py-3 text-white">
            <h2 id="support-chat-title" className="text-sm font-bold">
              {t.tabAsk}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={dict.common.close}
              className="rounded-lg p-1.5 transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white"
            >
              <CloseIcon />
            </button>
          </div>

          <div className="max-h-[70vh] space-y-3 overflow-y-auto p-4">
            <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-slate-100 px-3.5 py-2.5 text-sm leading-relaxed text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {t.chatIntro}
            </div>

            <ResponseAlert response={response ?? null} />

            <form onSubmit={handleAsk} className="space-y-2.5">
              <input
                ref={firstFieldRef}
                type="text"
                required
                value={askName}
                onChange={(event) => setAskName(event.target.value)}
                placeholder={t.askNamePlaceholder}
                aria-label={dict.common.name}
                className={inputClass}
              />
              <input
                type="email"
                required
                value={askEmail}
                onChange={(event) => setAskEmail(event.target.value)}
                placeholder={t.askEmailPlaceholder}
                aria-label={dict.common.email}
                className={inputClass}
              />
              <textarea
                required
                rows={3}
                value={askMsg}
                onChange={(event) => setAskMsg(event.target.value)}
                placeholder={t.askMessagePlaceholder}
                aria-label={t.askMessagePlaceholder}
                className={`${inputClass} resize-none`}
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#ff66c4] py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#fa1fa6] disabled:opacity-60"
              >
                {busy ? t.submittingAsk : t.submitAsk}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
