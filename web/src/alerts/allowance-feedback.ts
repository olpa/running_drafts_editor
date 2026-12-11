import { computed, inject, shallowRef, type InjectionKey, type Ref } from "vue";
import type { AlarmAvailability, ProblemSound } from "./capture-alerts.ts";
import { browserScheduler, type Scheduler } from "../recording/frame-timing.ts";

export type AllowanceDimension = "storage" | "duration";

export interface AllowanceFeedback {
  readonly active: Readonly<Ref<boolean>>;
  readonly soundUnavailable: Readonly<Ref<boolean>>;
  play(dimension: AllowanceDimension): void;
  silence(): void;
  dispose(): void;
}

/** Bounded warning playback; it is not an acknowledgement-governed Capture alert. */
export function createAllowanceFeedback(
  sound: ProblemSound & {
    loopAllowanceWarning?: (onAvailabilityChange: AlarmAvailability) => () => void;
  },
  scheduler: Scheduler = browserScheduler,
): AllowanceFeedback {
  const activeDimensions = shallowRef<ReadonlyMap<AllowanceDimension, boolean>>(new Map());
  const stops = new Map<AllowanceDimension, () => void>();
  const timers = new Map<AllowanceDimension, () => void>();
  let generation = 0;
  let disposed = false;

  function finish(dimension: AllowanceDimension): void {
    timers.get(dimension)?.();
    timers.delete(dimension);
    try {
      stops.get(dimension)?.();
    } catch {
      // Sound cleanup never changes warning state.
    }
    stops.delete(dimension);
    const next = new Map(activeDimensions.value);
    next.delete(dimension);
    activeDimensions.value = next;
  }

  function silence(): void {
    generation++;
    for (const dimension of [...activeDimensions.value.keys()]) finish(dimension);
  }

  return {
    active: computed(() => activeDimensions.value.size > 0),
    soundUnavailable: computed(
      () =>
        activeDimensions.value.size > 0 &&
        ![...activeDimensions.value.values()].some((available) => available),
    ),
    play(dimension) {
      if (disposed || activeDimensions.value.has(dimension)) return;
      const current = generation;
      function setAvailable(available: boolean): void {
        activeDimensions.value = new Map(activeDimensions.value).set(dimension, available);
      }
      setAvailable(true);
      try {
        const loop = sound.loopAllowanceWarning?.bind(sound) ?? sound.loopProblem.bind(sound);
        stops.set(
          dimension,
          loop((available) => {
            if (!disposed && current === generation && activeDimensions.value.has(dimension)) {
              setAvailable(available);
            }
          }),
        );
      } catch {
        setAvailable(false);
      }
      timers.set(
        dimension,
        scheduler.schedule(3_000, () => finish(dimension)),
      );
    },
    silence,
    dispose() {
      if (disposed) return;
      disposed = true;
      silence();
    },
  };
}

export const allowanceFeedbackKey: InjectionKey<AllowanceFeedback> = Symbol("allowance-feedback");

export function useAllowanceFeedback(): AllowanceFeedback {
  const feedback = inject(allowanceFeedbackKey);
  if (!feedback) throw new Error("Allowance feedback was not provided.");
  return feedback;
}
