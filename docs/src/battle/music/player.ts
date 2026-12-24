import { getParsedChipSong, noteToFrequency, type ChipWave, type ParsedChipSong } from './chiptune';

export type JingleOutcome = 'win' | 'lose' | 'tie';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as typeof window & { webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/**
 * Owns the Web Audio graph for built-in chiptune loops/jingles and one
 * HTMLAudioElement for manifest or local files. No network calls, no uploads.
 */
export class BattleMusic {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeNodes = new Set<AudioScheduledSourceNode>();
  private chipTimer: number | null = null;
  private volume = 0.35;
  private audio: HTMLAudioElement | null = null;
  private audioUrl = '';
  private fileVolumeScale = 1;
  private token = 0;

  setVolume(volume: number) {
    this.volume = clamp01(volume);
    if (this.master) this.master.gain.value = this.volume;
    if (this.audio) this.audio.volume = clamp01(this.volume * this.fileVolumeScale);
  }

  /** Stops chip scheduling, active Web Audio nodes and any playing file, without discarding settings. */
  pause() {
    this.silence();
    this.token++;
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  async playBuiltin(id: string): Promise<boolean> {
    const token = this.begin();
    const ready = await this.ensureAudio();
    if (!ready || token !== this.token || !this.ctx) return false;
    let song: ParsedChipSong;
    try {
      song = getParsedChipSong(id);
    } catch {
      return false;
    }
    this.scheduleLoop(song, this.ctx.currentTime + 0.06, token);
    return true;
  }

  async playFile(url: string, volumeScale = 1): Promise<boolean> {
    const token = this.begin();
    if (typeof Audio === 'undefined') return false;
    try {
      if (!this.audio) {
        this.audio = new Audio();
        this.audio.preload = 'auto';
        this.audio.loop = true;
      }
      if (this.audioUrl !== url) {
        this.audioUrl = url;
        this.audio.src = url;
      }
      this.fileVolumeScale = clamp01(volumeScale);
      this.audio.volume = clamp01(this.volume * this.fileVolumeScale);
      const playing = this.audio.play();
      if (playing) await playing;
    } catch {
      return false;
    }
    return token === this.token;
  }

  async playJingle(outcome: JingleOutcome): Promise<boolean> {
    const token = this.begin();
    const ready = await this.ensureAudio();
    if (!ready || token !== this.token || !this.ctx) return false;
    const start = this.ctx.currentTime + 0.05;
    if (outcome === 'win') {
      const notes: [string, number, number][] = [
        ['G4', 0, 0.12],
        ['C5', 0.13, 0.12],
        ['E5', 0.26, 0.12],
        ['G5', 0.39, 0.12],
        ['C6', 0.52, 0.55],
      ];
      for (const [note, at, length] of notes) {
        this.tone(start + at, length, noteToFrequency(note), 'square', 0.1);
      }
      for (const note of ['E5', 'G5']) {
        this.tone(start + 0.52, 0.55, noteToFrequency(note), 'triangle', 0.05);
      }
      this.tone(start + 0.52, 0.55, noteToFrequency('C3'), 'triangle', 0.11);
    } else if (outcome === 'lose') {
      const notes: [string, number, number][] = [
        ['A4', 0, 0.2],
        ['G4', 0.22, 0.2],
        ['F4', 0.44, 0.2],
        ['E4', 0.66, 0.2],
        ['D4', 0.88, 0.65],
      ];
      for (const [note, at, length] of notes) {
        this.tone(start + at, length, noteToFrequency(note), 'square', 0.085);
      }
      this.tone(start + 0.88, 0.65, noteToFrequency('D3'), 'triangle', 0.1);
    } else {
      this.tone(start, 0.22, noteToFrequency('E5'), 'triangle', 0.11);
      this.tone(start + 0.26, 0.45, noteToFrequency('C5'), 'triangle', 0.11);
    }
    return true;
  }

  dispose() {
    this.silence();
    this.token++;
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        /* ignore */
      }
      this.audio = null;
      this.audioUrl = '';
    }
    if (this.ctx) {
      try {
        void this.ctx.close().catch(() => {});
      } catch {
        /* ignore */
      }
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
    }
  }

  // -------------------------------------------------------------------------

  private begin(): number {
    this.silence();
    return ++this.token;
  }

  private silence() {
    if (this.chipTimer != null) {
      window.clearTimeout(this.chipTimer);
      this.chipTimer = null;
    }
    for (const node of [...this.activeNodes]) {
      try {
        node.stop(0);
      } catch {
        /* already stopped */
      }
    }
    this.activeNodes.clear();
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        /* ignore */
      }
    }
  }

  private async ensureAudio(): Promise<boolean> {
    const Ctor = audioContextCtor();
    if (!Ctor) return false;
    try {
      if (!this.ctx) {
        const ctx = new Ctor();
        const master = ctx.createGain();
        master.gain.value = this.volume;
        master.connect(ctx.destination);
        this.ctx = ctx;
        this.master = master;
        this.noiseBuffer = this.makeNoiseBuffer(ctx);
      }
      if (this.ctx.state === 'running') return true;
      try {
        await Promise.race([
          this.ctx.resume(),
          new Promise<void>((_, reject) => window.setTimeout(() => reject(new Error('resume timeout')), 250)),
        ]);
      } catch {
        /* autoplay policy may keep the context suspended until a user gesture */
      }
      // Cast needed because TypeScript narrows `state` across the first check.
      return (this.ctx.state as AudioContextState) === 'running';
    } catch {
      return false;
    }
  }

  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.4), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x2f6e2b1;
    for (let i = 0; i < data.length; i++) {
      // Small deterministic LFSR-ish noise keeps the drums identical every time.
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private track(node: AudioScheduledSourceNode) {
    this.activeNodes.add(node);
    node.addEventListener('ended', () => this.activeNodes.delete(node));
  }

  private tone(start: number, duration: number, frequency: number, wave: ChipWave, peak: number) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(frequency, start);
    const gain = ctx.createGain();
    const attack = Math.min(0.012, duration * 0.25);
    const release = Math.min(0.06, duration * 0.3);
    const level = Math.max(0.0002, peak);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + attack);
    gain.gain.setValueAtTime(level * 0.78, Math.max(start + attack, start + duration - release));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.03);
    this.track(osc);
  }

  private noise(start: number, duration: number, filterType: BiquadFilterType, frequency: number, peak: number) {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.02);
    this.track(source);
  }

  private kick(start: number) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(145, start);
    osc.frequency.exponentialRampToValueAtTime(46, start + 0.11);
    gain.gain.setValueAtTime(0.28, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + 0.15);
    this.track(osc);
  }

  private drum(start: number, hit: string) {
    if (hit === 'k') this.kick(start);
    else if (hit === 's') this.noise(start, 0.13, 'highpass', 1500, 0.14);
    else if (hit === 'h') this.noise(start, 0.035, 'highpass', 7000, 0.055);
  }

  private scheduleLoop(song: ParsedChipSong, start: number, token: number) {
    if (!this.ctx || token !== this.token) return;
    const step = 60 / song.bpm / 4;
    for (const ev of song.lead) {
      this.tone(
        start + ev.step * step,
        Math.max(0.04, ev.length * step * 0.92),
        noteToFrequency(ev.note),
        song.leadWave,
        0.085,
      );
    }
    for (const ev of song.arp) {
      this.tone(
        start + ev.step * step,
        Math.max(0.03, ev.length * step * 0.78),
        noteToFrequency(ev.note),
        song.arpWave,
        0.026,
      );
    }
    for (const ev of song.bass) {
      this.tone(
        start + ev.step * step,
        Math.max(0.05, ev.length * step * 0.9),
        noteToFrequency(ev.note),
        song.bassWave,
        0.13,
      );
    }
    for (const ev of song.drums) {
      const at = start + ev.step * step;
      for (const hit of ev.hits) this.drum(at, hit);
    }
    const loopEnd = start + song.loopSeconds;
    const delay = Math.max(0, (loopEnd - this.ctx.currentTime - 0.25) * 1000);
    this.chipTimer = window.setTimeout(() => {
      if (token !== this.token || !this.ctx) return;
      const next = Math.max(loopEnd, this.ctx.currentTime + 0.05);
      this.scheduleLoop(song, next, token);
    }, delay);
  }
}
