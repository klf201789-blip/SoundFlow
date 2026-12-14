type ProgressListener = (progress: number, playing: boolean) => void;
type PeakListener = (peaks: number[]) => void;

class AudioVisualStore {
  private activeTrackId: number | null = null;
  private isPlaying = false;
  private progress = 0;
  private trackListeners = new Map<number, Set<ProgressListener>>();

  private peaksMap = new Map<number, number[]>();
  private peakListeners = new Map<number, Set<PeakListener>>();

  setInitialPeaks(tracks: Array<{ id: number; peaks: number[] }>): void {
    for (const t of tracks) {
      if (t.peaks && t.peaks.length > 0) {
        this.peaksMap.set(t.id, t.peaks);
      }
    }
  }

  getPeaks(trackId: number): number[] | undefined {
    return this.peaksMap.get(trackId);
  }

  hasPeaks(trackId: number): boolean {
    const p = this.peaksMap.get(trackId);
    return Boolean(p && p.length > 0);
  }

  updatePeaksBatch(batch: Array<{ trackId: number; peaks: number[] }>): void {
    for (const item of batch) {
      this.peaksMap.set(item.trackId, item.peaks);
      const subs = this.peakListeners.get(item.trackId);
      if (subs) {
        for (const cb of subs) cb(item.peaks);
      }
    }
  }

  subscribePeaks(trackId: number, cb: PeakListener): () => void {
    let set = this.peakListeners.get(trackId);
    if (!set) {
      set = new Set();
      this.peakListeners.set(trackId, set);
    }
    set.add(cb);
    return () => {
      set!.delete(cb);
      if (set!.size === 0) this.peakListeners.delete(trackId);
    };
  }

  emitProgress(trackId: number | null, progress: number, playing: boolean): void {
    const prevId = this.activeTrackId;
    this.activeTrackId = trackId;
    this.progress = progress;
    this.isPlaying = playing;

    if (prevId !== null && prevId !== trackId) {
      const prevSubs = this.trackListeners.get(prevId);
      if (prevSubs) {
        for (const cb of prevSubs) cb(0, false);
      }
    }

    if (trackId !== null) {
      const subs = this.trackListeners.get(trackId);
      if (subs) {
        for (const cb of subs) cb(progress, playing);
      }
    }
  }

  getTrackState(trackId: number): { progress: number; playing: boolean } {
    if (this.activeTrackId === trackId) {
      return { progress: this.progress, playing: this.isPlaying };
    }
    return { progress: 0, playing: false };
  }

  subscribeProgress(trackId: number, cb: ProgressListener): () => void {
    let set = this.trackListeners.get(trackId);
    if (!set) {
      set = new Set();
      this.trackListeners.set(trackId, set);
    }
    set.add(cb);
    return () => {
      set!.delete(cb);
      if (set!.size === 0) this.trackListeners.delete(trackId);
    };
  }
}

export const audioVisualStore = new AudioVisualStore();
