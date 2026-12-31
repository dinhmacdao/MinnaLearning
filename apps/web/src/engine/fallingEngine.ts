import {
  DEFAULT_FALLING_SETTINGS,
  shuffleArray,
  type FallingSettings,
  type StudyItem,
} from '@nihongo/shared';

const FALLING_SETTINGS_LS_KEY = 'nihongo-falling-settings-v1';

export const FALLING_SETTINGS_LIMITS = {
  spawnInterval: { min: 300, max: 15000 },
  fallSpeed: { min: 10, max: 500 },
  bottomDwell: { min: 200, max: 10000 },
} as const;

export function loadFallingSettings(): FallingSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_FALLING_SETTINGS };
  try {
    const raw = window.localStorage.getItem(FALLING_SETTINGS_LS_KEY);
    if (!raw) return { ...DEFAULT_FALLING_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<FallingSettings>;

    const clamp = (
      val: unknown,
      fallback: number,
      limits: { min: number; max: number },
    ): number => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(limits.max, Math.max(limits.min, Math.round(n)));
    };

    return {
      ...DEFAULT_FALLING_SETTINGS,
      spawnInterval: clamp(
        parsed.spawnInterval,
        DEFAULT_FALLING_SETTINGS.spawnInterval,
        FALLING_SETTINGS_LIMITS.spawnInterval,
      ),
      fallSpeed: clamp(
        parsed.fallSpeed,
        DEFAULT_FALLING_SETTINGS.fallSpeed,
        FALLING_SETTINGS_LIMITS.fallSpeed,
      ),
      bottomDwell: clamp(
        parsed.bottomDwell,
        DEFAULT_FALLING_SETTINGS.bottomDwell,
        FALLING_SETTINGS_LIMITS.bottomDwell,
      ),
    };
  } catch {
    return { ...DEFAULT_FALLING_SETTINGS };
  }
}

export function saveFallingSettings(settings: FallingSettings): void {
  if (typeof window === 'undefined') return;
  const clamp = (val: number, fallback: number, limits: { min: number; max: number }) =>
    Number.isFinite(val)
      ? Math.min(limits.max, Math.max(limits.min, Math.round(val)))
      : fallback;
  try {
    window.localStorage.setItem(
      FALLING_SETTINGS_LS_KEY,
      JSON.stringify({
        spawnInterval: clamp(
          settings.spawnInterval,
          DEFAULT_FALLING_SETTINGS.spawnInterval,
          FALLING_SETTINGS_LIMITS.spawnInterval,
        ),
        fallSpeed: clamp(
          settings.fallSpeed,
          DEFAULT_FALLING_SETTINGS.fallSpeed,
          FALLING_SETTINGS_LIMITS.fallSpeed,
        ),
        bottomDwell: clamp(
          settings.bottomDwell,
          DEFAULT_FALLING_SETTINGS.bottomDwell,
          FALLING_SETTINGS_LIMITS.bottomDwell,
        ),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function normalizeAnswer(raw: string): string {
  return raw.trim().toLowerCase();
}

export function estimateWordWidth(item: StudyItem): number {
  let longest = 0;
  for (const r of item.romaji) {
    if (r.length > longest) longest = r.length;
  }
  return Math.max(item.prompt.length, longest) * 18 + 24;
}

export type FallingWordState = 'falling' | 'dwell' | 'gone';

export interface ActiveFallingWord {
  id: number;
  spawnOrder: number;
  item: StudyItem;
  prompt: string;
  romaji: string[];
  estWidth: number;
  x: number;
  y: number;
  state: FallingWordState;
  spawnedAt: number;
  dwellStart: number | null;
  warnAt: number | null;
  dangerAt: number | null;
}

export interface FallingSessionState {
  queue: StudyItem[];
  active: ActiveFallingWord[];
  correctItems: StudyItem[];
  unknownItems: StudyItem[];
  settings: FallingSettings;
  done: boolean;
  queueIndex: number;
  elapsedMs: number;
  lastSpawnedAt: number;
}

export interface FallingSession {
  state: FallingSessionState;
  spawn: (elapsedMs: number) => ActiveFallingWord | null;
  update: (elapsedMs: number) => { expiredItems: StudyItem[] };
  submit: (rawAnswer: string, elapsedMs?: number) => ActiveFallingWord | null;
  isDone: () => boolean;
}

const ANTI_OVERLAP_TOP_Y = 100;
const ANTI_OVERLAP_PADDING = 16;
const ANTI_OVERLAP_ATTEMPTS = 15;

/**
 * Pick X coordinate avoiding overlap with words currently near the top (y < 100).
 * Tries up to 15 random positions; falls back to the X furthest from top words.
 */
function pickAntiOverlapX(
  activeWords: readonly ActiveFallingWord[],
  estWidth: number,
  areaWidth: number,
  rng: () => number,
): number {
  const maxX = Math.max(0, areaWidth - estWidth);
  if (maxX === 0) return 0;

  const topWords = activeWords.filter(
    (w) => w.state !== 'gone' && w.y < ANTI_OVERLAP_TOP_Y,
  );
  if (topWords.length === 0) {
    return rng() * maxX;
  }

  const overlaps = (candidateX: number): boolean => {
    const cLeft = candidateX;
    const cRight = candidateX + estWidth + ANTI_OVERLAP_PADDING;
    for (const tw of topWords) {
      const tLeft = tw.x;
      const tRight = tw.x + tw.estWidth + ANTI_OVERLAP_PADDING;
      if (cLeft < tRight && cRight > tLeft) {
        return true;
      }
    }
    return false;
  };

  for (let i = 0; i < ANTI_OVERLAP_ATTEMPTS; i++) {
    const candidate = rng() * maxX;
    if (!overlaps(candidate)) {
      return candidate;
    }
  }

  // Fallback: sample candidates across [0, maxX] and pick the one furthest from top words
  let bestX = 0;
  let bestMinDist = -1;
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const candidate = (maxX * i) / steps;
    const candidateCenter = candidate + estWidth / 2;
    let minDist = Number.POSITIVE_INFINITY;
    for (const tw of topWords) {
      const twCenter = tw.x + tw.estWidth / 2;
      const dist = Math.abs(candidateCenter - twCenter);
      if (dist < minDist) minDist = dist;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestX = candidate;
    }
  }

  return bestX;
}

/** Find the lowest active word matching the answer (tie-breaker: earlier spawnOrder). */
export function matchTarget(
  activeWords: readonly ActiveFallingWord[],
  rawAnswer: string,
): ActiveFallingWord | null {
  const normalized = normalizeAnswer(rawAnswer);
  if (normalized === '') return null;

  const EPS = 0.001;
  let best: ActiveFallingWord | null = null;

  for (const w of activeWords) {
    if (w.state === 'gone') continue;
    const hit = w.romaji.some((r) => normalizeAnswer(r) === normalized);
    if (!hit) continue;

    if (best === null) {
      best = w;
      continue;
    }
    if (w.y > best.y + EPS) {
      best = w;
    } else if (Math.abs(w.y - best.y) <= EPS && w.spawnOrder < best.spawnOrder) {
      best = w;
    }
  }

  return best;
}

export function createFallingSession(
  items: readonly StudyItem[],
  settings: FallingSettings,
  opts: { rng?: () => number } = {},
): FallingSession {
  const rng = opts.rng ?? Math.random;
  const playable = items.filter((it) => it.romaji.length > 0);
  const queue = shuffleArray(playable, rng);

  const state: FallingSessionState = {
    queue,
    active: [],
    correctItems: [],
    unknownItems: [],
    settings: {
      ...settings,
      spawnInterval: Math.max(
        FALLING_SETTINGS_LIMITS.spawnInterval.min,
        Math.min(FALLING_SETTINGS_LIMITS.spawnInterval.max, settings.spawnInterval || DEFAULT_FALLING_SETTINGS.spawnInterval),
      ),
      fallSpeed: Math.max(
        FALLING_SETTINGS_LIMITS.fallSpeed.min,
        Math.min(FALLING_SETTINGS_LIMITS.fallSpeed.max, settings.fallSpeed || DEFAULT_FALLING_SETTINGS.fallSpeed),
      ),
      bottomDwell: Math.max(
        FALLING_SETTINGS_LIMITS.bottomDwell.min,
        Math.min(FALLING_SETTINGS_LIMITS.bottomDwell.max, settings.bottomDwell || DEFAULT_FALLING_SETTINGS.bottomDwell),
      ),
    },
    done: queue.length === 0,
    queueIndex: 0,
    elapsedMs: 0,
    lastSpawnedAt: -Infinity,
  };

  function isDone(): boolean {
    return state.queueIndex >= state.queue.length && state.active.length === 0;
  }

  function spawn(elapsedMs: number): ActiveFallingWord | null {
    if (state.queueIndex >= state.queue.length) return null;
    if (elapsedMs - state.lastSpawnedAt < state.settings.spawnInterval) return null;

    const item = state.queue[state.queueIndex];
    const estWidth = estimateWordWidth(item);
    const x = pickAntiOverlapX(state.active, estWidth, state.settings.areaWidth, rng);

    const word: ActiveFallingWord = {
      id: state.queueIndex,
      spawnOrder: state.queueIndex,
      item,
      prompt: item.prompt,
      romaji: item.romaji.slice(),
      estWidth,
      x,
      y: -state.settings.wordHeight,
      state: 'falling',
      spawnedAt: elapsedMs,
      dwellStart: null,
      warnAt: null,
      dangerAt: null,
    };

    state.active.push(word);
    state.queueIndex += 1;
    state.lastSpawnedAt = elapsedMs;
    state.elapsedMs = elapsedMs;
    return word;
  }

  function update(elapsedMs: number): { expiredItems: StudyItem[] } {
    state.elapsedMs = elapsedMs;
    const kept: ActiveFallingWord[] = [];
    const expiredItems: StudyItem[] = [];

    const safeFallSpeed = Math.max(
      FALLING_SETTINGS_LIMITS.fallSpeed.min,
      state.settings.fallSpeed,
    );
    const bottomY = Math.max(0, state.settings.areaHeight - state.settings.wordHeight);

    for (const w of state.active) {
      if (w.state === 'gone') continue;

      if (w.state === 'falling') {
        w.y =
          -state.settings.wordHeight +
          (safeFallSpeed * (elapsedMs - w.spawnedAt)) / 1000;

        if (w.y >= bottomY) {
          w.y = bottomY;
          w.state = 'dwell';
          w.dwellStart =
            w.spawnedAt +
            ((bottomY + state.settings.wordHeight) * 1000) / safeFallSpeed;
        }
      }

      if (w.state === 'dwell' && w.dwellStart !== null) {
        w.y = bottomY;
        const warnMs = state.settings.bottomDwell * 0.4;
        const dangerMs = state.settings.bottomDwell * 0.7;

        if (w.warnAt === null && elapsedMs - w.dwellStart >= warnMs) {
          w.warnAt = elapsedMs;
        }
        if (w.dangerAt === null && elapsedMs - w.dwellStart >= dangerMs) {
          w.dangerAt = elapsedMs;
        }
        if (elapsedMs - w.dwellStart >= state.settings.bottomDwell) {
          state.unknownItems.push(w.item);
          expiredItems.push(w.item);
          w.state = 'gone';
          continue;
        }
      }

      kept.push(w);
    }

    state.active = kept;
    state.done = isDone();
    return { expiredItems };
  }

  function submit(rawAnswer: string, elapsedMs?: number): ActiveFallingWord | null {
    if (typeof elapsedMs === 'number') state.elapsedMs = elapsedMs;
    const target = matchTarget(state.active, rawAnswer);
    if (!target) return null;

    state.correctItems.push(target.item);
    target.state = 'gone';
    const idx = state.active.indexOf(target);
    if (idx !== -1) state.active.splice(idx, 1);
    state.done = isDone();
    return target;
  }

  state.done = isDone();
  return { state, spawn, update, submit, isDone };
}