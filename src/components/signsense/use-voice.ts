import { useCallback, useMemo, useEffect, useRef, useState } from "react";

type Preference = "default" | "male" | "female";
const key = "signsense.voice.v1";
const defaults = { preference: "default" as Preference, rate: 1, name: "" };

// The Web Speech API exposes voice names and languages, but no gender field.
const names = {
  female:
    /\b(female|zira|samantha|susan|hazel|heera|veena|karen|moira|tessa|aria|jenny|sonia|neerja|natasha|ava|emma|sara|allison|victoria|serena)\b/i,
  male: /\b(male|david|mark|george|ravi|rishi|daniel|alex|fred|aaron|james|guy|ryan|prabhat|christopher|andrew|brian|eric|tom|oliver)\b/i,
};

function choose(voices: SpeechSynthesisVoice[], options: typeof defaults) {
  if (options.name) return voices.find((v) => v.voiceURI === options.name);
  const preference = options.preference;
  if (preference === "default") return;
  return voices
    .filter((v) => /^en\b/i.test(v.lang) && names[preference].test(v.name))
    .sort(
      (a, b) =>
        Number(b.localService) - Number(a.localService) ||
        Number(b.lang === navigator.language) - Number(a.lang === navigator.language),
    )[0];
}

export function useVoice() {
  const [options, setOptions] = useState(defaults);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [message, setMessage] = useState("");
  const [playing, setPlaying] = useState(false);
  const latest = useRef<SpeechSynthesisUtterance | null>(null);
  const selected = useMemo(() => choose(voices, options), [voices, options]);
  const current = useRef({ options, selected });
  current.current = { options, selected };

  const stopVoice = useCallback(() => {
    if (latest.current) {
      latest.current = null;
      window.speechSynthesis?.cancel();
      setPlaying(false);
    }
  }, []);

  useEffect(() => {
    const engine = window.speechSynthesis;
    if (!engine || !window.SpeechSynthesisUtterance) {
      setMessage("Speech playback is unavailable in this browser.");
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      if (
        saved &&
        ["default", "male", "female"].includes(saved.preference) &&
        typeof saved.name === "string" &&
        typeof saved.rate === "number" &&
        saved.rate >= 0.7 &&
        saved.rate <= 1.4
      )
        setOptions(saved);
    } catch {
      /* Keep the default voice when storage is unavailable. */
    }
    const refresh = () => setVoices(engine.getVoices?.() ?? []);
    refresh();
    engine.addEventListener?.("voiceschanged", refresh);
    return () => {
      engine.removeEventListener?.("voiceschanged", refresh);
      if (latest.current) {
        latest.current = null;
        engine.cancel();
      }
    };
  }, []);

  function changeVoice(patch: Partial<typeof defaults>) {
    const next = { ...options, ...patch };
    stopVoice();
    setOptions(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Session only. */
    }
  }

  const speak = useCallback(
    (text: string, enqueue = false) => {
      const engine = window.speechSynthesis;
      if (!text.trim() || !engine || !window.SpeechSynthesisUtterance) return;
      if (!enqueue) stopVoice();
      const { options, selected } = current.current;
      const utterance = new SpeechSynthesisUtterance(text.trim());
      if (selected) {
        utterance.voice = selected;
        utterance.lang = selected.lang;
      } else if (options.preference !== "default") {
        utterance.pitch = options.preference === "male" ? 0.85 : 1.15;
      }
      utterance.rate = options.rate;
      const finish = (failed = false) => {
        if (latest.current !== utterance) return;
        latest.current = null;
        setPlaying(false);
        if (failed) setMessage("Playback failed. Try another voice in Settings.");
      };
      utterance.onend = () => finish();
      utterance.onerror = (e) => finish(e.error !== "canceled" && e.error !== "interrupted");
      latest.current = utterance;
      setPlaying(true);
      setMessage("");
      try {
        engine.speak(utterance);
      } catch {
        finish(true);
      }
    },
    [stopVoice],
  );

  const description =
    selected?.name ??
    (options.name
      ? "Saved voice unavailable. Using the browser default."
      : options.preference === "default"
        ? "Browser default"
        : "No matching voice found. Using the default voice with adjusted pitch.");
  return { options, voices, description, message, playing, changeVoice, speak, stopVoice };
}
