export type DomainType = 'vocab' | 'grammar' | 'conjugation' | 'other';

export type VocabSubType = 'noun' | 'verb' | 'adj' | 'adv' | 'other';
export type GrammarSubType = 'grammar' | 'phrase' | 'special';
export type ConjugationSubType = 'v1' | 'v2' | 'v3';
export type OtherSubType = 'greeting' | 'conjunction' | 'particle' | 'expression';

export type SubType =
  | VocabSubType
  | GrammarSubType
  | ConjugationSubType
  | OtherSubType;

export const DOMAIN_SUBTYPES: Record<DomainType, readonly SubType[]> = {
  vocab: ['noun', 'verb', 'adj', 'adv', 'other'],
  grammar: ['grammar', 'phrase', 'special'],
  conjugation: ['v1', 'v2', 'v3'],
  other: ['greeting', 'conjunction', 'particle', 'expression'],
} as const;

export interface StudyItem {
  id: string; // Deterministic ID: `${domain}_${group}_${hash(prompt)}`
  domain: DomainType;
  subType: SubType;
  group: string; // "1".."50" hoặc mã thể ("te", "ta", "ru", "nai", "y_chi"...)
  groupTitle: string; // VD: "Bài 42" hoặc "Thể Ru (Từ điển)"
  prompt: string; // Kanji / Mẫu ngữ pháp / Tên quy tắc chia thì
  kana?: string; // Hiragana/Katakana
  romaji: string[]; // Mảng đáp án romaji chấp nhận (cho Rơi từ & chế độ Romaji)
  meaning: string; // Nghĩa tiếng Việt / Công thức chia (vd: "Vimasu -> Vuru")
  note?: string; // Mẹo nhớ, âm Hán Việt, ví dụ ngắn
  weakScore: number; // 0 = đã thuộc; 1..3 = nằm trong Sổ từ chưa thuộc
  starred?: boolean; // true = người dùng đánh dấu sao để xem lại
  updatedAt: number; // Timestamp (ms)
}

/** Input payload parsed from a .md file before merging weakScore/starred/updatedAt */
export type StudyItemInput = Omit<StudyItem, 'weakScore' | 'starred' | 'updatedAt'>;

/** Editable fields in Quick Edit modal (preserving id, domain, group, weakScore) */
export type StudyItemContentPatch = Pick<
  StudyItem,
  'subType' | 'groupTitle' | 'prompt' | 'kana' | 'romaji' | 'meaning' | 'note'
>;

export interface MdParseError {
  line?: number;
  entry?: string;
  message: string;
}

export interface MdParseResult {
  filename: string;
  ok: boolean;
  items: StudyItemInput[];
  errors: MdParseError[];
}

export type QuizDisplayMode = 'romaji' | 'kana_kanji';

export type QuizDirection =
  | 'prompt_to_meaning'
  | 'prompt_to_reading'
  | 'meaning_to_prompt'
  | 'mixed';

export interface QuizSettings {
  displayMode: QuizDisplayMode;
  direction: QuizDirection;
  wrongDelayMs: number;
  limitEnabled: boolean;
  maxQuestions: number;
}

export const DEFAULT_QUIZ_SETTINGS: QuizSettings = {
  displayMode: 'kana_kanji',
  direction: 'prompt_to_meaning',
  wrongDelayMs: 1500,
  limitEnabled: false,
  maxQuestions: 50,
};

export interface QuizOption {
  id: string;
  label: string;
  secondaryLabel?: string;
  isCorrect: boolean;
  sourceItemId: string;
}

export interface QuizQuestion {
  item: StudyItem;
  direction: Exclude<QuizDirection, 'mixed'>;
  promptText: string;
  promptSubtext?: string;
  options: QuizOption[];
  correctOptionId: string;
}

export interface FallingSettings {
  spawnInterval: number; // ms
  fallSpeed: number; // px/s
  bottomDwell: number; // ms
  areaWidth: number; // px
  areaHeight: number; // px
  wordHeight: number; // px
}

export const DEFAULT_FALLING_SETTINGS: FallingSettings = {
  spawnInterval: 2000,
  fallSpeed: 50,
  bottomDwell: 1500,
  areaWidth: 800,
  areaHeight: 600,
  wordHeight: 32,
};

export type StudyMode = 'quiz' | 'falling';

export interface SessionSummary {
  mode: StudyMode;
  total: number;
  correctCount: number;
  unknownItems: StudyItem[];
  starredItems?: StudyItem[];
  startedAt: number;
  finishedAt: number;
}

export type AppScreen = 'home' | 'quiz' | 'falling' | 'results' | 'data';
