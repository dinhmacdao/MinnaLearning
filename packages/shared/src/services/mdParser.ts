import yaml from 'js-yaml';
import {
  DOMAIN_SUBTYPES,
  type DomainType,
  type MdParseError,
  type MdParseResult,
  type StudyItemInput,
  type SubType,
} from '../types/study';

const VALID_DOMAINS: readonly DomainType[] = ['vocab', 'grammar', 'conjugation', 'other'];
const MACRON_REGEX = /[āīūēōĀĪŪĒŌâîûêôÂÎÛÊÔ]/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Normalize prompt text so formatting/whitespace differences keep the same deterministic ID. */
export function normalizePrompt(prompt: string): string {
  return prompt.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Produce a Firestore-safe slug segment for group IDs. */
function slugifyGroup(group: string): string {
  const slug = group
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug || 'group';
}

/**
 * Deterministic 64-bit hex hash (two independent 32-bit FNV-1a lanes).
 * Synchronous and collision-resistant for short study prompts.
 */
function hashPrompt(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

/**
 * Generate deterministic Firestore document ID: `${domain}_${group}_${hash(prompt)}`.
 * Re-importing the same item always yields the exact same ID so weakScore is preserved.
 */
export function generateStudyItemId(
  domain: DomainType,
  group: string,
  prompt: string,
): string {
  const safeGroup = slugifyGroup(group);
  const normalizedKey = `${domain}|${group.normalize('NFKC').trim().toLowerCase()}|${normalizePrompt(prompt)}`;
  return `${domain}_${safeGroup}_${hashPrompt(normalizedKey)}`;
}

interface SplitResult {
  frontmatterText: string;
  frontmatterStartLine: number; // 1-based
  bodyText: string;
  bodyStartLine: number; // 1-based
}

function splitFrontmatterAndBody(rawText: string): SplitResult | MdParseError {
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');

  let openIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '') continue;
    if (trimmed === '---') {
      openIdx = i;
    }
    break;
  }

  if (openIdx === -1) {
    return {
      line: 1,
      message: 'Thiếu YAML frontmatter mở đầu bằng dòng "---".',
    };
  }

  let closeIdx = -1;
  for (let i = openIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      closeIdx = i;
      break;
    }
  }

  if (closeIdx === -1) {
    return {
      line: openIdx + 1,
      message: 'Thiếu dòng "---" đóng YAML frontmatter.',
    };
  }

  const frontmatterText = lines.slice(openIdx + 1, closeIdx).join('\n');
  const bodyText = lines.slice(closeIdx + 1).join('\n');

  return {
    frontmatterText,
    frontmatterStartLine: openIdx + 2,
    bodyText,
    bodyStartLine: closeIdx + 2,
  };
}

function findKeyLine(lines: string[], baseLine: number, key: string): number | undefined {
  const pattern = new RegExp(`^\\s*${key}\\s*:`);
  for (let i = 0; i < lines.length; i++) {
    if (pattern.test(lines[i])) {
      return baseLine + i;
    }
  }
  return undefined;
}

/**
 * Scan body lines under `items:` to estimate the 1-based start/end line span of each item.
 */
function mapBodyItemLineSpans(
  bodyLines: string[],
  bodyStartLine: number,
): Array<{ start: number; end: number }> {
  let itemsKeyIdx = -1;
  let itemsIndent = -1;
  for (let i = 0; i < bodyLines.length; i++) {
    const m = bodyLines[i].match(/^(\s*)items\s*:/);
    if (m) {
      itemsKeyIdx = i;
      itemsIndent = m[1].length;
      break;
    }
  }
  if (itemsKeyIdx === -1) return [];

  let entryIndent = -1;
  const entryLineIndices: number[] = [];

  for (let i = itemsKeyIdx + 1; i < bodyLines.length; i++) {
    const line = bodyLines[i];
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;

    const leadingSpaces = line.match(/^(\s*)/)?.[1].length ?? 0;
    // Left the `items:` block if a non-list key returns to <= itemsIndent
    if (leadingSpaces <= itemsIndent && !trimmed.startsWith('-')) {
      break;
    }

    if (trimmed.startsWith('-')) {
      if (entryIndent === -1) {
        entryIndent = leadingSpaces;
      }
      if (leadingSpaces === entryIndent) {
        entryLineIndices.push(i);
      }
    }
  }

  return entryLineIndices.map((startIdx, idx) => {
    const nextIdx =
      idx + 1 < entryLineIndices.length ? entryLineIndices[idx + 1] - 1 : bodyLines.length - 1;
    return {
      start: bodyStartLine + startIdx,
      end: bodyStartLine + Math.max(startIdx, nextIdx),
    };
  });
}

function findFieldLineInSpan(
  bodyLines: string[],
  bodyStartLine: number,
  span: { start: number; end: number } | undefined,
  key: string,
): number | undefined {
  if (!span) return undefined;
  const startOffset = Math.max(0, span.start - bodyStartLine);
  const endOffset = Math.min(bodyLines.length - 1, span.end - bodyStartLine);
  const pattern = new RegExp(`^\\s*(?:-\\s+)?${key}\\s*:`);
  for (let i = startOffset; i <= endOffset; i++) {
    if (pattern.test(bodyLines[i])) {
      return bodyStartLine + i;
    }
  }
  return span.start;
}

function extractYamlErrorLine(err: unknown, baseLine: number): number | undefined {
  if (err && typeof err === 'object' && 'mark' in err) {
    const mark = (err as { mark?: { line?: number } }).mark;
    if (typeof mark?.line === 'number') {
      return baseLine + mark.line;
    }
  }
  return baseLine;
}

/**
 * Parse and validate a single Markdown study file (`--- frontmatter ---` + YAML `items:`).
 * Never throws; returns detailed line-numbered validation errors when invalid.
 */
export function parseMdContent(rawText: string, filename: string): MdParseResult {
  const errors: MdParseError[] = [];
  const split = splitFrontmatterAndBody(rawText);

  if ('message' in split) {
    return { filename, ok: false, items: [], errors: [split] };
  }

  const fmLines = split.frontmatterText.split('\n');
  const bodyLines = split.bodyText.split('\n');

  let frontmatter: unknown;
  try {
    frontmatter = yaml.load(split.frontmatterText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      filename,
      ok: false,
      items: [],
      errors: [
        {
          line: extractYamlErrorLine(err, split.frontmatterStartLine),
          message: `Lỗi cú pháp YAML trong frontmatter: ${msg}`,
        },
      ],
    };
  }

  if (!isPlainObject(frontmatter)) {
    return {
      filename,
      ok: false,
      items: [],
      errors: [
        {
          line: split.frontmatterStartLine,
          message: 'Frontmatter phải là object YAML chứa domain, group và groupTitle.',
        },
      ],
    };
  }

  // Validate frontmatter fields
  let domain: DomainType | null = null;
  if (typeof frontmatter.domain !== 'string' || !VALID_DOMAINS.includes(frontmatter.domain as DomainType)) {
    errors.push({
      line: findKeyLine(fmLines, split.frontmatterStartLine, 'domain') ?? split.frontmatterStartLine,
      message: `Trường 'domain' không hợp lệ (bắt buộc là một trong: ${VALID_DOMAINS.join(', ')}).`,
    });
  } else {
    domain = frontmatter.domain as DomainType;
  }

  let group = '';
  const rawGroup = frontmatter.group;
  if (typeof rawGroup === 'number' && Number.isFinite(rawGroup)) {
    group = String(rawGroup);
  } else if (typeof rawGroup === 'string' && rawGroup.trim() !== '') {
    group = rawGroup.trim();
  } else {
    errors.push({
      line: findKeyLine(fmLines, split.frontmatterStartLine, 'group') ?? split.frontmatterStartLine,
      message: "Thiếu hoặc sai trường 'group' trong frontmatter (phải là chuỗi hoặc số khác rỗng).",
    });
  }

  let groupTitle = '';
  if (typeof frontmatter.groupTitle === 'string' && frontmatter.groupTitle.trim() !== '') {
    groupTitle = frontmatter.groupTitle.trim();
  } else {
    errors.push({
      line:
        findKeyLine(fmLines, split.frontmatterStartLine, 'groupTitle') ??
        split.frontmatterStartLine,
      message: "Thiếu hoặc sai trường 'groupTitle' trong frontmatter (phải là chuỗi khác rỗng).",
    });
  }

  // Parse body YAML
  let body: unknown;
  try {
    body = yaml.load(split.bodyText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push({
      line: extractYamlErrorLine(err, split.bodyStartLine),
      message: `Lỗi cú pháp YAML trong phần nội dung items: ${msg}`,
    });
    return { filename, ok: false, items: [], errors };
  }

  if (!isPlainObject(body)) {
    errors.push({
      line: split.bodyStartLine,
      message: "Phần thân file phải là object YAML có khóa 'items:'.",
    });
    return { filename, ok: false, items: [], errors };
  }

  if (!Array.isArray(body.items)) {
    errors.push({
      line: findKeyLine(bodyLines, split.bodyStartLine, 'items') ?? split.bodyStartLine,
      message: "Trường 'items' bắt buộc phải là một danh sách (array).",
    });
    return { filename, ok: false, items: [], errors };
  }

  if (body.items.length === 0) {
    errors.push({
      line: findKeyLine(bodyLines, split.bodyStartLine, 'items') ?? split.bodyStartLine,
      message: "Danh sách 'items' không được rỗng.",
    });
    return { filename, ok: false, items: [], errors };
  }

  const itemSpans = mapBodyItemLineSpans(bodyLines, split.bodyStartLine);
  const validItems: StudyItemInput[] = [];
  const seenIds = new Map<string, { entry: string; line?: number }>();
  const allowedSubTypes = domain ? DOMAIN_SUBTYPES[domain] : [];

  body.items.forEach((rawEntry, index) => {
    const entryKey = `items[${index}]`;
    const span = itemSpans[index];
    const entryLine = span?.start;
    let entryHasError = false;

    if (!isPlainObject(rawEntry)) {
      errors.push({
        line: entryLine,
        entry: entryKey,
        message: `Mục ${entryKey} phải là một object YAML.`,
      });
      return;
    }

    // prompt
    let prompt = '';
    if (typeof rawEntry.prompt !== 'string' || rawEntry.prompt.trim() === '') {
      errors.push({
        line: findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'prompt'),
        entry: entryKey,
        message: `Mục ${entryKey}: thiếu hoặc sai trường 'prompt' (phải là chuỗi khác rỗng).`,
      });
      entryHasError = true;
    } else {
      prompt = rawEntry.prompt.trim();
    }

    // meaning
    let meaning = '';
    if (typeof rawEntry.meaning !== 'string' || rawEntry.meaning.trim() === '') {
      errors.push({
        line: findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'meaning'),
        entry: entryKey,
        message: `Mục ${entryKey}${prompt ? ` ("${prompt}")` : ''}: thiếu hoặc sai trường 'meaning'.`,
      });
      entryHasError = true;
    } else {
      meaning = rawEntry.meaning.trim();
    }

    // subType
    let subType: SubType | null = null;
    if (typeof rawEntry.subType !== 'string' || rawEntry.subType.trim() === '') {
      errors.push({
        line: findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'subType'),
        entry: entryKey,
        message: `Mục ${entryKey}${prompt ? ` ("${prompt}")` : ''}: thiếu trường 'subType'${
          allowedSubTypes.length ? ` (hợp lệ: ${allowedSubTypes.join(', ')})` : ''
        }.`,
      });
      entryHasError = true;
    } else if (domain && !allowedSubTypes.includes(rawEntry.subType.trim() as SubType)) {
      errors.push({
        line: findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'subType'),
        entry: entryKey,
        message: `Mục ${entryKey}${prompt ? ` ("${prompt}")` : ''}: subType "${rawEntry.subType}" không thuộc domain "${domain}" (hợp lệ: ${allowedSubTypes.join(', ')}).`,
      });
      entryHasError = true;
    } else {
      subType = rawEntry.subType.trim() as SubType;
    }

    // kana (optional)
    let kana: string | undefined;
    if (rawEntry.kana !== undefined && rawEntry.kana !== null) {
      if (typeof rawEntry.kana !== 'string') {
        errors.push({
          line: findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'kana'),
          entry: entryKey,
          message: `Mục ${entryKey}: trường 'kana' phải là chuỗi.`,
        });
        entryHasError = true;
      } else if (rawEntry.kana.trim() !== '') {
        kana = rawEntry.kana.trim();
      }
    }

    // note (optional)
    let note: string | undefined;
    if (rawEntry.note !== undefined && rawEntry.note !== null) {
      if (typeof rawEntry.note !== 'string') {
        errors.push({
          line: findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'note'),
          entry: entryKey,
          message: `Mục ${entryKey}: trường 'note' phải là chuỗi.`,
        });
        entryHasError = true;
      } else if (rawEntry.note.trim() !== '') {
        note = rawEntry.note.trim();
      }
    }

    // romaji
    const romaji: string[] = [];
    const romajiLine = findFieldLineInSpan(bodyLines, split.bodyStartLine, span, 'romaji');
    if (rawEntry.romaji === undefined || rawEntry.romaji === null) {
      if (domain === 'vocab') {
        errors.push({
          line: romajiLine,
          entry: entryKey,
          message: `Mục ${entryKey}${prompt ? ` ("${prompt}")` : ''}: từ vựng bắt buộc phải có mảng 'romaji' khác rỗng.`,
        });
        entryHasError = true;
      }
    } else if (!Array.isArray(rawEntry.romaji)) {
      errors.push({
        line: romajiLine,
        entry: entryKey,
        message: `Mục ${entryKey}${prompt ? ` ("${prompt}")` : ''}: trường 'romaji' phải là danh sách (array) các chuỗi.`,
      });
      entryHasError = true;
    } else if (domain === 'vocab' && rawEntry.romaji.length === 0) {
      errors.push({
        line: romajiLine,
        entry: entryKey,
        message: `Mục ${entryKey}${prompt ? ` ("${prompt}")` : ''}: mảng 'romaji' của từ vựng không được rỗng.`,
      });
      entryHasError = true;
    } else {
      const seenRomaji = new Set<string>();
      rawEntry.romaji.forEach((r, rIdx) => {
        if (typeof r !== 'string' || r.trim() === '') {
          errors.push({
            line: romajiLine,
            entry: `${entryKey}.romaji[${rIdx}]`,
            message: `Mục ${entryKey}: romaji[${rIdx}] phải là chuỗi khác rỗng.`,
          });
          entryHasError = true;
        } else {
          const clean = r.trim();
          if (MACRON_REGEX.test(clean)) {
            errors.push({
              line: romajiLine,
              entry: `${entryKey}.romaji[${rIdx}]`,
              message: `Mục ${entryKey}: romaji "${clean}" chứa ký tự trường âm macron (ō/ū/ā/ī/ē). Hãy viết chuẩn bằng ou/uu/aa/ii/ee.`,
            });
            entryHasError = true;
            return;
          }
          const key = clean.toLowerCase();
          if (seenRomaji.has(key)) {
            errors.push({
              line: romajiLine,
              entry: `${entryKey}.romaji[${rIdx}]`,
              message: `Mục ${entryKey}: romaji bị trùng "${clean}".`,
            });
            entryHasError = true;
          } else {
            seenRomaji.add(key);
            romaji.push(clean);
          }
        }
      });
    }

    if (entryHasError || !domain || !group || !groupTitle || !subType) {
      return;
    }

    const id = generateStudyItemId(domain, group, prompt);
    const existing = seenIds.get(id);
    if (existing) {
      errors.push({
        line: entryLine,
        entry: entryKey,
        message: `Mục ${entryKey}: trùng lặp prompt "${prompt}" với ${existing.entry}${
          existing.line ? ` (dòng ${existing.line})` : ''
        }.`,
      });
      return;
    }
    seenIds.set(id, { entry: entryKey, line: entryLine });

    const item: StudyItemInput = {
      id,
      domain,
      subType,
      group,
      groupTitle,
      prompt,
      romaji,
      meaning,
      ...(kana !== undefined ? { kana } : {}),
      ...(note !== undefined ? { note } : {}),
    };

    validItems.push(item);
  });

  return {
    filename,
    ok: errors.length === 0,
    items: errors.length === 0 ? validItems : [],
    errors,
  };
}

/** Read and parse multiple browser File objects (.md). */
export async function parseMdFiles(files: File[]): Promise<MdParseResult[]> {
  const results: MdParseResult[] = [];
  for (const file of files) {
    if (!file.name.toLowerCase().endsWith('.md')) {
      results.push({
        filename: file.name,
        ok: false,
        items: [],
        errors: [
          {
            message: 'Chỉ hỗ trợ tệp định dạng .md (Markdown chứa YAML frontmatter + items).',
          },
        ],
      });
      continue;
    }

    try {
      const content = await file.text();
      results.push(parseMdContent(content, file.name));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({
        filename: file.name,
        ok: false,
        items: [],
        errors: [{ message: `Không thể đọc tệp: ${msg}` }],
      });
    }
  }
  return results;
}
