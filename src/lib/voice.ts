"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/* ------------------------------------------------------------------ Dictée vocale ------------------------------------------------------------------ */
type RecResult = { 0: { transcript: string }; isFinal: boolean; length: number };
type RecEvent = { resultIndex: number; results: ArrayLike<RecResult> };
type Rec = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives?: number; onresult: ((e: RecEvent) => void) | null; onerror: ((e: { error?: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void; abort: () => void };
type RecCtor = new () => Rec;

const SILENCE_MS = 3000;       // arrêt automatique après 3 s de silence (une fois que la personne a parlé)
const FIRST_WORD_MS = 8000;    // délai laissé pour commencer à parler
const join = (a: string, b: string) => [a.trim(), b.trim()].filter(Boolean).join(" ");

/**
 * Dictée vocale fiable.
 * Cause du bug d'origine : à chaque redémarrage automatique du moteur du navigateur, `event.results` repart de zéro ; le code
 * remplaçait alors le texte reconnu par la nouvelle session et perdait tout ce qui précédait. Ici, chaque résultat FINAL est
 * ajouté à un cumul qui n'est jamais réinitialisé ; le texte provisoire est seulement affiché en plus, jusqu'à devenir final.
 */
export function useDictation({ getText, setText, onError }: { getText: () => string; setText: (v: string) => void; onError: (m: string) => void }) {
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null);
  const wanted = useRef(false);                 // l'utilisateur veut encore écouter (sinon : pas de redémarrage)
  const base = useRef("");                      // texte déjà présent dans le champ au départ
  const finals = useRef("");                    // cumul des résultats finaux (toutes sessions)
  const interim = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spoke = useRef(false);

  const clearTimer = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } };
  const show = useCallback(() => setText(join(join(base.current, finals.current), interim.current)), [setText]);
  const stop = useCallback((keepText = true) => {
    wanted.current = false; clearTimer();
    if (keepText && interim.current) { finals.current = join(finals.current, interim.current); interim.current = ""; }
    show();
    try { rec.current?.stop(); } catch { /* déjà arrêté */ }
    setListening(false);
  }, [show]);
  const armSilence = useCallback((ms: number) => { clearTimer(); timer.current = setTimeout(() => stop(true), ms); }, [stop]);

  const start = useCallback(() => {
    const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) { onError("La dictée vocale n'est pas prise en charge par ce navigateur (essayez Chrome ou Safari). Vous pouvez écrire au clavier."); return; }
    base.current = getText(); finals.current = ""; interim.current = ""; spoke.current = false; wanted.current = true;
    onError("");
    const launch = () => {
      const r = new Ctor();
      r.lang = "fr-FR"; r.interimResults = true; r.continuous = true;
      r.onresult = (e) => {
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]; const t = res[0]?.transcript || "";
          if (res.isFinal) finals.current = join(finals.current, t); else interimText = join(interimText, t);
        }
        interim.current = interimText; spoke.current = true; show(); armSilence(SILENCE_MS);
      };
      r.onerror = (e) => {
        const code = e.error || "";
        if (code === "no-speech" || code === "aborted") return; // onend décidera de relancer ou d'arrêter
        wanted.current = false; clearTimer(); setListening(false);
        onError(code === "not-allowed" || code === "service-not-allowed" ? "Le microphone est bloqué. Autorisez-le dans les réglages du navigateur (icône de cadenas), puis réessayez. Le texte déjà reconnu est conservé."
          : code === "audio-capture" ? "Aucun microphone détecté sur cet appareil."
          : code === "network" ? "La reconnaissance vocale a besoin d'une connexion Internet. Le texte déjà reconnu est conservé."
          : "La dictée s'est interrompue. Le texte déjà reconnu est conservé.");
      };
      r.onend = () => {
        // Le navigateur coupe parfois la session : on valide le texte provisoire puis on relance, sans jamais perdre le cumul.
        if (interim.current) { finals.current = join(finals.current, interim.current); interim.current = ""; show(); }
        if (wanted.current) { try { r.start(); } catch { setTimeout(() => { if (wanted.current) { try { launch(); } catch { stop(true); } } }, 200); } return; }
        setListening(false);
      };
      rec.current = r;
      r.start();
    };
    try { launch(); setListening(true); armSilence(FIRST_WORD_MS); }
    catch { wanted.current = false; setListening(false); onError("Impossible de démarrer le microphone. Vérifiez son autorisation dans le navigateur."); }
  }, [armSilence, getText, onError, show, stop]);

  const toggle = useCallback(() => { if (wanted.current) stop(true); else start(); }, [start, stop]);
  useEffect(() => () => { wanted.current = false; clearTimer(); try { rec.current?.abort(); } catch { /* ignoré */ } }, []);
  return { listening, toggle, stop };
}

/* ------------------------------------------------------------------ Lecture vocale ------------------------------------------------------------------ */
export type PlaybackState = "idle" | "playing" | "paused";

/** Découpe en phrases : les longs textes sont coupés par Chrome au bout d'environ 15 s s'ils sont lus d'un seul bloc. */
function chunks(text: string): string[] {
  const clean = text.replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").trim();
  const parts = clean.match(/[^.!?;:\n]+[.!?;:]*\s*/g) || [clean];
  const out: string[] = []; let cur = "";
  for (const p of parts) { if ((cur + p).length > 180 && cur) { out.push(cur.trim()); cur = p; } else cur += p; }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [clean];
}

/**
 * Lecture vocale d'un message à la fois. `stateOf(id)` renvoie l'état RÉEL du message :
 * idle (icône haut-parleur), playing (carré noir : un clic met en pause), paused (lecture : un clic reprend).
 * `stop()` arrête complètement. L'état est piloté uniquement par les événements du moteur de synthèse.
 */
export function useSpeechPlayback(onError: (m: string) => void) {
  const [active, setActive] = useState<{ id: string; state: PlaybackState } | null>(null);
  const run = useRef(0);               // identifiant de lecture : ignore les événements d'une lecture annulée
  const queue = useRef<string[]>([]);

  const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
  const stop = useCallback(() => { run.current++; queue.current = []; synth()?.cancel(); setActive(null); }, []);

  const speakNext = useCallback((id: string, my: number) => {
    const s = synth(); if (!s) return;
    const next = queue.current.shift();
    if (next === undefined) { if (run.current === my) setActive(null); return; }
    const u = new SpeechSynthesisUtterance(next); u.lang = "fr-FR";
    const fr = s.getVoices().find((v) => /^fr/i.test(v.lang)); if (fr) u.voice = fr;
    u.onstart = () => { if (run.current === my) setActive({ id, state: "playing" }); };
    u.onend = () => { if (run.current === my) speakNext(id, my); };
    u.onerror = (e) => { if (run.current !== my) return; if ((e as SpeechSynthesisErrorEvent).error === "canceled" || (e as SpeechSynthesisErrorEvent).error === "interrupted") return; run.current++; queue.current = []; setActive(null); onError("La lecture vocale a échoué sur ce navigateur."); };
    s.speak(u);
  }, [onError]);

  const toggle = useCallback((id: string, text: string) => {
    const s = synth();
    if (!s) { onError("La lecture vocale n'est pas disponible dans ce navigateur."); return; }
    if (active?.id === id && active.state === "playing") { s.pause(); setActive({ id, state: "paused" }); return; }
    if (active?.id === id && active.state === "paused") { s.resume(); setActive({ id, state: "playing" }); return; }
    run.current++; const my = run.current; s.cancel();
    queue.current = chunks(text);
    setActive({ id, state: "playing" });
    speakNext(id, my);
  }, [active, onError, speakNext]);

  useEffect(() => () => { run.current++; synth()?.cancel(); }, []);
  const stateOf = (id: string): PlaybackState => (active?.id === id ? active.state : "idle");
  return { stateOf, toggle, stop, activeId: active?.id ?? null };
}
