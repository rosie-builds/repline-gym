'use strict';
const {app,BrowserWindow,ipcMain,dialog,session}=require('electron');
const {join}=require('node:path');
const {writeFile}=require('node:fs/promises');
const {readFileSync,writeFileSync,mkdirSync}=require('node:fs');
const {create}=require('./db.cjs');
const QR=require('qrcode');
let db,win;
const test=process.env.REPLINE_TEST_DIR;
if(test&&!app.isPackaged)app.setPath('userData',test);
if(!app.requestSingleInstanceLock())app.quit();else app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}});
function guard(e){if(!win||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('unauthorized')}
function bridge(name,fn){ipcMain.handle(`desk:${name}`,async(e,...args)=>{try{guard(e);return {ok:true,value:await fn(...args)}}catch(err){const code=/^[a-z][a-zA-Z]{1,35}$/.test(err.message)?err.message:'storageError';if(code==='storageError')console.error(err);return {ok:false,error:code}}})}
app.whenReady().then(()=>{
 const base=app.getPath('userData'), workspaceFile=join(base,'workspace.txt');
 mkdirSync(base,{recursive:true});let workspace='demo';try{workspace=readFileSync(workspaceFile,'utf8').trim()}catch(e){if(e.code!=='ENOENT')throw e}
 const demoFile=app.commandLine.hasSwitch('demo')||(!app.commandLine.hasSwitch('empty')&&workspace!=='empty');
 db=create(join(base,demoFile?'repline-demo.sqlite':'repline.sqlite'),{demo:demoFile});
 const prefs={contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true};
 win=new BrowserWindow({width:1440,height:960,minWidth:950,minHeight:680,backgroundColor:'#f7f7f2',title:'RepLine Gym',icon:join(__dirname,'../assets/repline.png'),autoHideMenuBar:true,webPreferences:{...prefs,preload:join(__dirname,'preload.cjs')}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
 const isDesk=wc=>wc===win?.webContents;
 session.defaultSession.setPermissionCheckHandler((wc,p,_origin,details)=>isDesk(wc)&&p==='media'&&details.mediaType==='video');
 session.defaultSession.setPermissionRequestHandler((wc,p,callback,details)=>callback(isDesk(wc)&&p==='media'&&details.mediaTypes?.length===1&&details.mediaTypes[0]==='video'));
 bridge('snapshot',()=>db.snapshot());bridge('detail',id=>db.detail(id));bridge('roster',id=>db.roster(id));bridge('visitHistory',d=>db.visitHistory(d));bridge('execute',(type,args)=>db.execute(type,args));
 bridge('qr',async id=>QR.toDataURL(db.detail(id).member.code,{width:280,margin:3,color:{dark:'#191D18',light:'#FFFFFF'}}));
 bridge('workspace',async target=>{if(!['empty','demo'].includes(target))throw Error('invalid');writeFileSync(workspaceFile,target,'utf8');const old=process.argv.slice(1).filter(a=>!['--demo','--empty'].includes(a));app.relaunch({args:old});app.exit(0)});
 bridge('exportPdf',async (id,lang)=>{if(!Number.isSafeInteger(id)||!db.snapshot().payments.some(p=>p.id===id))throw Error('notFound');const r=await dialog.showSaveDialog(win,{title:lang==='ar'?'حفظ الإيصال':'Save receipt',defaultPath:`RepLine-receipt-${id}.pdf`,filters:[{name:'PDF',extensions:['pdf']}]});if(r.canceled||!r.filePath)return false;const pdf=await win.webContents.printToPDF({printBackground:true,pageSize:'A5',preferCSSPageSize:true});await writeFile(r.filePath,pdf);return true});
 win.loadFile(join(__dirname,'index.html'));win.on('closed',()=>{win=null});
}).catch(e=>{console.error(e);dialog.showErrorBox('RepLine Gym',`Could not open the local database.\n${e.message}`);app.quit()});
app.on('window-all-closed',()=>app.quit());app.on('will-quit',()=>db?.close());
