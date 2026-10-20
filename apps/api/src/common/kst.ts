// KST 날짜 문자열 'YYYY-MM-DD'. 주 계산(kstWeekStart)은 ① 기본에서 같은 파일에 더한다.
const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });

export function kstDate(at: Date): string {
  return fmt.format(at);
}
