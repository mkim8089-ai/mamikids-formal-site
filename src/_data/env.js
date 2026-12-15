// 저장소에 적지 않는 값을 빌드할 때 환경 변수에서 읽는다.
// RESERVE_ENDPOINT: 대여 예약 신청을 받는 주소(코디업 구글 Apps Script). D4 에서 쓴다. Cloudflare 빌드 설정에 넣고 저장소에는 적지 않는다.
// ANALYTICS_TOKEN: 방문 통계(Cloudflare 웹 분석)의 사이트 토큰. 값이 있을 때만 통계 스크립트가 들어간다(정할 것 40).
// FORMAL_SAMPLE: 1 이면 검사용 본보기 값(src/_data/sample.json)을 덮어써서 _site_sample 에 만든다. 올리는 빌드에는 쓰지 않는다.
export default function () {
  return {
    reserveEndpoint: (process.env.RESERVE_ENDPOINT || "").trim(),
    analyticsToken: (process.env.ANALYTICS_TOKEN || "").trim(),
    sample: process.env.FORMAL_SAMPLE === "1",
  };
}
