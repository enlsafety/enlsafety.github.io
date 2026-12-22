'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{fixture}=require('./final-lifecycle.cjs');
(async()=>{
 let deleted=[],created=false;
 const fetchMock=async (url,options)=>{
  const path=url.split('/storage/v1/')[1];
  if(path==='bucket/enl-alert-videos')return created?Response.json({public:false}):new Response('',{status:404});
  if(path==='bucket'){assert.equal(JSON.parse(options.body).public,false);created=true;return Response.json({})}
  if(path.startsWith('object/upload/sign/'))return Response.json({url:'/'+path+'?token=isolated'});
  if(path.startsWith('object/sign/'))return Response.json({signedURL:'/'+path+'?token=isolated'});
  if(options.method==='DELETE'){deleted.push(JSON.parse(options.body).prefixes[0]);return Response.json({})}
  throw Error('Unexpected storage request');
 };
 const f=await fixture({hubNotices:true,fetchMock});
 try{
  for(const file of ['20261104234953_integrated_home_content','20261108234822_integrated_boards','20261109010000_board_rich_content','20261109035645_board_publication_settings','20261222084000_home_alert_video'])
   await f.db.exec(fs.readFileSync('supabase/migrations/'+file+'.sql','utf8'));
  await f.db.exec('create schema if not exists storage;create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());');
  const call=(who,action,extra={})=>f.call(who,{action,...extra});
  assert.equal((await call('field','platform_alert_upload',{size:500})).status,403);
  assert.equal((await call('safety','platform_alert_upload',{size:52428801})).status,400);
  const upload=await call('safety','platform_alert_upload',{size:1000});assert.equal(upload.status,200);
  const clip=upload.body.id;
  const post={kind:'alert',title:'격리 검수',body:'영상',siteId:'qa-site',alertVideo:clip};
  assert.equal((await call('safety','platform_hub_save',post)).status,400);
  await f.db.query("insert into storage.objects(bucket_id,name,metadata) values('enl-alert-videos',$1,$2)",[clip+'.mp4',JSON.stringify({size:1000,mimetype:'video/mp4'})]);
  assert.equal((await call('safety','platform_hub_save',{...post,kind:'news'})).status,400);
  const save=await call('safety','platform_hub_save',post);
  assert.equal(save.status,200,JSON.stringify(save.body));
  const {id}=save.body.item;
  const hub=who=>call(who,'platform_hub',{homeFeed:true});
  await call('safety','platform_hub_save',{kind:'news',title:'안전뉴스',body:'내용',siteId:'qa-site'});
  await call('safety','platform_hub_save',{kind:'alert',title:'만료',body:'내용',publication:{sites:[],pinned:false,expiresAt:'2025-01-01T00:00:00Z'}});
  const feed=await hub('field');assert.equal(feed.status,200);assert.deepEqual(feed.body.feed.map(x=>x.kind),['alert','news']);
  assert.equal(feed.body.feed[0].video,true);
  assert.equal((await hub('other')).body.feed.length,0);
  assert.equal((await call('other','platform_alert_play',{id})).status,404);
  assert.match((await call('field','platform_alert_play',{id})).body.url,/object\/sign\/enl-alert-videos/);
  assert.equal((await call('safety','platform_hub_save',{...post,id,revision:3,alertVideo:null})).status,409);assert.equal(deleted.length,0);
  assert.equal((await call('safety','platform_hub_save',{...post,id,revision:1,alertVideo:null})).status,200);assert.deepEqual(deleted,[clip+'.mp4']);
  assert.equal((await call('field','platform_alert_play',{id})).status,404);
  console.log('PASS restricted uploads, signed playback, routing, expiry, site isolation, stale and replacement cleanup');
 }finally{await f.db.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
