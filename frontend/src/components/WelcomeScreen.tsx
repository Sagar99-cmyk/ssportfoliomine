import React, { useState, useCallback, useRef, useEffect } from 'react';

interface WelcomeScreenProps {
  onEnter: () => void;
  onOpenAdmin?: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onEnter }) => {
  const [isEntering, setIsEntering] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  const finishEnter = useCallback(() => {
    if (videoRef.current) {
      videoRef.current.pause();
    }
    onEnter();
  }, [onEnter]);

  const handleEnter = useCallback(() => {
    if (isEntering) return;
    setIsEntering(true);

    const video = videoRef.current;
    if (!video) {
      finishEnter();
      return;
    }

    video.currentTime = 0;
    video.muted = false;
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => finishEnter());
    });
  }, [isEntering, finishEnter]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'BUTTON' && tag !== 'A') {
          e.preventDefault();
          handleEnter();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEnter]);

  return (
    <div className="fixed inset-0 w-screen h-[100dvh] z-[100] flex items-center justify-center overflow-hidden select-none bg-[#d8d4cc]">
      {/*
        Exact 16:9 stage:
        - On desktop/tablet landscape (sm+): fills 100% of screen cleanly (`max(100vw, 177.78dvh)`)
        - On mobile portrait: fits 100% width (`w-full aspect-video`) so nothing is cropped
        All interactive hotspots sit inside this exact 16:9 box so they stay pixel-locked to the video's buttons.
      */}
      <div
        className="relative shrink-0 aspect-video w-full sm:w-[max(100vw,177.78dvh)] sm:h-[max(100dvh,56.25vw)]"
      >
        <video
          ref={videoRef}
          src="/video/welcome-intro.mp4"
          preload="auto"
          playsInline
          onEnded={finishEnter}
          className="w-full h-full object-fill block"
        />

        {/* Invisible Hotspot aligned dead-center over the circular arrow button (→) inside the video */}
        {!isEntering && (
          <button
            type="button"
            onClick={handleEnter}
            aria-label="Enter Portfolio"
            title="Click to Enter Portfolio"
            className="absolute left-1/2 top-[75.5%] -translate-x-1/2 -translate-y-1/2 z-30 w-[8.5%] min-w-[56px] max-w-[100px] aspect-square rounded-full bg-transparent hover:bg-amber-400/15 hover:ring-2 hover:ring-amber-400/60 active:scale-95 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          />
        )}

        {/* Invisible Hotspot aligned directly over the video's bottom-left SKIP INTRO button (no duplicate visual button) */}
        <button
          type="button"
          onClick={finishEnter}
          aria-label="Skip Intro"
          title="Skip Intro"
          className="absolute left-[3%] bottom-[5%] z-30 w-[12%] min-w-[90px] h-[8.5%] min-h-[34px] rounded-full bg-transparent hover:bg-white/10 cursor-pointer transition-colors"
        />
      </div>
    </div>
  );
};
