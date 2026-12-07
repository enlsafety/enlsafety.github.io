'use strict';

// A self-contained offline preview built from the isolated test fixture.
const escape = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);

function card(preview, example, title) {
  const values = preview.variables;
  const field = key => escape(values['#{' + key + '}']);
  const rows = [['사업장', '사업장명'], ['서명 대상', '서명대상'], ['실시일', '실시일'], ['요청자', '요청자']];
  return `<article><h2>${title}</h2><section class="bubble"><header>이앤엘 안전보건관리</header>
    <h3>전자서명 요청</h3><p>안녕하세요. 이앤엘 안전보건관리입니다.</p>
    <p>${field('성명')}님의 안전보건 업무 관련 전자서명 요청이 등록되었습니다.</p>
    <dl>${rows.map(([label, key]) => '<dt>' + label + '</dt><dd>' + field(key) + '</dd>').join('')}</dl>
    <p>아래 버튼을 눌러 내용을 확인하신 후 전자서명을 진행해 주시기 바랍니다.</p>
    <details><summary>전자서명 하기</summary><div class="report"><b>결재 문서 미리보기</b>
      <dl><dt>사고경위</dt><dd>${escape(example.summary)}</dd>
      <dt>재발방지계획</dt><dd>${escape(example.corrective.planDetail)}</dd>
      <dt>현장조치 결과</dt><dd>${escape(example.corrective.actionDetail)}</dd></dl>
      <p>실제 결재는 본인 계정으로 로그인한 뒤 승인하거나 사유를 작성해 반려하는 절차입니다.</p></div></details>
    </section></article>`;
}

module.exports = function renderPage(parallel, president, incident) {
  return `<!doctype html><html lang="ko"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>사고보고 결재 알림톡 시범</title>
  <style>*{box-sizing:border-box}body{margin:0;background:#f1f5f8;color:#17364d;font:16px/1.65 system-ui,sans-serif;word-break:keep-all}
  main{max-width:900px;margin:40px auto;padding:0 20px}h1{font-size:clamp(25px,4vw,34px);line-height:1.3;margin:0}
  h2{font-size:18px;margin:0 0 12px}h3{font-size:24px;margin:16px 0 8px}header{color:#266083;font-weight:700}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(290px,100%),1fr));gap:24px;margin-top:30px}
  .bubble{padding:22px;border:1px solid #c9d9e4;border-radius:14px;background:white}dl{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:15px}
  dt{color:#536c7e}dd{margin:0;font-weight:600}summary{cursor:pointer;list-style:none;text-align:center;background:#124e76;color:white;font-weight:700;padding:11px;border-radius:8px}
  summary::-webkit-details-marker{display:none}summary:focus-visible{outline:3px solid #008abb;outline-offset:3px}
  .report{background:#edf5fa;border-radius:8px;padding:14px;margin-top:12px}.report p{font-size:14px;margin-bottom:0}
  @media(max-width:550px){main{margin:24px auto}.cards{gap:18px}}</style>
  <main><h1>사고보고 결재 알림톡 시범</h1>
  <p>가상 사업장 사례입니다. 버튼을 누르면 결재자가 확인할 문서 예시가 열립니다. 발송과 결재는 실행되지 않습니다.</p>
  <div class="cards">${card(parallel, incident, '경영진 결재 요청')}${card(president, incident, '사장 최종결재 요청')}</div></main></html>`;
};
