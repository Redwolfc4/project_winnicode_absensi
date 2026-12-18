"use client";

import { useMutation } from "@tanstack/react-query";
import { FormEvent, useEffect, useRef, useState } from "react";
import { getDictionary } from "../languages";
import { apiFetch } from "../lib/api";
import { useLanguage } from "../lib/useLanguage";
import { AskRequestSchema, AskResponseDtoSchema, fromAskResponse, type AskRequestDto } from "../dto";
import type { ChatMessage } from "../types/components/SupportChatBubble";
import ResponseAlert from "./ResponseAlert";
import BaseModal from "./ui/BaseModal";
import { useFloatingDrag } from "./useFloatingDrag";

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
  const [message, setMessage] = useState<ChatMessage | null>(null);
  const [askName, setAskName] = useState("");
  const [askEmail, setAskEmail] = useState("");
  const [askMsg, setAskMsg] = useState("");

  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);

  const drag = useFloatingDrag();

  const askMutation = useMutation({
    meta: { silent: true }, // balasan tampil inline di bubble
    mutationFn: async (payload: AskRequestDto) =>
      fromAskResponse(
        await apiFetch("/api/ask", {
          method: "POST",
          body: JSON.stringify(payload),
        }, AskResponseDtoSchema),
      ),
    onSuccess: (res) => {
      setMessage({ type: "ok", text: `${res.message} (${t.ticketLabel}: ${res.ticketNo})` });
      setAskMsg("");
    },
    onError: (err: Error) => setMessage({ type: "err", text: err.message }),
  });

  useEffect(() => {
    if (open) firstFieldRef.current?.focus();
  }, [open]);

  const handleAsk = (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const parsed = AskRequestSchema.safeParse({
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
        onClick={() => {
          if (!drag.consumeClick()) setOpen((value) => !value);
        }}
        {...drag.pointerHandlers}
        style={drag.buttonStyle}
        aria-label={open ? dict.common.close : t.tabAsk}
        aria-expanded={open}
        aria-controls="support-chat-panel"
        className="fixed bottom-5 right-5 z-50 flex h-14 w-14 touch-none select-none cursor-grab active:cursor-grabbing items-center justify-center rounded-full bg-[#ff66c4] text-white shadow-xl transition hover:bg-[#fa1fa6] focus:outline-none focus:ring-2 focus:ring-[#ff66c4] focus:ring-offset-2 dark:focus:ring-offset-slate-950"
      >
        {open ? <CloseIcon /> : <ChatIcon />}
      </button>

      <BaseModal
        id="support-chat-panel"
        open={open}
        onClose={() => setOpen(false)}
        triggerRef={triggerRef}
        title={t.tabAsk}
        closeLabel={dict.common.close}
        style={drag.panelStyleFor(384)}
        className="bottom-24 right-4 w-[calc(100vw-2rem)] max-w-sm"
        returnFocus={false}
      >
          <div className="max-h-[70vh] space-y-3 overflow-y-auto">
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
      </BaseModal>
    </>
  );
}
