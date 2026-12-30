# 고객사 대시보드 운영·연동 기록

2026-12-30 | 이앤엘 안전관리통합앱

## 현재 범위

안전관리자는 고객사 대시보드 관리에서 사업장을 검색하고 공개할 항목을 고른 뒤 저장한 화면을 미리 볼 수 있다. 공개용 방침 문구는 별도 검토한다. 원문·성명·사진·서명·결재 정보는 포함하지 않는다. 사고 발생월과 현재 조치 상태를 구분한다. 월별 교육·TBM·점검 합계는 확인된 실적만 입력한다. 월 선택과 무관하게 서류는 최신 확정 기준을 표시한다.

- 본사 사무실과 비활성 현장은 신규 조회·저장·코드 발급에서 제외한다. 종료 현장은 기존 이력만 조회할 수 있다.
- 초기값은 모든 사업장 비공개다. 과거 승인 건 중 일부만 집계되므로 발생 사고 전체를 의미하지 않는다. 과거 자료 이관 범위는 고객사 공개 전에 확인한다.
- 전용 테이블은 private.enl_client_settings, enl_client_months, enl_client_audit, enl_client_grants다. 브라우저에서 테이블을 직접 사용하지 않는다.
- 관리용 API는 기존 단말 세션과 안전관리자 증명을 함께 확인한다. 고객사 계정이나 고객사 비밀번호는 안전앱에 생성하지 않는다.
- 운영 함수명은 enl-hq-auth다. 기존 루트와 기타 경로는 410을 유지한다. 함수 배포 시 index.ts, model.mjs, report.mjs, bridge.mjs 및 저장소 루트의 incident-damage.js를 한 폴더로 묶고 report.mjs에서 해당 파일 경로만 ./incident-damage.js로 변경한다. 게이트웨이는 별도 배포한다. 관리자 인증과 서버 인증은 본문에서 검증한다.

## 코스관리 개발자와 확정할 계약

1. 운영 로그인 방식과 고객사 경영진 역할, 계정 활성 상태, 사업장 소속, 계약 종료, 로그아웃 시점을 확인한다. 운영 계정·개인정보 대신 두 곳의 가상 사업장으로 먼저 시험한다. 코드가 영숫자·밑줄·붙임표 48자 이내인지 확인하고 대문자로 통일한다.
2. 코스관리 화면의 버튼으로 고객사 전용 HTTPS 주소의 /start를 새 창으로 연다. 정확한 상대 origin과 창 참조를 확인한 뒤 enl-ready 메시지의 flow_id를 코스관리 서버로 전달한다. Apps Script 프레임의 실제 origin과 opener 유지 여부를 확인한다. 공유 호스트나 가변 origin을 포괄 허용하지 않는다. 원본 검증이 불가능하면 전용 중계 화면을 먼저 마련한다.
3. 코스관리 서버는 로그인 세션을 검증하고 소속·역할을 다시 조회한다. 연동 API는 Supabase 프로젝트의 /functions/v1/enl-hq-auth/client-dashboard 하나로 통일한다. JSON POST, 서버 전용 Bearer 인증을 사용한다. 브라우저에 서버 키를 노출하지 않는다.
4. issue 요청에는 action, user_ref, session_ref, site_code, role(client_executive), request_id, issued_at(ISO 8601), flow_id를 넣는다. 사용자와 접속 식별자는 별도의 불투명 대체값을 사용한다. 발급 요청마다 새 request_id를 쓴다. 요청 시각 허용 범위는 60초 이내다. 응답의 code를 해당 새 창에만 enl-code 메시지로 flow_id와 함께 전달한다. URL·로그·영구 저장소에 기록하지 않는다.
5. 별도 고객사 서버에서 gateway.mjs의 createGateway에 origin, course(정확한 코스관리 화면 origin), api(서버 주소), key, template(저장소 루트 client-view.html 원문), live를 전달한다. 반환된 Request 처리기를 /start, /exchange, /summary에 연결한다. 서로 다른 전용 도메인을 사용하고 요청 본문과 인증 헤더, 쿠키에 대한 로깅을 끈다. 기본은 비활성이다.
6. exchange는 대기 창의 검증값과 60초 일회용 코드를 확인하고 15분 세션을 발급한다. summary는 세션에서 사업장을 결정하고 매번 원천 계정 상태를 다시 확인한다. 열린 화면은 30초마다 재조회하고 숨겨지면 내용을 지운다. 다시 표시할 때 권한을 확인한다. 이미 인쇄된 자료는 회수할 수 없다.
7. 로그아웃 시 코스관리 서버는 원천 세션을 먼저 종료하고 action=revoke와 session_ref를 보낸다. 계정 정지·소속 변경 시에는 user_ref로 전체 세션을 회수한다. 실패 시 재시도한다. 원천 인증 확인 API는 전달받은 subject_hash와 session_hash(각 대체값의 SHA-256 소문자 hex)가 같은 유효한 로그인에 속한 경우에만 두 값과 active, role, site_code를 반환한다. 응답이 없거나 일치하지 않으면 차단한다.

## 운영 전 점검

- ENL_COURSE_KEY, ENL_DASHBOARD_GATEWAY_KEY, ENL_MEMBERSHIP_KEY는 각기 다른 충분히 긴 난수로 서버의 비밀 저장소에서 관리한다. ENL_MEMBERSHIP_URL은 인증된 소속 조회용 HTTPS POST 주소다. 운영 키를 문서나 저장소에 입력하지 않는다.
- 관리자의 공개 설정·월 실적·미리보기와 고객사 표시를 대조한다. 위험성평가 실제 완료 양식, 고객 사고 중복 여부, 방침 개정 후 이전 요약 미표시, 빈 월, 인쇄물을 확인한다.
- 시험 환경에서 코드 재사용·만료·잘못된 창·두 탭·다른 현장·권한 회수·회선 단절·비활성·사업장 종료·승인 취소를 검증한다. Safari와 설치형 앱에서 팝업과 쿠키를 확인한다. 외부로 나가는 문구를 검수하고 접근 이력 보관 기간과 삭제 절차를 합의한다.
- ENL_CLIENT_LIVE=yes와 고객사 게이트웨이 live 설정은 실제 연동 검증과 공개 승인 이후에만 적용한다. 한 곳만 허용하고 현장별로 확대한다. 중단은 해당 사업장 연동 허용 해제 후 저장하거나 전체 연동 스위치를 끈다. 재개 전 발급된 세션과 일회용 코드를 폐기한다. 원천 자료는 변경하지 않는다.
- 회귀 검사는 저장소 루트에서 node tests/client-dashboard.mjs, node tests/client-dashboard-browser.cjs 및 node scripts/release-build.cjs --check로 수행한다. 테스트 자료와 운영 이력을 혼용하지 않는다.
