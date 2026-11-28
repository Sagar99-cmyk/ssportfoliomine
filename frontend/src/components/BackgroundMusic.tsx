import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Volume2, VolumeX, ChevronLeft, ChevronRight, Music2 } from 'lucide-react';

export interface MusicTrackMeta {
  id: string;
  title: string;
  subtitle: string;
}

export const MUSIC_TRACKS: MusicTrackMeta[] = [
  { id: 'guitar', title: 'Acoustic Guitar', subtitle: 'Fingerstyle Warm Arpeggio' },
  { id: 'rhodes', title: 'Warm Studio Keys', subtitle: 'Soft Lofi Rhodes Piano' },
  { id: 'ocean', title: 'Coastal Ocean', subtitle: 'Sea Tide & Gentle Chimes' },
  { id: 'focus', title: 'Executive Ambient', subtitle: 'Deep Calm Atmospheric Pad' },
];

const CHORD_PROGRESSIONS: Record<string, { bass: number; notes: number[] }[]> = {
  guitar: [
    { bass: 82.41, notes: [164.81, 246.94, 329.63, 392.0, 493.88, 587.33] },
    { bass: 98.0, notes: [196.0, 246.94, 293.66, 370.0, 493.88, 587.33] },
    { bass: 73.42, notes: [146.83, 220.0, 293.66, 370.0, 440.0, 587.33] },
    { bass: 65.41, notes: [130.81, 196.0, 261.63, 329.63, 392.0, 523.25] },
  ],
  rhodes: [
    { bass: 110.0, notes: [220.0, 261.63, 329.63, 392.0, 493.88] },
    { bass: 87.31, notes: [174.61, 220.0, 261.63, 349.23, 440.0] },
    { bass: 98.0, notes: [196.0, 246.94, 293.66, 392.0, 440.0] },
    { bass: 82.41, notes: [164.81, 196.0, 246.94, 329.63, 392.0] },
  ],
  ocean: [
    { bass: 65.41, notes: [261.63, 329.63, 392.0, 523.25] },
    { bass: 73.42, notes: [293.66, 349.23, 440.0, 587.33] },
  ],
  focus: [
    { bass: 61.74, notes: [185.0, 246.94, 370.0, 493.88] },
    { bass: 55.0, notes: [164.81, 220.0, 329.63, 440.0] },
  ],
};

class MultiTrackAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private isRunning = false;
  private isMuted = false;
  private trackIndex = 0;
  private chordIndex = 0;
  private patternIndex = 0;
  private intervalId: number | null = null;
  private oceanNode: AudioBufferSourceNode | null = null;
  private oceanGain: GainNode | null = null;
  private listeners = new Set<() => void>();

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  public init() {
    if (this.ctx) return;
    if (typeof window === 'undefined') return;
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    this.ctx = new AudioContextClass();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.isMuted ? 0 : 0.13, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);
  }

  private playTone(freq: number, isBass: boolean, velocity: number, trackId: string) {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const toneGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    if (trackId === 'guitar') {
      oscA.type = 'triangle';
      oscB.type = isBass ? 'sine' : 'triangle';
      oscA.frequency.setValueAtTime(freq, now);
      oscB.frequency.setValueAtTime(freq * (isBass ? 2.002 : 1.998), now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isBass ? 820 : 2500, now);
      filter.frequency.exponentialRampToValueAtTime(isBass ? 220 : 620, now + 1.5);
    } else if (trackId === 'rhodes') {
      oscA.type = 'sine';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(freq, now);
      oscB.frequency.setValueAtTime(freq * 3.0, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
    } else {
      oscA.type = 'sine';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(freq, now);
      oscB.frequency.setValueAtTime(freq * 1.5, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(980, now);
    }

    const peak = (isBass ? 0.34 : 0.21) * velocity;
    toneGain.gain.setValueAtTime(0.0001, now);
    toneGain.gain.linearRampToValueAtTime(peak, now + (trackId === 'focus' ? 0.28 : 0.015));
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + (trackId === 'focus' ? 3.2 : 2.3));

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(toneGain);
    toneGain.connect(this.masterGain);

    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 3.4);
    oscB.stop(now + 3.4);
  }

  private updateOceanLayer(trackId: string) {
    if (!this.ctx || !this.masterGain) return;
    if (trackId === 'ocean' && !this.isMuted && this.isRunning) {
      if (this.oceanNode) return;
      try {
        const len = this.ctx.sampleRate * 4;
        const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          last = (last + 0.018 * w) / 1.018;
          // Gentle swell modulation baked cleanly
          const swell = 0.55 + 0.45 * Math.sin((i / len) * Math.PI * 2);
          data[i] = last * 2.2 * swell;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;

        const filt = this.ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 460;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, this.ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.28, this.ctx.currentTime + 1.0);

        src.connect(filt);
        filt.connect(g);
        g.connect(this.masterGain);
        src.start();
        this.oceanNode = src;
        this.oceanGain = g;
      } catch {}
    } else if (this.oceanNode) {
      const node = this.oceanNode;
      this.oceanNode = null;
      this.oceanGain = null;
      try {
        node.stop();
        node.disconnect();
      } catch {}
    }
  }

  public start() {
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.isRunning) {
      this.updateOceanLayer(MUSIC_TRACKS[this.trackIndex].id);
      return;
    }

    this.isRunning = true;
    this.updateOceanLayer(MUSIC_TRACKS[this.trackIndex].id);

    const stepMs = 420;
    this.intervalId = window.setInterval(() => {
      if (!this.isRunning || this.isMuted) return;
      const track = MUSIC_TRACKS[this.trackIndex] || MUSIC_TRACKS[0];
      const prog = CHORD_PROGRESSIONS[track.id] || CHORD_PROGRESSIONS.guitar;
      const chord = prog[this.chordIndex % prog.length];
      if (!chord) return;

      if (this.patternIndex === 0) {
        this.playTone(chord.bass, true, 0.9, track.id);
        if (chord.notes[0]) {
          window.setTimeout(() => this.playTone(chord.notes[0], false, 0.65, track.id), 45);
        }
      } else {
        const nFreq = chord.notes[(this.patternIndex - 1) % chord.notes.length];
        if (nFreq) {
          this.playTone(nFreq, false, 0.55 + Math.random() * 0.25, track.id);
        }
      }

      this.patternIndex++;
      if (this.patternIndex >= 8) {
        this.patternIndex = 0;
        this.chordIndex = (this.chordIndex + 1) % prog.length;
      }
    }, stepMs);
    this.notify();
  }

  public stop() {
    this.isRunning = false;
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.updateOceanLayer('none');
    this.notify();
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      if (muted) {
        this.masterGain.gain.setTargetAtTime(0, now, 0.08);
      } else {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        this.masterGain.gain.setTargetAtTime(0.13, now, 0.08);
        if (!this.isRunning) this.start();
      }
    } else if (!muted) {
      this.start();
    }
    this.updateOceanLayer(MUSIC_TRACKS[this.trackIndex].id);
    this.notify();
  }

  public getIsMuted(): boolean {
    return this.isMuted;
  }

  public setTrack(idx: number) {
    this.trackIndex = ((idx % MUSIC_TRACKS.length) + MUSIC_TRACKS.length) % MUSIC_TRACKS.length;
    this.chordIndex = 0;
    this.patternIndex = 0;
    if (this.isMuted) {
      this.setMuted(false);
    } else {
      this.start();
    }
    this.updateOceanLayer(MUSIC_TRACKS[this.trackIndex].id);
    this.notify();
  }

  public nextTrack() {
    this.setTrack(this.trackIndex + 1);
  }

  public prevTrack() {
    this.setTrack(this.trackIndex - 1);
  }

  public getTrackInfo(): { index: number; track: MusicTrackMeta; total: number } {
    return {
      index: this.trackIndex,
      track: MUSIC_TRACKS[this.trackIndex] || MUSIC_TRACKS[0],
      total: MUSIC_TRACKS.length,
    };
  }
}

export const globalAudioEngine = new MultiTrackAudioEngine();

/**
 * Interactive Music Control Widget:
 * - Click `<` or `>` arrows to switch music tracks smoothly
 * - Tap center button to Mute/Unmute
 * - Long-press (> 450ms) center button to change/pick track anytime
 */
export const SoundButton: React.FC<{ className?: string; showSwitcher?: boolean }> = ({
  className = '',
  showSwitcher = true,
}) => {
  const [muted, setMuted] = useState(globalAudioEngine.getIsMuted());
  const [trackInfo, setTrackInfo] = useState(globalAudioEngine.getTrackInfo());
  const [showMenu, setShowMenu] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const didLongPressRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      setMuted(globalAudioEngine.getIsMuted());
      setTrackInfo(globalAudioEngine.getTrackInfo());
    };
    const unsub = globalAudioEngine.subscribe(sync);

    const onFirstGesture = () => {
      globalAudioEngine.start();
      window.removeEventListener('click', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
    window.addEventListener('click', onFirstGesture);
    window.addEventListener('keydown', onFirstGesture);

    return () => {
      unsub();
      window.removeEventListener('click', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  const handlePointerDown = () => {
    didLongPressRef.current = false;
    longPressTimerRef.current = window.setTimeout(() => {
      didLongPressRef.current = true;
      setShowMenu((prev) => !prev);
    }, 450);
  };

  const handlePointerUp = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleCenterClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (didLongPressRef.current) return;
    const next = !muted;
    globalAudioEngine.setMuted(next);
  };

  return (
    <div className={`relative inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-stone-900/80 backdrop-blur-md p-0.5 shadow-sm ${className}`}>
      {showSwitcher && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            globalAudioEngine.prevTrack();
          }}
          title="Previous Music Track"
          className="p-1.5 rounded-full text-stone-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="Previous music track"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      )}

      <button
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onClick={handleCenterClick}
        title={`${muted ? 'Unmute' : 'Mute'} · Track: ${trackInfo.track.title} (Long-press to pick track)`}
        className={`px-2.5 py-1.5 rounded-full text-xs font-mono flex items-center gap-1.5 transition-all cursor-pointer select-none ${
          muted ? 'text-stone-400 hover:text-white' : 'text-rose-300 hover:text-rose-200 bg-rose-500/15'
        }`}
        aria-label="Toggle music mute or long press to switch track"
      >
        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 animate-pulse" />}
        <span className="hidden sm:inline text-[11px] font-medium max-w-[100px] truncate">
          {muted ? 'Muted' : trackInfo.track.title}
        </span>
      </button>

      {showSwitcher && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            globalAudioEngine.nextTrack();
          }}
          title="Next Music Track"
          className="p-1.5 rounded-full text-stone-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="Next music track"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Long-Press Track Picker Dropdown */}
      {showMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-11 z-50 w-56 p-2 rounded-2xl bg-stone-900/95 border border-white/15 shadow-2xl backdrop-blur-xl space-y-1 text-left"
        >
          <div className="px-2 py-1 text-[10px] font-mono uppercase text-stone-400 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Music2 className="w-3 h-3 text-rose-400" /> Music Tracks
            </span>
            <button onClick={() => setShowMenu(false)} className="text-stone-500 hover:text-white cursor-pointer">
              Close
            </button>
          </div>
          {MUSIC_TRACKS.map((t, i) => (
            <button
              key={t.id}
              onClick={() => {
                globalAudioEngine.setTrack(i);
                setShowMenu(false);
              }}
              className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition-all cursor-pointer ${
                trackInfo.index === i && !muted
                  ? 'bg-rose-600 text-white'
                  : 'text-stone-200 hover:bg-white/10'
              }`}
            >
              <p className="font-semibold leading-tight">{t.title}</p>
              <p className="text-[10px] opacity-75">{t.subtitle}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
