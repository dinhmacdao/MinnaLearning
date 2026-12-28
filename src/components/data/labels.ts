import type { DomainType, SubType } from '../../types/study';

export const DOMAIN_LABELS: Record<DomainType, string> = {
  vocab: 'Từ vựng',
  grammar: 'Ngữ pháp & Biểu đạt',
  conjugation: 'Chia thì',
};

export const SUBTYPE_LABELS: Record<SubType, string> = {
  noun: 'Danh từ',
  verb: 'Động từ',
  adj: 'Tính từ',
  adv: 'Phó từ',
  other: 'Khác',
  grammar: 'Ngữ pháp',
  phrase: 'Mẫu câu',
  special: 'Từ đặc biệt',
  v1: 'Nhóm I (V1)',
  v2: 'Nhóm II (V2)',
  v3: 'Nhóm III (V3)',
};
