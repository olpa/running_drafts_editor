import type { AlarmAvailability, ProblemSound } from "../alerts/capture-alerts.ts";
import {
  normalizeSound,
  productionSounds,
  synthesizeSound,
  type SoundDefinition,
  type SoundRole,
} from "./sound-definitions.ts";

export type Cue = Exclude<SoundRole, "problem">;
export type FeedbackRole = SoundRole;
export type SoundAssignments = Readonly<Record<FeedbackRole, SoundDefinition>>;

export const productionSoundAssignments: SoundAssignments = productionSounds;

interface AlarmLoop {
  readonly listeners: Set<AlarmAvailability>;
  stop(): void;
}

/** WebAudio feedback; `onEvent` records semantic roles rather than sound samples. */
export class CuePlayer implements Cues {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private readonly heartbeats = new Set<() => void>();
  private alarm: AlarmLoop | null = null;
  private count = 0;
  private volumePercent = 50;
  private readonly decoded = new Map<string, AudioBuffer>();

  constructor(
    private readonly onEvent: (
      role: FeedbackRole,
      phase: "started" | "stopped",
      count: number,
    ) => void = () => undefined,
    private readonly definitions: SoundAssignments = productionSoundAssignments,
  ) {}

  /** Prepare during a user gesture. Audio failure must not prevent Capture. */
  async prepare(): Promise<void> {
    try {
      if (!this.context) {
        const context = new AudioContext();
        const output = context.createGain();
        const limiter = context.createDynamicsCompressor();
        output.gain.value = volumeGain(this.volumePercent);
        limiter.threshold.value = -3;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.1;
        output.connect(limiter);
        limiter.connect(context.destination);
        this.context = context;
        this.output = output;
        this.limiter = limiter;
      }
      await this.context.resume();
      await Promise.all(
        [...new Set(Object.values(this.definitions))]
          .filter((definition) => definition.asset)
          .map((definition) => this.loadAsset(definition)),
      );
    } catch {
      // The visible equivalents remain available when audio is unavailable.
    }
  }

  setVolume(percent: number): void {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100)
      throw new Error("Cue volume must be between 0 and 100 percent.");
    this.volumePercent = percent;
    if (this.output) this.output.gain.value = volumeGain(percent);
  }

  play(cue: Cue): void {
    if (this.context) this.start(this.definitions[cue], false, cue);
    this.played(cue);
  }

  stopHealthyHeartbeat(): void {
    for (const stop of this.heartbeats) stop();
  }

  /** Each active condition shares this loop until all requests have ended. */
  loopProblem(onAvailabilityChange: AlarmAvailability): () => void {
    return this.requestAlarm(onAvailabilityChange);
  }

  loopAllowanceWarning(onAvailabilityChange: AlarmAvailability): () => void {
    return this.requestAlarm(onAvailabilityChange);
  }

  loopVisibilityWarning(onAvailabilityChange: AlarmAvailability = () => {}): () => void {
    return this.requestAlarm(onAvailabilityChange);
  }

  private requestAlarm(onAvailabilityChange: AlarmAvailability): () => void {
    const context = this.context;
    if (!context || (!this.alarm && context.state !== "running")) {
      onAvailabilityChange(false);
      return () => {};
    }
    const alarm = this.alarm ?? this.startAlarm(context);
    const listener: AlarmAvailability = (available) => onAvailabilityChange(available);
    alarm.listeners.add(listener);
    listener(context.state === "running");
    return () => {
      if (alarm.listeners.delete(listener) && alarm.listeners.size === 0) alarm.stop();
    };
  }

  private startAlarm(context: AudioContext): AlarmLoop {
    const stop = this.start(this.definitions.problem, true, "problem");
    const listeners = new Set<AlarmAvailability>();
    const stateChanged = () => {
      const available = context.state === "running";
      for (const listener of listeners) listener(available);
    };
    const alarm = {
      listeners,
      stop: () => {
        if (this.alarm !== alarm) return;
        this.alarm = null;
        listeners.clear();
        context.removeEventListener("statechange", stateChanged);
        stop();
      },
    };
    this.alarm = alarm;
    context.addEventListener("statechange", stateChanged);
    this.played("problem");
    return alarm;
  }

  dispose(): void {
    this.alarm?.stop();
    const context = this.context;
    this.context = null;
    for (const source of this.sources) {
      source.stop();
      source.disconnect();
    }
    this.sources.clear();
    this.heartbeats.clear();
    this.output?.disconnect();
    this.output = null;
    this.limiter?.disconnect();
    this.limiter = null;
    if (context) void context.close().catch(() => {});
  }

  private played(role: FeedbackRole): void {
    this.count++;
    this.onEvent(role, "started", this.count);
  }

  private start(value: SoundDefinition, loop: boolean, role: FeedbackRole): () => void {
    const context = this.context!;
    let buffer = this.decoded.get(value.id);
    if (!buffer) {
      const samples = synthesizeSound(value, context.sampleRate);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(Float32Array.from(samples), 0);
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.connect(this.output!);
    this.sources.add(source);
    let cleaned = false;
    const clean = () => {
      if (cleaned) return;
      cleaned = true;
      this.sources.delete(source);
      this.heartbeats.delete(stop);
      source.disconnect();
      this.onEvent(role, "stopped", this.count);
    };
    const stop = () => {
      if (cleaned) return;
      source.stop();
      clean();
    };
    source.addEventListener("ended", clean, { once: true });
    try {
      source.start();
    } catch (error) {
      clean();
      throw error;
    }
    if (role === "healthy-heartbeat") this.heartbeats.add(stop);
    return stop;
  }

  private async loadAsset(value: SoundDefinition): Promise<void> {
    if (!value.asset || this.decoded.has(value.id)) return;
    const response = await fetch(value.asset);
    if (!response.ok) throw new Error(`Could not load bundled sound ${value.id}.`);
    const decoded = await this.context!.decodeAudioData(await response.arrayBuffer());
    const samples = new Float32Array(decoded.length);
    for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
      const input = decoded.getChannelData(channel);
      for (let index = 0; index < samples.length; index++) {
        samples[index] = samples[index]! + input[index]! / decoded.numberOfChannels;
      }
    }
    const normalized = normalizeSound(samples);
    const buffer = this.context!.createBuffer(1, normalized.length, decoded.sampleRate);
    buffer.copyToChannel(Float32Array.from(normalized), 0);
    this.decoded.set(value.id, buffer);
  }
}

/** What production Capture feedback needs from sound playback. */
export interface Cues extends ProblemSound {
  prepare(): void | Promise<void>;
  setVolume(percent: number): void;
  play(cue: Cue): void;
  stopHealthyHeartbeat?(): void;
  loopAllowanceWarning?(onAvailabilityChange: AlarmAvailability): () => void;
  loopVisibilityWarning?(onAvailabilityChange: AlarmAvailability): () => void;
  dispose(): void;
}

/** Shift the exponential to start at zero and scale it so 50% matches the former 70%. */
function volumeGain(percent: number): number {
  const midpointGain = 10 ** (7.2 / 20);
  const growthRate = (Math.LN10 * (1.8 / 5)) / 20;
  return midpointGain * (Math.expm1(growthRate * percent) / Math.expm1(growthRate * 50));
}
