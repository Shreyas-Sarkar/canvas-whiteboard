import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir,userInfo} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {execFileSync,spawn} from 'node:child_process';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {once} from 'node:events';
import pg from 'pg';
import { fromNotes } from '../../packages/board-elements/legacy.js';

test('private boards persist, isolate owners, and reject stale writes',async(t)=>{
 const dir=await mkdtemp(join(tmpdir(),'canvas-pg-'));
 execFileSync('initdb',['-D',dir,'-A','trust','--no-locale']);
 execFileSync('pg_ctl',['-D',dir,'-l',join(dir,'server.log'),'-o',"-p 55483 -k "+dir+" -c listen_addresses=''","-w","start"]);
 t.after(async()=>{execFileSync('pg_ctl',['-D',dir,'-m','fast','stop']);await rm(dir,{recursive:true,force:true})});
 const {publicKey,privateKey}=await generateKeyPair('EdDSA');
 const jwk={...await exportJWK(publicKey),kid:'test',alg:'EdDSA'};
 const issuer=createServer((req,res)=>res.end(JSON.stringify({keys:[jwk]})));
 issuer.listen(0,'127.0.0.1');await once(issuer,'listening');t.after(()=>issuer.close());
 const origin='http://127.0.0.1:'+issuer.address().port;
 const database = new URL('postgresql:///postgres');
 database.search = new URLSearchParams({ host: dir, port: '55483', user: userInfo().username });
 const app=spawn(process.execPath,['apps/api/src/server.js'],{env:{
  PORT:'4189',DATABASE_URL:database.href,NEON_AUTH_URL:origin+'/auth',
  MAX_BOARDS_PER_USER:'2',MAX_BOARDS_PER_PROJECT:'3',
 }});
 t.after(()=>app.kill());
 let startupErrors = '';
 app.stderr.setEncoding('utf8').on('data', output => { startupErrors += output; });
 await Promise.race([once(app.stdout,'data'),once(app,'close').then(()=>{throw Error(`Server failed to start: ${startupErrors}`)})]);
 const token=subject=>new SignJWT({}).setProtectedHeader({alg:'EdDSA',kid:'test'}).setIssuer(origin).setAudience(origin).setExpirationTime('5m').setSubject(subject).sign(privateKey);
 const a=await token('alice'),b=await token('bob'),id=crypto.randomUUID();
 const req=(method,path,token,body)=>fetch('http://127.0.0.1:4189/api/boards'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await req('GET','','invalid')).status,401);
 assert.equal((await req('POST','',a,{id})).status,201);
 assert.equal((await req('POST','',a,{id})).status,201);
 const note={id:crypto.randomUUID(),x:13,y:42,text:'First idea'};
 const change={title:'First-run onboarding',revision:0,notes:[note]};
 assert.equal((await req('PUT','/'+id,a,change)).status,200);
 assert.equal((await req('PUT','/'+id,a,change)).status,409);
 assert.equal((await req('GET','/'+id,b)).status,404);
 assert.equal((await req('GET','/'+id+'/image',b)).status,404);
 assert.equal((await req('POST','/'+id+'/image',b,{size:100})).status,404);
 assert.equal((await req('PUT','/'+id,b,{...change,revision:1})).status,409);
 assert.deepEqual((await (await req('GET','',b)).json()).boards,[]);
 assert.deepEqual((await (await req('GET','',a)).json()).boards[0].notes,[note]);

 await t.test('reopens the database after an idle connection terminates', async () => {
  const admin = new pg.Client({ connectionString: database.href });
  await admin.connect();
  try {
   const { rows } = await admin.query(`SELECT pg_terminate_backend(pid) AS terminated FROM pg_stat_activity
     WHERE pid <> pg_backend_pid() AND datname=current_database() AND state='idle' AND backend_type='client backend'`);
   assert.ok(rows.some(row => row.terminated));
   await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Idle pool disconnect was not reported')), 5000);
    const check = () => {
     if (!startupErrors.includes('Idle database connection dropped')) return;
     clearTimeout(timeout);
     app.stderr.off('data', check);
     resolve();
    };
    app.stderr.on('data', check);
    check();
   });
   assert.equal((await req('GET', '/' + id, a)).status, 200);
  } finally { await admin.end(); }
 });

 await t.test('saves and reloads canvas elements and background',async()=>{
  const legacy = await (await req('GET', '/' + id, a)).json();
  assert.equal(legacy.elements, null);
  assert.equal(legacy.background, 'dots');
  const elements = [
   { ...note, type: 'sticky', w: 164, h: 112, rotation: 0, stroke: '#253724', fill: '#fff0b8', strokeWidth: 1, sketch: false, font: 'hand', fontSize: 20 },
   { id: crypto.randomUUID(), type: 'pen', x: -120, y: 21, w: 14, h: 32, rotation: 5, stroke: '#123456', fill: 'none', strokeWidth: 2, sketch: true, points: [{ x: 0, y: 1 }, { x: 1, y: 0 }] },
  ];
  const update = { title: 'Canvas tools', revision: 1, elements, background: 'grid' };
  const saved = await req('PUT', '/' + id, a, update);
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { revision: 2 });
  const reloaded = await (await req('GET', '/' + id, a)).json();
  assert.deepEqual(reloaded.elements, elements);
  assert.deepEqual(reloaded.notes, [note]);
  assert.equal(reloaded.background, 'grid');
  assert.equal(reloaded.title, 'Canvas tools');
 });

 await t.test('applies legacy note edits without discarding upgraded canvas work',async()=>{
  const before = await (await req('GET', '/' + id, a)).json();
  const [sticky, pen] = before.elements;
  const edited = { ...note, x: 90, text: 'Edited by the older client' };
  const added = { id: crypto.randomUUID(), x: 0, y: -20, text: 'New note' };
  const update = { title: before.title, revision: before.revision, notes: [edited, added] };
  assert.equal((await req('PUT', '/' + id, a, update)).status, 200);
  const after = await (await req('GET', '/' + id, a)).json();
  assert.deepEqual(after.notes, [edited, added]);
  assert.equal(after.background, 'grid');
  assert.deepEqual(after.elements.slice(0, 2), [{ ...sticky, ...edited }, pen]);
  assert.deepEqual(after.elements[2], {
   ...added, type: 'sticky', w: 164, h: 112, rotation: 0, stroke: '#303c36', fill: '#fff0b8', strokeWidth: 2, sketch: false, font: 'hand', fontSize: 22,
  });
  assert.equal((await req('PUT', '/' + id, a, { ...update, revision: after.revision, notes: [] })).status, 200);
  const withoutNotes = await (await req('GET', '/' + id, a)).json();
  assert.deepEqual(withoutNotes.notes, []);
  assert.deepEqual(withoutNotes.elements, [pen]);
 });

 await t.test('rejects invalid and stale canvas saves without changing the stored board',async()=>{
  const before = await (await req('GET', '/' + id, a)).json();
  const update = { title: 'Rejected title', revision: before.revision, elements: before.elements, background: 'plain' };
  const [pen] = before.elements;
  const invalidChanges = [
   { background: 'lined' },
   { elements: [pen, { ...pen, id: pen.id.toUpperCase() }] },
   { elements: [{ ...pen, points: [{ x: 0, y: 1 }, { x: 2, y: 0 }] }] },
   { elements: [{ ...pen, w: 0 }] },
   { elements: [{ ...pen, stroke: 'url(#color)' }] },
   { title: 'Invalid\u0000title' },
  ];
  for (const changes of invalidChanges) {
   assert.equal((await req('PUT', '/' + id, a, { ...update, ...changes })).status, 400, JSON.stringify(changes));
  }
  assert.equal((await req('PUT', '/' + id, a, { ...update, revision: before.revision - 1 })).status, 409);
  assert.equal((await req('PUT', '/' + id, b, update)).status, 409);
  assert.deepEqual(await (await req('GET', '/' + id, a)).json(), before);
 });

 await t.test('saves a detailed freehand board and reports the bounded request limit', async () => {
  const prior = await (await req('GET', '/' + id, a)).json();
  const points = Array.from({ length: 2048 }, (_, index) => ({
   x: (index * 0.17320508075688773) % 1,
   y: (index * 0.1414213562373095) % 1,
  }));
  const strokes = count => Array.from({ length: count }, (_, index) => ({
   id: crypto.randomUUID(), type: 'pen', x: index * 3, y: 0, w: 101, h: 89, rotation: 0,
   stroke: '#303c36', fill: 'none', strokeWidth: 2, sketch: false, points,
  }));
  const body = { ...prior, elements: strokes(12) };
  assert.ok(Buffer.byteLength(JSON.stringify(body)) > 1024 * 1024);
  assert.equal((await req('PUT', '/' + id, a, body)).status, 200);
  const saved = await (await req('GET', '/' + id, a)).json();
  const preview = (await (await req('GET', '', a)).json()).boards.find(board => board.id === id);
  assert.equal(preview.item_count, 12);
  assert.ok(preview.elements.every(element => element.points.length <= 32));
  assert.equal(saved.elements[0].points.length, 2048);
  assert.deepEqual(saved.elements, body.elements);
  const oversized = await req('PUT', '/' + id, a, { ...saved, elements: strokes(60) });
  assert.equal(oversized.status, 413);
  assert.match((await oversized.json()).error, /Board size limit/);
  assert.equal((await (await req('GET', '/' + id, a)).json()).revision, saved.revision);
 });

 await t.test('enforces account and project creation limits across concurrent requests', async () => {
  const create = (account, boardId = crypto.randomUUID()) => req('POST', '', account, { id: boardId });
  const accountAttempts = await Promise.all([create(a), create(a)]);
  assert.deepEqual(accountAttempts.map(response => response.status).sort(), [201, 429]);
  assert.match((await accountAttempts.find(response => response.status === 429).json()).error, /account can own up to 2 boards/);
  assert.equal((await create(a, id)).status, 201);

  const c = await token('charlie');
  const alternatives = [[b, crypto.randomUUID()], [c, crypto.randomUUID()]];
  const projectAttempts = await Promise.all(alternatives.map(([account, boardId]) => create(account, boardId)));
  assert.deepEqual(projectAttempts.map(response => response.status).sort(), [201, 429]);
  assert.match((await projectAttempts.find(response => response.status === 429).json()).error, /limit of 3 boards/);
  const [winner, winningId] = alternatives[projectAttempts.findIndex(response => response.status === 201)];
  assert.equal((await create(winner, winningId)).status, 201);
  assert.equal((await create(winner, id)).status, 409);
  assert.equal((await create(a, id)).status, 201);
  assert.equal((await (await req('GET', '', a)).json()).total, 2);
  assert.equal((await req('GET', '/' + winningId, winner)).status, 200);
 });

 await t.test('normalizes stored legacy notes and pages bounded dashboard previews', async () => {
  const admin = new pg.Client({ connectionString: database.href });
  await admin.connect();
  try {
   const legacyId = crypto.randomUUID();
   const id = 'aaaaaaaa-0000-4000-8000-000000000000';
   const old = [{ id, x: 1e7 + 1, y: 0, text: 'Outlying note' }, { id: id.toUpperCase(), x: 0, y: 0, text: 'Second note' }];
   await admin.query('INSERT INTO boards (id, owner_id, title, notes) VALUES ($1,$2,$3,$4)', [legacyId, 'alice', 'Legacy board', JSON.stringify(old)]);
   assert.equal((await req('PUT', '/' + legacyId, a, { title: 'Invalid legacy update', revision: 0, notes: old })).status, 400);
   const before = await (await req('GET', '/' + legacyId, a)).json();
   const normalized = fromNotes(before.notes);
   assert.equal(normalized[0].x, 1e7);
   assert.notEqual(normalized[0].id.toLowerCase(), normalized[1].id.toLowerCase());
   assert.equal((await req('PUT', '/' + legacyId, a, { title: 'Recovered', revision: 0, elements: normalized, background: 'dots' })).status, 200);

   const extras = Array.from({ length: 13 }, () => crypto.randomUUID());
   await admin.query("INSERT INTO boards (id, owner_id, title) SELECT unnest($1::uuid[]), 'alice', 'Preview fixture'", [extras]);
   const first = await (await req('GET', '?offset=0', a)).json();
   const second = await (await req('GET', '?offset=' + first.nextOffset, a)).json();
   assert.equal(first.boards.length, 12);
   assert.equal(first.total, 16);
   assert.equal(second.boards.length, 4);
   assert.equal(second.previousOffset, 0);
   assert.equal(second.nextOffset, null);
   assert.equal(new Set([...first.boards, ...second.boards].map(board => board.id)).size, 16);
  } finally { await admin.end(); }
 });
});
