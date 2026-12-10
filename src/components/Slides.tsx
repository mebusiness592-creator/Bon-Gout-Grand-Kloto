"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Volume2, VolumeX, X } from "lucide-react";

const isVideo = (u: string) => /\.(mp4|webm|mov)(\?.*)?$/i.test(u);

/** Diaporama tactile : lecture directe conservée, avec ouverture facultative d'un grand lecteur vidéo. */
export function Slides({ images, interval = 4500, allowSound = false, expandVideo = false }: { images: string[]; interval?: number; allowSound?: boolean; expandVideo?: boolean }) {
  const [cur, setCur] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const [videoToPlay, setVideoToPlay] = useState<string | null>(null);
  const [videoTime, setVideoTime] = useState(0);
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const modalVideo = useRef<HTMLVideoElement | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const n = images.length;
  const i = n ? cur % n : 0;
  const next = useCallback(() => setCur((x) => (x + 1) % Math.max(1, n)), [n]);
  const previous = useCallback(() => setCur((x) => (x - 1 + Math.max(1, n)) % Math.max(1, n)), [n]);

  useEffect(() => {
    if (n < 2 || videoToPlay) return;
    const ms = isVideo(images[i]) ? 90_000 : interval;
    const t = setTimeout(next, ms);
    return () => clearTimeout(t);
  }, [i, n, images, interval, next, videoToPlay]);

  useEffect(() => {
    refs.current.forEach((video, k) => {
      if (!video) return;
      if (k === i) {
        try { video.currentTime = 0; } catch { /* ignoré */ }
        video.muted = !allowSound || !soundOn;
        if (videoToPlay) video.pause();
        else video.play().catch(() => { /* autoplay peut être bloqué par le navigateur */ });
      } else video.pause();
    });
  }, [i, n]);

  useEffect(() => {
    const active = refs.current[i];
    if (active) {
      active.muted = !allowSound || !soundOn;
      if (videoToPlay) active.pause();
      else active.play().catch(() => { /* lecture automatique facultative */ });
    }
  }, [allowSound, soundOn, videoToPlay, i]);

  useEffect(() => {
    if (!videoToPlay) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") closeVideo(); };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [videoToPlay]);

  function openVideo(url: string) {
    const active = refs.current[i];
    setVideoTime(active?.currentTime || 0);
    active?.pause();
    setVideoToPlay(url);
  }
  function closeVideo() {
    const time = modalVideo.current?.currentTime || 0;
    const active = refs.current[i];
    if (active && time > 0) {
      try { active.currentTime = time; } catch { /* ignoré */ }
    }
    setVideoTime(time);
    setVideoToPlay(null);
  }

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
      window.setTimeout(() => { suppressClick.current = false; }, 350);
    }
  }
  if (!n) return null;
  const currentIsVideo = isVideo(images[i]);
  return (
    <>
      <div className="slides-stage" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { touchStart.current = null; }} onClickCapture={(e) => { if (suppressClick.current) { e.preventDefault(); e.stopPropagation(); } }}>
        {images.map((u, k) => isVideo(u)
          ? <video key={u + k} ref={(el) => { refs.current[k] = el; }} src={u} className={`slide ${k === i ? "on" : ""}`} muted playsInline preload={k === i ? "auto" : "metadata"} loop={n === 1} onEnded={next} onError={next} onClick={() => { if (expandVideo && k === i) openVideo(u); }} />
          : <img key={u + k} src={u} alt="" className={`slide ${k === i ? "on" : ""}`} loading={k === 0 ? "eager" : "lazy"} draggable={false} />)}
        {expandVideo && currentIsVideo && <button type="button" className="slide-expand-video" aria-label="Ouvrir la vidéo en grand" title="Ouvrir la vidéo en grand" onClick={() => openVideo(images[i])}><Maximize2 size={18} /><span>Agrandir</span></button>}
        {allowSound && currentIsVideo && <button type="button" className="slide-sound" aria-label={soundOn ? "Désactiver le son" : "Activer le son"} title={soundOn ? "Désactiver le son" : "Activer le son"} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setSoundOn((v) => !v); }}>
          {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}<span>{soundOn ? "Son activé" : "Activer le son"}</span>
        </button>}
        {n > 1 && <div className="dots">{images.map((_, k) => <button key={k} type="button" aria-label={`Média ${k + 1}`} className={k === i ? "on" : ""} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setCur(k); }} />)}</div>}
      </div>
      {videoToPlay && <div className="slides-video-modal" role="dialog" aria-modal="true" aria-label="Lecture vidéo en grand" onClick={(e) => { if (e.target === e.currentTarget) closeVideo(); }}>
        <button type="button" className="slides-video-close" onClick={closeVideo} aria-label="Fermer le lecteur"><X size={24} /></button>
        <div className="slides-video-frame">
          <video ref={(el) => {
            modalVideo.current = el;
            if (el) {
              el.muted = !allowSound || !soundOn;
              if (videoTime > 0 && el.readyState >= 1 && Math.abs(el.currentTime - videoTime) > 1) el.currentTime = videoTime;
            }
          }} src={videoToPlay} controls autoPlay playsInline onLoadedMetadata={(e) => { if (videoTime > 0) e.currentTarget.currentTime = videoTime; }} />
        </div>
        <p className="slides-video-caption">Lecture vidéo · Bon Goût du Grand Kloto</p>
      </div>}
      <style jsx global>{`
        .slide-expand-video{position:absolute;right:12px;bottom:42px;z-index:5;display:flex;align-items:center;gap:6px;border:0;border-radius:999px;padding:8px 11px;background:rgba(20,20,20,.78);color:#fff;font:inherit;font-size:.78rem;font-weight:800;cursor:pointer}
        .slides-video-modal{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.94);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:54px 14px 22px}
        .slides-video-frame{width:min(1100px,96vw);max-height:82vh;display:flex;align-items:center;justify-content:center}
        .slides-video-frame video{display:block;width:100%;max-height:82vh;object-fit:contain;background:#000;border-radius:12px}
        .slides-video-close{position:absolute;top:max(14px,env(safe-area-inset-top));right:16px;width:44px;height:44px;border:1px solid rgba(255,255,255,.35);border-radius:50%;background:rgba(255,255,255,.12);color:#fff;display:grid;place-items:center;cursor:pointer}
        .slides-video-caption{color:rgba(255,255,255,.75);font-size:.82rem;margin:12px 0 0}
      `}</style>
    </>
  );
}
