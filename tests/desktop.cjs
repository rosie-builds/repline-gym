'use strict';
const { _electron: electron } = require('playwright-core');
const { mkdtempSync, rmSync, mkdirSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join,resolve } = require('node:path');
const assert=require('node:assert/strict');
const root=resolve(__dirname,'..');const out=join(root,'docs','screenshots');mkdirSync(out,{recursive:true});
const tmp=mkdtempSync(join(tmpdir(),'repLineDesktop-'));
const options={args:['.',...(process.platform==='linux'?['--no-sandbox','--disable-dev-shm-usage']:[])],cwd:root,env:{...process.env,REPLINE_TEST_DIR:tmp}};
const saveProfile='Zoe Rhodes QA',seededQr='Karim Hassan';
(async()=>{
 let app;const glitches=[];
 try{
 app=await electron.launch(options);let p=await app.firstWindow();p.on('pageerror',e=>glitches.push(String(e)));p.on('console',e=>{if(e.type()==='error')glitches.push(e.text())});p.setDefaultTimeout(6500);
 const count=async k=>Number((await p.locator(`[data-stat="${k}"]`).innerText()).replace(/[^0-9.]/g,''));
 const shot=async name=>{await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,name+'.png'),animations:'disabled'})};
 const nav=k=>p.locator(`nav [data-id="${k}"]`).click();
 const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
 const d=()=>p.locator('dialog[open]');
 const fill=(id,value)=>d().locator(`[name=${id}]`).fill(value);
 const choose=(id,value)=>d().locator(`[name=${id}]`).selectOption(String(value));
 const submit=()=>d().locator('button[type=submit]').click();
 const close=()=>d().locator('header button').click();
 const modalTitle=s=>d().getByRole('heading',{name:s,exact:true}).waitFor();
 async function locate(name){await p.locator('#member-search').fill(name);return p.locator('tbody tr').filter({hasText:name});}
 async function detail(name){const r=await locate(name);await button('Open',r).click();await modalTitle('Member');}
 async function find(name){await d().locator('#pick-search').fill(name);await d().locator('[name=memberId] option:checked').waitFor({state:'attached'});assert.match(await d().locator('[name=memberId] option:checked').innerText(),new RegExp(name));}
 await p.getByRole('heading',{name:'Gym overview',exact:true}).waitFor();
 const baseline={active:await count('activeCount'),expiry:await count('expiryCount'),revenue:await count('revenue'),checked:await count('todayCount')};
 assert.equal(baseline.active,24);assert.ok(baseline.expiry>=4);await p.getByRole('button',{name:/Mariam Nasser.*days left/}).waitFor();await shot('01-overview-en');
 const photo=join(root,'tests','fixtures','profile.png');
 await button('Add member').click();await fill('name',saveProfile);await fill('nameAr','زوي رودس');await fill('phone','+201000000017');await choose('trainerId',1);await d().locator('[name=photo]').setInputFiles(photo);await submit();
 await p.locator('#toast').getByText('Saved',{exact:true}).waitFor();await nav('members');await detail(saveProfile);await d().locator('.detail-profile img').waitFor();assert.equal(await d().locator('.detail-profile img').evaluate(x=>x.complete&&x.naturalWidth>0),true);assert.match(await d().innerText(),/Omar Fahmy/);
 await button('Sell subscription',d()).click();await choose('planId',2);await submit();await modalTitle('Receipt');assert.match(await d().innerText(),/650\.00/);await close();await nav('overview');assert.equal(await count('activeCount'),baseline.active+1);assert.equal(await count('revenue'),baseline.revenue+650);
 await nav('members');await detail(saveProfile);await button('Renew subscription',d()).click();await choose('planId',2);await choose('method','card');await submit();await modalTitle('Receipt');assert.match(await d().innerText(),/Card/);await close();await detail(saveProfile);
 assert.equal(await d().locator('.term-list').first().locator('.term-row').count(),2);await button('Freeze subscription',d()).click();await submit();await modalTitle('Member');await d().getByText('Frozen',{exact:true}).waitFor();await shot('03-membership-freeze');await close();await nav('overview');assert.equal(await count('activeCount'),baseline.active);assert.equal(await count('revenue'),baseline.revenue+1300);
 await nav('attendance');await button('Check member in').click();await find(saveProfile);await submit();await d().getByRole('alert').getByText('An active subscription is required.').waitFor();await close();
 await nav('members');await detail(saveProfile);await button('Resume now',d()).click();await submit();await modalTitle('Member');await d().getByText('Active',{exact:true}).waitFor();await close();
 await nav('attendance');await button('Check member in').click();await find(saveProfile);await submit();await p.locator('tbody').getByText(saveProfile,{exact:true}).waitFor();
 await button('Check member in').click();await find(saveProfile);await submit();await d().getByRole('alert').getByText('This member already checked in today.').waitFor();await close();
 assert.equal(await p.locator('tbody').getByText(seededQr,{exact:true}).count(),0);await nav('members');await detail(seededQr);await button('Member QR',d()).click();await modalTitle('Member QR');const qrSrc=await d().locator('.qr-card img').getAttribute('src');const qrPath=join(tmp,'generated-member-qr.png');writeFileSync(qrPath,Buffer.from(qrSrc.split(',')[1],'base64'));await close();await nav('attendance');await button('QR check-in').click();await d().locator('#scan-file').setInputFiles(qrPath);await p.locator('tbody tr').filter({hasText:seededQr}).getByText('QR code',{exact:true}).waitFor();await shot('04-check-in');const prev=new Date(Date.now()-86400000);const prevDay=prev.getFullYear()+'-'+String(prev.getMonth()+1).padStart(2,'0')+'-'+String(prev.getDate()).padStart(2,'0');await p.locator('#visit-date').fill(prevDay);await p.locator('tbody tr').first().waitFor();assert.equal(await p.locator('#visit-history').getByText(saveProfile,{exact:true}).count(),0);
 await nav('payments');await button('Record payment').click();await find(saveProfile);await fill('amount','123.47');await choose('method','transfer');await fill('note','Locker rental');await submit();await modalTitle('Receipt');assert.match(await d().innerText(),/123\.47/);assert.match(await d().innerText(),/Locker rental/);
 const saveTo=join(tmp,'receipt.pdf');await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file})},saveTo);await button('Save as PDF',d()).click();await p.locator('#toast').getByText('PDF saved',{exact:true}).waitFor();const {execFileSync}=require('node:child_process');if(process.platform==='linux'){const pdf=execFileSync('pdftotext',[saveTo,'-'],{encoding:'utf8'});assert.match(pdf,/Locker rental/);assert.match(pdf,/123\.47/);if(process.env.REPLINE_RECEIPT_TEST_PDF)require('node:fs').copyFileSync(saveTo,process.env.REPLINE_RECEIPT_TEST_PDF)}await shot('05-payment-receipt');await close();
 await nav('overview');assert.equal(await count('todayCount'),baseline.checked+2);assert.equal(await count('activeCount'),baseline.active+1);assert.equal(await count('revenue'),Number((baseline.revenue+1423.47).toFixed(2)));
 await p.getByRole('button',{name:/Mariam Nasser.*days left/}).click();await button('Renew subscription',d()).click();await choose('planId',2);await submit();await modalTitle('Receipt');await close();assert.equal(await count('expiryCount'),baseline.expiry-1);assert.equal(await p.getByRole('button',{name:/Mariam Nasser.*days left/}).count(),0);
 await nav('trainers');await p.getByText('Strength & conditioning',{exact:true}).waitFor();await p.getByRole('button',{name:'Edit trainer',exact:true}).first().click();await fill('schedule','Sun / Tue / Thu  16:00 to 21:00');await submit();await p.getByText('Sun / Tue / Thu  16:00 to 21:00',{exact:true}).waitFor();await p.getByRole('button',{name:'View members',exact:true}).first().click();await p.locator('tbody').getByText(saveProfile,{exact:true}).waitFor();
 await nav('classes');await button('New class').click();await fill('title','Test Circuit');await choose('trainerId',1);await fill('capacity','1');await submit();const card=p.locator('article').filter({has:p.getByRole('heading',{name:'Test Circuit',exact:true})});await card.waitFor();await button('Book a place',card).click();await find(saveProfile);await submit();await modalTitle('Class roster');await d().getByText(saveProfile,{exact:true}).waitFor();await close();await card.getByText('Full',{exact:true}).waitFor();await button('Class roster',card).click();await button('Cancel booking',d()).click();await d().getByText('Nothing recorded yet.',{exact:true}).waitFor();await close();await card.getByText('Open',{exact:true}).waitFor();await shot('06-classes');
 await nav('overview');await button('العربية').click();await p.getByRole('heading',{name:'نظرة على الجيم',exact:true}).waitFor();assert.equal(await p.locator('html').getAttribute('dir'),'rtl');assert.equal(await count('revenue'),Number((baseline.revenue+2073.47).toFixed(2)));await shot('02-overview-ar');
 await app.close();app=await electron.launch(options);p=await app.firstWindow();await p.getByRole('heading',{name:'نظرة على الجيم',exact:true}).waitFor();assert.equal(await count('todayCount'),baseline.checked+2);assert.equal(await count('revenue'),Number((baseline.revenue+2073.47).toFixed(2)));
 const after={active:await count('activeCount'),expiry:await count('expiryCount'),revenue:await count('revenue'),checked:await count('todayCount')};
 await app.close();app=await electron.launch({...options,args:[...options.args,'--empty']});p=await app.firstWindow();await p.getByRole('heading',{name:'نظرة على الجيم',exact:true}).waitFor();assert.equal(await count('activeCount'),0);assert.equal(await count('revenue'),0);assert.equal(await count('todayCount'),0);
 assert.deepEqual(glitches,[]);console.log(JSON.stringify({baseline,after,screenshots:out},null,2));
 }finally{if(app)await app.close();rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
