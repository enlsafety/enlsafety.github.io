'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { fixture } = require('./final-lifecycle.cjs');

async function run() {
  const { previewApproval } = await import('../pilots/incident-approval/preview.mjs');
  const f = await fixture();
  try {
    for (const migration of ['20261030004902_executive_closure', '20261030025355_parallel_president_approval',
      '20261203080700_safety_recall_pending_approval', '20261203083000_recall_audit_only']) {
      await f.db.exec(fs.readFileSync('supabase/migrations/' + migration + '.sql', 'utf8'));
    }
    for (const id of ['pilot-a', 'pilot-b']) {
      await f.db.query("insert into enl_hq_users(user_id,name,role,position,active,password_hash) values($1,$2,'executive','상무',true,'qa-proof')", [id, '가상 임원 ' + id.slice(-1).toUpperCase()]);
      f.actors[id] = { id, role: 'executive' };
    }

    const example = { id: 'incident-pilot', siteId: 'qa-site', status: 'approved', category: 'property',
      summary: '장비 보관 중 카트가 보관대 모서리와 접촉함.', reportDetails: { causeAnalysisStatus: 'investigating' },
      corrective: { status: 'submitted', planDetail: '보관 위치 표시', actionDetail: '바닥 표시 및 사진 등록',
        actionDate: '2026-12-07', actionOwner: '가상 현장', afterPhotos: [{name:'qa.png'}] }, _syncVersion: 1 };
    await f.seedLegacy(example);
    let current = example;
    async function submit() {
      const item = structuredClone(current);
      item.corrective.status = 'approved';
      item._syncBaseVersion = current._syncVersion;
      item._syncMutationId = crypto.randomUUID();
      const response = await f.call('safety', { action: 'push', incidents: [item] });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      current = response.body.incidents[0];
    }
    async function events() {
      return (await f.db.query("select id,user_id from enl_push_events where incident_id=$1 and kind='executive_approval_requested' and data->>'approvalRound'=$2 order by id", [current.id, String(current.executiveApproval.round)])).rows;
    }
    async function action(actor, name, decision, status) {
      const res = await f.call(actor, { action: name, incidentId: current.id, expectedVersion: current._syncVersion,
        approvalRound: current.executiveApproval.round, decision, note: '가상 사유' });
      assert.equal(res.status, status, JSON.stringify(res.body));
      if (status === 200) current = res.body.incident;
    }
    const preview = e => previewApproval(f.db, e.id);
    await submit();
    const first = await events();
    assert.deepEqual(first.map(x => x.user_id).sort(), ['pilot-a', 'pilot-b']);
    const a = first.find(x => x.user_id === 'pilot-a'), b = first.find(x => x.user_id === 'pilot-b');
    const sample = await preview(a);
    assert.equal(sample.template, 'SOLAPI_TEMPLATE_SIGN');
    assert.deepEqual(Object.keys(sample.variables).sort(), ['#{성명}', '#{사업장명}', '#{서명대상}', '#{실시일}', '#{요청자}'].sort());
    assert.equal(sample.variables['#{성명}'], '가상 임원 A');
    assert.equal(sample.variables['#{요청자}'], 'QA 안전');
    assert.ok(!JSON.stringify(sample).includes(example.summary));
    assert.deepEqual(await preview(a), sample, 'repeat preview is read-only');
    await f.db.query("update enl_hq_users set active=false where user_id='pilot-a'");
    assert.equal(await preview(a), null);
    await f.db.query("update enl_hq_users set active=true where user_id='pilot-a'");
    await action('executive', 'executive_decide', 'approve', 409);
    await action('manager', 'executive_decide', 'approve', 403);
    await action('pilot-a', 'executive_decide', 'approve', 200);
    assert.equal(await preview(a), null);
    assert.ok(await preview(b));
    await action('safety', 'approval_recall', undefined, 200);
    assert.equal(await preview(b), null);
    await submit();
    assert.equal(await preview(b), null, 'old request stays invalid after resubmission');
    const second = await events();
    await action('pilot-a', 'executive_decide', 'reject', 200);
    for (const event of second) assert.equal(await preview(event), null);
    // A new submission starts from the safety manager's own authorized view.
    current = (await f.call('safety', {action: 'pull'})).body.incidents.find(i => i.id === example.id);
    await submit();
    await action('pilot-a', 'executive_decide', 'approve', 200);
    await action('pilot-b', 'executive_decide', 'approve', 200);
    const president = (await events()).find(x => x.user_id === 'qa-executive');
    const finalPreview = await preview(president);
    assert.equal(finalPreview.variables['#{서명대상}'], '사고보고서 최종결재');
    await action('executive', 'executive_decide', 'approve', 200);
    assert.equal(current.status, 'closed');
    assert.equal(await preview(president), null);
    assert.equal(await previewApproval(f.db, -1), null);
    if (process.argv[2]) {
      const renderPage = require('../pilots/incident-approval/preview-page.cjs');
      fs.writeFileSync(process.argv[2], renderPage(sample, finalPreview, example), { flag: 'wx' });
    }
    console.log('PASS incident approval Alimtalk dry run: DB-generated events, parallel and final turns, privacy, inactive account, recall, rejection, stale round, closure.');
  } finally {
    await f.db.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
