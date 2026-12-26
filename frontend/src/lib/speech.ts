import type { Language } from "../languages";

const SPEECH_LANG: Record<Language, string> = {
  id: "id-ID",
  en: "en-US",
  zh: "zh-CN",
};

let activeAudio: HTMLAudioElement | null = null;

function speakWithBrowser(text: string, language: Language): void {
  if (typeof window === "undefined") return;
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;

  const clean = text.trim();
  if (!clean) return;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = SPEECH_LANG[language] ?? "id-ID";
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Abaikan jika browser memblokir autoplay audio sebelum interaksi pengguna.
  }
}

/**
 * Memutar audio instruksi pre-generated (Gemini TTS) dari `/audio/{lang}/{key}.wav`,
 * dengan fallback otomatis ke Web Speech API bawaan browser jika file belum tersedia.
 */
export function speakInstruction(text: string, language: Language, key?: string): void {
  if (typeof window === "undefined") return;
  stopSpeaking();

  if (key) {
    try {
      const audio = new Audio(`/audio/${language}/${key}.wav`);
      activeAudio = audio;
      const fallback = () => {
        if (activeAudio === audio) activeAudio = null;
        speakWithBrowser(text, language);
      };
      audio.onerror = fallback;
      audio.play().catch(fallback);
      return;
    } catch {
      // Lanjut ke fallback browser TTS.
    }
  }

  speakWithBrowser(text, language);
}

export function stopSpeaking(): void {
  if (typeof window === "undefined") return;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Abaikan error cleanup.
    }
  }
}
