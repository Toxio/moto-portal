import musicUrl from './assets/night-avenue.flac?url';

// Loop decoded PCM on the audio thread, including when a render frame is late.
export class RideMusic {
  private context?: AudioContext;
  private buffer?: Promise<AudioBuffer>;
  private source?: AudioBufferSourceNode;
  private offset = 0;
  private startedAt = 0;
  private generation = 0;
  private readonly controller = new AbortController();

  async play() {
    const generation = ++this.generation;
    try {
      const context = (this.context ??= new AudioContext());
      // Unlock during the start/toggle gesture, before waiting for the download.
      const unlocked = context.resume();
      this.buffer ??= fetch(musicUrl, { signal: this.controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Music unavailable');
          return context.decodeAudioData(await response.arrayBuffer());
        })
        .catch((error) => {
          this.buffer = undefined;
          throw error;
        });
      const [buffer] = await Promise.all([this.buffer, unlocked]);
      if (generation !== this.generation || this.source) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(context.destination);
      this.startedAt = context.currentTime;
      source.start(this.startedAt, this.offset);
      this.source = source;
    } catch {
      // The game remains playable if audio is blocked or unavailable.
    }
  }

  pause(rewind = false) {
    this.generation++;
    const source = this.source;
    if (source && source.buffer && this.context) {
      this.offset =
        (this.offset + this.context.currentTime - this.startedAt) % source.buffer.duration;
      source.stop();
      source.disconnect();
      this.source = undefined;
    }
    if (rewind) this.offset = 0;
  }

  dispose() {
    this.pause(true);
    this.controller.abort();
    void this.context?.close().catch(() => {});
  }
}
