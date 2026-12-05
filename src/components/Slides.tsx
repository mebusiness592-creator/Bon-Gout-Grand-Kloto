"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

const isVideo = (u: string) => /\.(mp4|webm|mov)(\?.*)?$/i.test(u);

/** Diaporama tactile : vidéos toujours muettes au départ ; le son peut être activé sur la fiche du plat. */
export function Slides({ images, interval = 4500, allowSound = false }: { images: string[]; interval?: number; allowSound?: boolean }) {
  const [cur, setCur] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const n = images.length;
  const i = n ? cur % n : 0;
  const next = useCallback(() => setCur((x) => (x + 1) % Math.max(1, n)), [n]);
  const previous = useCallback(() => setCur((x) => (x - 1 + Math.max(1, n)) % Math.max(1, n)), [n]);

  useEffect(() => {
    if (n < 2) return;
    const ms = isVideo(images[i]) ? 90_000 : interval;
    const t = setTimeout(next, ms);
    return () => clearTimeout(t);
  }, [i, n, images, interval, next]);

  useEffect(() => {
    refs.current.forEach((v, k) => {
      if (!v) return;
      if (k === i) {
        try { v.currentTime = 0; } catch { /* ignoré */ }
        v.muted = !allowSound || !soundOn;
        v.play().catch(() => { /* autoplay peut être bloqué par le navigateur */ });
      } else v.pause();
    });
  }, [i, n, allowSound, soundOn]);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse") return;
    touchStart.current = { x: e.clientX, y: e.clientY };
    suppressClick.current = false;
  }
  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!touchStart.current) return;
    const dx = e.clientX - touchStart.current.x;
    const dy = e.clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      suppressClick.current = true;
      dx < 0 ? next() : previous();
      setTimeout(() => { suppressClick.current = false; }, 350);
    }
  }
  if (!n) return null;
  const currentIsVideo = isVideo(images[i]);
  return (
    <div className="slides-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { touchStart.current = null; }} onClickCapture={(e) => { if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); } }}>
      {images.map((u, k) => isVideo(u)
        ? <video key={u + k} ref={(el) => { refs.current[k] = el; }} src={u} className={`slide ${k === i ? "on" : ""}`} muted playsInline preload={k === i ? "auto" : "metadata"} loop={n === 1} onEnded={next} onError={next} />
        : <img key={u + k} src={u} alt="" className={`slide ${k === i ? "on" : ""}`} loading={k === 0 ? "eager" : "lazy"} draggable={false} />)}
      {allowSound && currentIsVideo && <button type="button" className="slide-sound" aria-label={soundOn ? "Désactiver le son" : "Activer le son"} title={soundOn ? "Désactiver le son" : "Activer le son"} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSoundOn((v) => !v); }}>
        {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}<span>{soundOn ? "Son activé" : "Activer le son"}</span>
      </button>}
      {n > 1 && <div className="dots">{images.map((_, k) => <button key={k} type="button" aria-label={`Média ${k + 1}`} className={k === i ? "on" : ""} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setCur(k); }} />)}</div>}
    </div>
  );
}
