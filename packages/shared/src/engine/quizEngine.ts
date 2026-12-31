import {
  DEFAULT_QUIZ_SETTINGS,
  type DomainType,
  type QuizDirection,
  type QuizDisplayMode,
  type QuizOption,
  type QuizQuestion,
  type QuizSettings,
  type StudyItem,
} from '../types/study';

const QUIZ_SETTINGS_LS_KEY = 'nihongo-quiz-settings-v1';

export const WRONG_DELAY_LIMITS = {
  min: 300,
  max: 10000,
} as const;

export const MAX_QUESTIONS_LIMITS = {
  min: 5,
  max: 500,
} as const;

export function loadQuizSettings(): QuizSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_QUIZ_SETTINGS };
  try {
    const raw = window.localStorage.getItem(QUIZ_SETTINGS_LS_KEY);
    if (!raw) return { ...DEFAULT_QUIZ_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<QuizSettings>;

    const displayMode: QuizDisplayMode =
      parsed.displayMode === 'romaji' || parsed.displayMode === 'kana_kanji'
        ? parsed.displayMode
        : DEFAULT_QUIZ_SETTINGS.displayMode;

    const validDirections: readonly QuizDirection[] = [
      'prompt_to_meaning',
      'prompt_to_reading',
      'meaning_to_prompt',
      'mixed',
    ];
    const direction: QuizDirection =
      parsed.direction && validDirections.includes(parsed.direction)
        ? parsed.direction
        : DEFAULT_QUIZ_SETTINGS.direction;

    const delayNum = Number(parsed.wrongDelayMs);
    const wrongDelayMs = Number.isFinite(delayNum)
      ? Math.min(WRONG_DELAY_LIMITS.max, Math.max(WRONG_DELAY_LIMITS.min, Math.round(delayNum)))
      : DEFAULT_QUIZ_SETTINGS.wrongDelayMs;

    const limitEnabled =
      typeof parsed.limitEnabled === 'boolean'
        ? parsed.limitEnabled
        : DEFAULT_QUIZ_SETTINGS.limitEnabled;

    const maxQNum = Number(parsed.maxQuestions);
    const maxQuestions = Number.isFinite(maxQNum)
      ? Math.min(
          MAX_QUESTIONS_LIMITS.max,
          Math.max(MAX_QUESTIONS_LIMITS.min, Math.round(maxQNum)),
        )
      : DEFAULT_QUIZ_SETTINGS.maxQuestions;

    return { displayMode, direction, wrongDelayMs, limitEnabled, maxQuestions };
  } catch {
    return { ...DEFAULT_QUIZ_SETTINGS };
  }
}

export function saveQuizSettings(settings: QuizSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(QUIZ_SETTINGS_LS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

/** Fisher-Yates shuffle returning a new array. */
export function shuffleArray<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function normalizeText(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeRomajiSet(romaji: readonly string[]): Set<string> {
  const set = new Set<string>();
  for (const r of romaji) {
    const clean = normalizeText(r);
    if (clean !== '') set.add(clean);
  }
  return set;
}

function hasRomajiOverlap(a: ReadonlySet<string>, b: readonly string[]): boolean {
  if (a.size === 0 || b.length === 0) return false;
  for (const r of b) {
    const clean = normalizeText(r);
    if (clean !== '' && a.has(clean)) return true;
  }
  return false;
}

function canUseReadingDirection(item: StudyItem): boolean {
  return Boolean((item.kana && item.kana.trim() !== '') || item.romaji.length > 0);
}

/** Resolve concrete question direction for a single item (handling 'mixed' and missing readings). */
export function resolveDirection(
  item: StudyItem,
  requested: QuizDirection,
  rng: () => number = Math.random,
): Exclude<QuizDirection, 'mixed'> {
  if (requested === 'mixed') {
    const candidates: Array<Exclude<QuizDirection, 'mixed'>> = [
      'prompt_to_meaning',
      'meaning_to_prompt',
    ];
    if ((item.domain === 'vocab' || item.domain === 'other') && canUseReadingDirection(item)) {
      candidates.push('prompt_to_reading');
    }
    return candidates[Math.floor(rng() * candidates.length)];
  }

  if (requested === 'prompt_to_reading' && !canUseReadingDirection(item)) {
    return 'prompt_to_meaning';
  }

  return requested;
}

function formatOptionPresentation(
  item: StudyItem,
  direction: Exclude<QuizDirection, 'mixed'>,
  displayMode: QuizDisplayMode,
): { label: string; secondaryLabel?: string } {
  switch (direction) {
    case 'prompt_to_meaning':
      return { label: item.meaning };

    case 'prompt_to_reading': {
      if (displayMode === 'romaji') {
        return {
          label: item.romaji[0] ?? item.kana ?? item.prompt,
        };
      }
      return {
        label: item.kana ?? item.romaji[0] ?? item.prompt,
      };
    }

    case 'meaning_to_prompt': {
      if (displayMode === 'romaji') {
        const primaryRomaji = item.romaji[0];
        if (primaryRomaji) {
          return {
            label: primaryRomaji,
            secondaryLabel: item.prompt,
          };
        }
        return { label: item.prompt };
      }
      return {
        label: item.prompt,
        secondaryLabel:
          item.kana && normalizeText(item.kana) !== normalizeText(item.prompt)
            ? item.kana
            : undefined,
      };
    }
  }
}

function formatPromptPresentation(
  item: StudyItem,
  direction: Exclude<QuizDirection, 'mixed'>,
  displayMode: QuizDisplayMode,
): { promptText: string; promptSubtext?: string } {
  switch (direction) {
    case 'prompt_to_meaning': {
      if (displayMode === 'romaji') {
        const primaryRomaji = item.romaji[0];
        if (primaryRomaji) {
          return {
            promptText: primaryRomaji,
            promptSubtext: item.prompt,
          };
        }
      }
      return { promptText: item.prompt };
    }

    case 'prompt_to_reading':
      return { promptText: item.prompt };

    case 'meaning_to_prompt':
      return { promptText: item.meaning };
  }
}

/**
 * Select up to 3 smart distractors from `allItems` (NOT limited to the active session items).
 * Priority per MASTER_PLAN.md Edge Case #2:
 *  1. Same domain + same subType, different meaning, zero romaji overlap, unique option label.
 *  2. Same domain (any subType), different meaning, zero romaji overlap, unique option label.
 *  3. If the entire domain pool still yields < 3 distractors, return whatever unique options exist
 *     (so UI renders 2 or 3 buttons cleanly without crashing or duplicating answers).
 */
export function pickSmartDistractors(
  target: StudyItem,
  allItems: readonly StudyItem[],
  direction: Exclude<QuizDirection, 'mixed'>,
  displayMode: QuizDisplayMode,
  rng: () => number = Math.random,
  desiredCount = 3,
): StudyItem[] {
  const targetMeaning = normalizeText(target.meaning);
  const targetRomaji = normalizeRomajiSet(target.romaji);
  const correctLabel = normalizeText(
    formatOptionPresentation(target, direction, displayMode).label,
  );

  const usedIds = new Set<string>([target.id]);
  const usedLabels = new Set<string>([correctLabel]);
  const picked: StudyItem[] = [];

  const isValidDistractor = (candidate: StudyItem): boolean => {
    if (usedIds.has(candidate.id)) return false;
    if (candidate.domain !== target.domain) return false;
    if (normalizeText(candidate.meaning) === targetMeaning) return false;
    if (hasRomajiOverlap(targetRomaji, candidate.romaji)) return false;

    const candidateLabel = normalizeText(
      formatOptionPresentation(candidate, direction, displayMode).label,
    );
    if (candidateLabel === '' || usedLabels.has(candidateLabel)) return false;

    return true;
  };

  const tryPickFromPool = (pool: readonly StudyItem[]) => {
    const shuffled = shuffleArray(pool, rng);
    for (const candidate of shuffled) {
      if (picked.length >= desiredCount) break;
      if (!isValidDistractor(candidate)) continue;

      const candidateLabel = normalizeText(
        formatOptionPresentation(candidate, direction, displayMode).label,
      );
      usedIds.add(candidate.id);
      usedLabels.add(candidateLabel);
      picked.push(candidate);
    }
  };

  // Tier 1: Same domain + same subType
  const tier1 = allItems.filter(
    (item) => item.domain === target.domain && item.subType === target.subType,
  );
  tryPickFromPool(tier1);

  // Tier 2: Same domain (any subType)
  if (picked.length < desiredCount) {
    const tier2 = allItems.filter(
      (item) => item.domain === target.domain && item.subType !== target.subType,
    );
    tryPickFromPool(tier2);
  }

  return picked;
}

/** Build one A/B/C/D QuizQuestion for `target` drawing distractors from `allItems`. */
export function buildQuizQuestion(
  target: StudyItem,
  allItems: readonly StudyItem[],
  settings: Pick<QuizSettings, 'displayMode' | 'direction'>,
  rng: () => number = Math.random,
): QuizQuestion {
  const direction = resolveDirection(target, settings.direction, rng);
  const { promptText, promptSubtext } = formatPromptPresentation(
    target,
    direction,
    settings.displayMode,
  );

  const distractors = pickSmartDistractors(
    target,
    allItems,
    direction,
    settings.displayMode,
    rng,
    3,
  );

  const correctPresentation = formatOptionPresentation(
    target,
    direction,
    settings.displayMode,
  );
  const correctOptionId = `opt_${target.id}`;

  const rawOptions: QuizOption[] = [
    {
      id: correctOptionId,
      label: correctPresentation.label,
      secondaryLabel: correctPresentation.secondaryLabel,
      isCorrect: true,
      sourceItemId: target.id,
    },
    ...distractors.map((dist) => {
      const pres = formatOptionPresentation(dist, direction, settings.displayMode);
      return {
        id: `opt_${dist.id}`,
        label: pres.label,
        secondaryLabel: pres.secondaryLabel,
        isCorrect: false,
        sourceItemId: dist.id,
      };
    }),
  ];

  const options = shuffleArray(rawOptions, rng);

  return {
    item: target,
    direction,
    promptText,
    promptSubtext,
    options,
    correctOptionId,
  };
}

/** Generate a full shuffled quiz session from `sessionItems`, optionally capped by `maxQuestions`, drawing distractors from `allItems`. */
export function createQuizSession(
  sessionItems: readonly StudyItem[],
  allItems: readonly StudyItem[],
  settings: Pick<QuizSettings, 'displayMode' | 'direction'> &
    Partial<Pick<QuizSettings, 'limitEnabled' | 'maxQuestions'>>,
  rng: () => number = Math.random,
): QuizQuestion[] {
  let shuffledTargets = shuffleArray(sessionItems, rng);
  if (
    settings.limitEnabled &&
    typeof settings.maxQuestions === 'number' &&
    settings.maxQuestions > 0 &&
    shuffledTargets.length > settings.maxQuestions
  ) {
    shuffledTargets = shuffledTargets.slice(0, settings.maxQuestions);
  }
  return shuffledTargets.map((target) =>
    buildQuizQuestion(target, allItems, settings, rng),
  );
}

/** Calculate updated weakScore after answering a quiz question (0..3). */
export function computeNextWeakScore(currentWeakScore: number, isCorrect: boolean): number {
  const safeCurrent = Number.isFinite(currentWeakScore) ? currentWeakScore : 0;
  if (isCorrect) {
    return Math.max(0, safeCurrent - 1);
  }
  return Math.min(3, safeCurrent + 2);
}

/** Available direction options tailored to each DomainType (or 'all' for Weak Review). */
export function getDirectionOptionsForDomain(
  domain: DomainType | 'all',
): Array<{ value: QuizDirection; label: string }> {
  if (domain === 'vocab') {
    return [
      { value: 'prompt_to_meaning', label: 'Kanji → Nghĩa' },
      { value: 'prompt_to_reading', label: 'Kanji → Cách đọc' },
      { value: 'meaning_to_prompt', label: 'Nghĩa → Kanji' },
      { value: 'mixed', label: 'Trộn ngẫu nhiên' },
    ];
  }
  if (domain === 'grammar') {
    return [
      { value: 'prompt_to_meaning', label: 'Mẫu ngữ pháp → Nghĩa' },
      { value: 'meaning_to_prompt', label: 'Nghĩa → Mẫu ngữ pháp' },
      { value: 'mixed', label: 'Trộn ngẫu nhiên' },
    ];
  }
  if (domain === 'conjugation') {
    return [
      { value: 'prompt_to_meaning', label: 'V1/V2/V3 + Thể → Cách chia' },
      { value: 'meaning_to_prompt', label: 'Cách chia → V1/V2/V3 + Thể' },
      { value: 'mixed', label: 'Trộn ngẫu nhiên' },
    ];
  }
  if (domain === 'other') {
    return [
      { value: 'prompt_to_meaning', label: 'Tiếng Nhật → Nghĩa' },
      { value: 'prompt_to_reading', label: 'Từ/Cụm → Cách đọc' },
      { value: 'meaning_to_prompt', label: 'Nghĩa → Tiếng Nhật' },
      { value: 'mixed', label: 'Trộn ngẫu nhiên' },
    ];
  }
  return [
    { value: 'prompt_to_meaning', label: 'Tiếng Nhật → Nghĩa' },
    { value: 'prompt_to_reading', label: 'Kanji → Cách đọc (từ vựng)' },
    { value: 'meaning_to_prompt', label: 'Nghĩa → Tiếng Nhật' },
    { value: 'mixed', label: 'Trộn ngẫu nhiên' },
  ];
}
