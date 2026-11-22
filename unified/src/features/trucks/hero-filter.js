const normalizeName = value => String(value || "").normalize("NFKC").replace(/[\s·ㆍ._-]/g, "").toLowerCase();

export const EXCLUDED_HERO_NAMES = Object.freeze([
  "겐조", "타이윈", "샘", "에드워드", "헤도", "소바쥬", "츠루", "아마키", "이예원", "길라", "랭커스터", "이홍옥", "고스트", "아말리아", "다이애나", "델흐야르", "이시타로", "케이트 커리", "바이올렛", "클로이", "지잭 부인", "록 필드", "하르트만", "벨뷰", "크루조", "팝", "코요테 탱고", "914", "프레이시스", "체르노 알파", "빌리어스", "해리스", "나디아", "베셀", "테레사", "메리다", "머큐리", "스프링필드", "메이", "프리드먼 헤르츠", "브래들리", "카츄사", "알렉스", "니미츠", "세이커", "단테", "네레이드", "몽키", "스칼렛", "스카라망가", "막시모", "셀리나", "코티야", "시푸", "로드블록", "나기사 카오루", "파하드", "벨", "아야나미 레이", "아야", "벤", "유우", "사일런스", "바비", "아카토라", "베일로스", "니모", "카타리나", "크롬웰", "게로 박사", "히카르도", "사이먼", "해머", "웨이드", "람보", "라이히슈타인", "오닐", "밥", "블랙 위도우", "반니 앤드 헤이즐", "세브란", "스타스크림", "에리니에스", "씨스프레이", "샤킬 오닐", "개그맨 3인조", "알시", "메가트론", "옵티머스 프라임", "범블비"
]);

const excluded = new Set(EXCLUDED_HERO_NAMES.map(normalizeName));
// Confirmed ID/name pairs from the existing Cross collector. Do not guess other IDs.
const knownNames = { 169: "세라", 170: "로어", 174: "엘라", 228: "듀크", 234: "심소영", 240: "시노페", 241: "마가레타", 239: "로피", 232: "릴리아", 237: "알비다", 224: "라일라", 338: "프란체스카", 334: "제트", 332: "비비안", 333: "가누스", 337: "하이드", 336: "조앤 매튜어" };

export function checkTruckHeroes(heroes) {
  const names = (heroes || []).map(hero => {
    const id = hero.id ?? hero.heroId;
    const supplied = String(hero.name ?? hero.heroName ?? "").trim();
    return supplied && !/^\d+$/.test(supplied) && !/미확인|unknown/i.test(supplied) ? supplied : knownNames[id] || null;
  });
  const blocked = names.find(name => name && excluded.has(normalizeName(name)));
  if (blocked) return { allowed: false, reason: "excluded", hero: blocked };
  if (!names.length || names.some(name => !name)) return { allowed: false, reason: "unidentified" };
  return { allowed: true };
}
