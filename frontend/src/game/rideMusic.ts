import type { RideSound } from './types';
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

  async unlock() {
    const context = (this.context ??= new AudioContext());
    await context.resume();
    return context;
  }

  effect(sound: RideSound) {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    const voice = context.createOscillator();
    const volume = context.createGain();
    let duration: number;
    let peak: number;
    if (sound === 'crash') {
      duration = 0.24;
      peak = 0.19;
      voice.type = 'sawtooth';
      voice.frequency.setValueAtTime(190, now);
      voice.frequency.exponentialRampToValueAtTime(34, now + duration);
    } else {
      const notes = sound === 'coin' ? [1319, 1760] : [659, 831, 988, 1319];
      const step = sound === 'coin' ? 0.032 : 0.052;
      duration = notes.length * step + 0.03;
      peak = sound === 'coin' ? 0.13 : 0.11;
      voice.type = sound === 'coin' ? 'triangle' : 'square';
      notes.forEach((hz, index) => voice.frequency.setValueAtTime(hz, now + index * step));
    }
    volume.gain.setValueAtTime(0, now);
    volume.gain.linearRampToValueAtTime(peak, now + 0.004);
    volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
    voice.connect(volume).connect(context.destination);
    voice.onended = () => {
      voice.disconnect();
      volume.disconnect();
    };
    voice.start(now);
    voice.stop(now + duration);
  }

  async play() {
    const generation = ++this.generation;
    try {
      const context = await this.unlock();
      if (generation !== this.generation) return;
      this.buffer ??= fetch(musicUrl, { signal: this.controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Music unavailable');
          return context.decodeAudioData(await response.arrayBuffer());
        })
        .catch((error) => {
          this.buffer = undefined;
          throw error;
        });
      const buffer = await this.buffer;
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
