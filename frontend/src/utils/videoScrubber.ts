export interface VideoScrubberCallbacks {
  onReady?: (duration: number) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onError?: (message: string) => void;
}

/**
 * High-precision, scroll-driven HTML5 video seek engine.
 * - Waits for `loadedmetadata` and valid duration.
 * - Uses `requestAnimationFrame` to coalesce rapid scroll updates.
 * - Prevents overlapping seeks; prioritizes the latest requested timestamp
 *   so fast direction reversals stay responsive without stale seek queues.
 */
export class VideoScrubber {
  private video: HTMLVideoElement;
  private callbacks: VideoScrubberCallbacks;
  private duration = 0;
  private isReady = false;
  private isSeeking = false;
  private pendingTime: number | null = null;
  private lastRequestedTime = -1;
  private rafId: number | null = null;
  private destroyed = false;

  constructor(video: HTMLVideoElement, callbacks: VideoScrubberCallbacks = {}) {
    this.video = video;
    this.callbacks = callbacks;

    this.video.pause();
    this.video.muted = true;
    this.video.playsInline = true;

    this.video.addEventListener('loadedmetadata', this.handleLoadedMetadata);
    this.video.addEventListener('seeking', this.handleSeeking);
    this.video.addEventListener('seeked', this.handleSeeked);
    this.video.addEventListener('error', this.handleError);

    if (this.video.readyState >= 1 && Number.isFinite(this.video.duration) && this.video.duration > 0) {
      this.handleLoadedMetadata();
    }
  }

  private handleLoadedMetadata = () => {
    if (this.destroyed) return;
    const dur = this.video.duration;
    if (!Number.isFinite(dur) || dur <= 0) return;
    this.duration = dur;
    this.isReady = true;
    this.video.pause();
    this.callbacks.onReady?.(dur);

    if (this.pendingTime !== null) {
      this.scheduleSeek();
    }
  };

  private handleSeeking = () => {
    this.isSeeking = true;
  };

  private handleSeeked = () => {
    this.isSeeking = false;
    if (this.destroyed) return;

    this.callbacks.onTimeUpdate?.(this.video.currentTime, this.duration);

    // If scroll moved again while the decoder was busy, jump immediately to the latest target
    if (
      this.pendingTime !== null &&
      Math.abs(this.pendingTime - this.video.currentTime) >= 0.012
    ) {
      this.scheduleSeek();
    }
  };

  private handleError = () => {
    if (this.destroyed) return;
    this.callbacks.onError?.('Unable to decode cinematic video stream.');
  };

  /**
   * Maps normalized scroll progress [0..1] to the exact video timestamp.
   */
  public setProgress(progress: number) {
    if (this.destroyed) return;
    const clamped = Math.min(Math.max(progress, 0), 1);

    if (!this.isReady || this.duration <= 0) {
      // Store normalized progress until metadata arrives
      this.pendingTime = clamped === 0 ? 0 : clamped * (this.video.duration || 11.25);
      return;
    }

    const target = Math.min(Math.max(clamped * this.duration, 0), Math.max(this.duration - 0.02, 0));
    this.pendingTime = target;
    this.scheduleSeek();
  }

  private scheduleSeek() {
    if (this.destroyed || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.flushSeek);
  }

  private flushSeek = () => {
    this.rafId = null;
    if (this.destroyed || !this.isReady || this.pendingTime === null) return;
    if (this.isSeeking || this.video.seeking) return;

    const target = this.pendingTime;
    if (Math.abs(target - this.video.currentTime) < 0.01 && Math.abs(target - this.lastRequestedTime) < 0.01) {
      return;
    }

    this.lastRequestedTime = target;
    try {
      this.video.currentTime = target;
      this.callbacks.onTimeUpdate?.(target, this.duration);
    } catch {
      // Ignore transient seek errors before buffer readiness
    }
  };

  public getDuration(): number {
    return this.duration;
  }

  public destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.video.removeEventListener('loadedmetadata', this.handleLoadedMetadata);
    this.video.removeEventListener('seeking', this.handleSeeking);
    this.video.removeEventListener('seeked', this.handleSeeked);
    this.video.removeEventListener('error', this.handleError);
  }
}
