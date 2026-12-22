const fs=require('node:fs'),{orgFixture}=require('./organization.cjs');
module.exports=async(options)=>{
 const f=await orgFixture(options);
 for(const name of ['20261117000000_risk_assessment_folders','20261117000100_open_risk_assessment_module','20261117042933_risk_assessment_records','20261126000002_risk_safety_review','20261221003907_risk_workflow'])await f.db.exec(fs.readFileSync('supabase/migrations/'+name+'.sql','utf8'));
 await f.db.exec(fs.readFileSync('supabase/migrations/20261217050403_worker_signature_access.sql','utf8').split('create function')[0]);
 await f.db.exec("alter table enl_site_personnel add column phone text;create table private.enl_talk_wake_keys(digest bytea);create schema net;create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns int language sql as 'select 1';");
 await f.db.exec(fs.readFileSync('supabase/migrations/20261221022000_risk_rule_signatures.sql','utf8'));
 await f.db.exec(fs.readFileSync('supabase/migrations/20261221025000_risk_rule_author_proof.sql','utf8'));
 await f.db.exec(fs.readFileSync('supabase/migrations/20261222053002_rule_drafts_and_release.sql','utf8').split('-- Lock the roster')[0]);
 return f;
};
module.exports.fill=c=>{
 c.target='검수';c.evaluator='관리자';c.assessmentDate='2026-11-17';c.openingDate='2026-11-18';c.rows.forEach(r=>r.level='하');
 c.flow={lead:'검수',supervisor:'관리',training:'교육 검수',expert:'정비',rule:'규정',criteria:'하',notice:'2026-11-16T12:00',start:'2026-11-17T09:00',channel:'게시',rep:'요구 없음',workers:'QA',walk:'현장 순회점검',findings:'검수',judgment:'의견',plan:'2026-11-17',share:'2026-11-17T15:00',audience:'전체',proof:'기록',reason:'신규 장비',trigger:'교체',restart:'2026-11-18T14:00',annual:'검토'};return c;
};
