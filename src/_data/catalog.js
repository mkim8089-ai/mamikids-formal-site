// 옷과 목록 화면(틀이 읽는 값). 셈은 src/_lib/catalog.js 에 있다. FORMAL_SAMPLE=1 이면 본보기 값으로 셈한다.
import { buildCatalog } from "../_lib/catalog.js";

export default function () {
  return buildCatalog(process.env.FORMAL_SAMPLE === "1");
}
