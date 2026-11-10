// 챌린지 아이콘(#151, 시안 v2) — 이모지 대신 색 네모 + 흰 선 아이콘. 지금은 이름 · 카테고리 낱말로 고른다(만들 때 고르기는 따로).
// 홈 · 챌린지 · 그룹 어디서나 같은 챌린지는 같은 아이콘이 되게 순수 함수 하나.
export type IconKey =
  | 'run'
  | 'read'
  | 'globe'
  | 'code'
  | 'leaf'
  | 'music'
  | 'pen'
  | 'heart'
  | 'moon'
  | 'star'
  // 설정 줄(#155)
  | 'person'
  | 'calendar'
  | 'tag'
  | 'bell'
  | 'palette'
  | 'chat'
  | 'wrench'
  | 'link';

const RULES: [IconKey, RegExp][] = [
  ['run', /운동|러닝|달리|조깅|헬스|요가|수영|스트레칭|필라테스|자전거|등산|걷기|축구|농구|홈트|근력/],
  ['leaf', /산책|명상|호흡|휴식|식물|마음/],
  ['moon', /잠|수면|일찍|기상/],
  ['globe', /영어|일본어|중국어|외국어|언어|회화|단어|토익|스페인/],
  ['code', /코딩|개발|알고리즘|프로그래밍|공부|자격증|시험|커리어|업무/],
  ['music', /피아노|기타|음악|노래|드럼|악기|우쿨렐레/],
  ['pen', /일기|블로그|글쓰기|쓰기|글|기록|그림|드로잉/],
  ['read', /독서|책|읽기|뉴스|신문|자기계발/],
  ['heart', /가족|친구|연락|봉사|건강|물 마시기|약/],
];

export function iconFor(name: string, category?: string | null): IconKey {
  for (const [k, re] of RULES) if (re.test(name)) return k;
  if (category) for (const [k, re] of RULES) if (re.test(category)) return k;
  return 'star';
}
