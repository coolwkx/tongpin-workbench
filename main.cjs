'use strict';
const {app,BrowserWindow,ipcMain,dialog,Menu,Tray,nativeImage,safeStorage,shell,session} = require('electron');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {Store,Vault}=require('./storage.cjs');
const {ProjectTools}=require('./tools.cjs');
const {AgentEngine}=require('./agent-engine.cjs');
const {UsageLedger}=require('./usage-ledger.cjs');
const {PROVIDERS}=require('./providers.cjs');
const {ModelCatalog}=require('./model-catalog.cjs');
const {CodexBridge}=require('./codex-bridge.cjs');
const {ClaudeBridge}=require('./claude-bridge.cjs');
const approvalPolicy=require('./approval-policy.cjs');
let claudeCode=null;
let codex=null;

const smoke=process.argv.includes('--smoke-test');
const dataDir=smoke&&process.env.TONGPIN_TEST_DATA?path.resolve(process.env.TONGPIN_TEST_DATA):'D:\\Codex\\data\\tongpin-workbench';
fs.mkdirSync(dataDir,{recursive:true});
app.setPath('userData',path.join(dataDir,'browser'));
app.setPath('sessionData',path.join(dataDir,'session'));
app.setPath('crashDumps',path.join(dataDir,'crash-dumps'));
app.setAppUserModelId('Tongpin.Workbench.Desktop');
app.commandLine.appendSwitch('disk-cache-dir',path.join(dataDir,'cache'));
const store=new Store(dataDir);
const usage=new UsageLedger(store);
let prefs=store.read('desktop.json',{closeBehavior:'tray',workspaceRoot:'',bounds:null});
const testRoot=process.argv.find(x=>x.startsWith('--test-workspace='));
if(smoke&&testRoot)prefs.workspaceRoot=testRoot.slice('--test-workspace='.length);
let win=null,tray=null,quitting=false,vault=null,engine=null,tools=null,bootWarning='',catalog=null;
const active=new Map(),approvals=new Map();
const iconFile=path.join(__dirname,'assets','app.png');
function send(channel,value){if(win&&!win.isDestroyed())win.webContents.send(channel,value);}
function log(event,detail){
  try{fs.appendFileSync(path.join(dataDir,'events.log'),JSON.stringify({time:new Date().toISOString(),event,detail})+'\n');}catch{}
}
function checkSender(e){if(!win||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('无权访问此桌面接口');}
function info(){return {version:app.getVersion(),packaged:app.isPackaged,dataDir,workspaceRoot:prefs.workspaceRoot||'',closeBehavior:prefs.closeBehavior,approvalMode:approvalPolicy.getPolicy(prefs,prefs.workspaceRoot).mode,secrets:vault?.status()||{},providers:PROVIDERS,warning:bootWarning};}
function persistPrefs(){store.write('desktop.json',prefs);}
function show(){if(win){if(win.isMinimized())win.restore();win.show();win.focus();}}

// 审批通过独立 IPC token 对应当前操作；取消协作或关闭应用时立即撤销等待。
function approve(details,signal){
  if(signal?.aborted)return Promise.reject(Object.assign(Error('已停止'),{name:'AbortError'}));
  const policyRoot=prefs.workspaceRoot,decision=approvalPolicy.decide(prefs,policyRoot,details);
  if(decision.auto){approvalPolicy.audit(prefs,policyRoot,details,true,true);persistPrefs();send('approval-auto',{kind:details.kind,path:details.path,reason:decision.reason,time:Date.now()});return Promise.resolve(true);}
  return new Promise((resolve,reject)=>{
    const id=randomUUID();
    const finish=value=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);approvals.delete(id);try{approvalPolicy.audit(prefs,policyRoot,details,value,false);persistPrefs();}catch{send('approval-dismiss',{id});reject(Error('审批记录保存失败，操作未获批准'));return;}send('approval-dismiss',{id});resolve(value);};
    const abort=()=>{clearTimeout(timer);approvals.delete(id);send('approval-dismiss',{id});reject(Object.assign(Error('已停止'),{name:'AbortError'}));};
    const timer=setTimeout(()=>finish(false),10*60*1000);
    approvals.set(id,{finish,details,root:policyRoot,rememberable:decision.rememberable});
    signal?.addEventListener('abort',abort,{once:true});
    send('approval-request',{id,...details,rememberable:decision.rememberable!==false,policyReason:decision.reason});
    if(!smoke)show();
  });
}

function installIPC(){
  const handle=(name,fn)=>ipcMain.handle(name,async(e,...args)=>{checkSender(e);return fn(...args);});
  ipcMain.on('bootstrap',e=>{
    try{checkSender(e);e.returnValue={state:store.read('workspace.json',null),info:info()};}
    catch(err){bootWarning=err.message;e.returnValue={state:null,info:info(),error:err.message};}
  });
  ipcMain.on('state-save',(e,state)=>{try{checkSender(e);store.schedule(state);}catch(err){send('desktop-error',err.message);}});
  ipcMain.on('state-flush',(e,state)=>{try{checkSender(e);store.flush(state);e.returnValue={ok:true};}catch(err){e.returnValue={ok:false,error:err.message};}});
  handle('get-info',info);
  handle('approval-policy-get',()=>({projectRoot:prefs.workspaceRoot||'',...approvalPolicy.getPolicy(prefs,prefs.workspaceRoot),recent:(prefs.approvalAudit||[]).filter(x=>x.project===approvalPolicy.projectKey(prefs.workspaceRoot)).slice(-20).reverse()}));
  handle('approval-policy-set',value=>{const result=approvalPolicy.setPolicy(prefs,prefs.workspaceRoot,value);persistPrefs();send('desktop-info',info());return {projectRoot:prefs.workspaceRoot,...result};});
  handle('list-provider-models',args=>catalog.get(args));
  handle('codex-status',()=>codex.status());
  handle('claude-code-status',()=>claudeCode.status());
  handle('codex-models',args=>codex.listModels(!!args?.force));
  handle('codex-login',async()=>{
    const result=await codex.login();
    if(result.authUrl){const url=new URL(result.authUrl);if(url.protocol!=='https:'||!['auth.openai.com','chatgpt.com','auth0.openai.com'].includes(url.hostname))throw Error('Codex 返回了未知登录地址');await shell.openExternal(url.toString());}
    return {alreadyLoggedIn:!!result.alreadyLoggedIn};
  });
  handle('usage-summary',()=>usage.summary());
  handle('usage-records',agentId=>usage.records(agentId));
  handle('usage-manual-account',(id,value)=>{const result=usage.setAccount(id,value);send('usage-updated',result);return result;});
  handle('usage-demo',data=>{usage.recordDemo(data);send('usage-updated',usage.summary());return true;});
  handle('usage-export',async()=>{
    const result=await dialog.showSaveDialog(win,{title:'导出用量记录',defaultPath:path.join('D:\\Codex\\outputs\\tongpin-workbench','用量记录.json'),filters:[{name:'JSON',extensions:['json']}]});
    if(result.canceled)return false;fs.writeFileSync(result.filePath,JSON.stringify(usage.data,null,2),'utf8');return true;
  });
  handle('provider-page',(provider,kind)=>{
    const p=PROVIDERS[provider];if(!p)throw Error('未知平台');return shell.openExternal(kind==='docs'?p.docs:p.console);
  });
  handle('refresh-balance',async provider=>{
    if(provider!=='deepseek')throw Error('此平台尚未接入余额接口，可查看官方控制台或手动登记；不会按 Token 伪算真实余额');
    const key=vault.keys.deepseek;if(!key)throw Error('请先保存 DeepSeek API Key');
    const state=store.read('workspace.json',null);
    let base=state?.settings?.deepseekBase||PROVIDERS.deepseek.base;
    const parsed=new URL(base);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password||parsed.search||parsed.hash)throw Error('Base URL 无效');
    let pathname=parsed.pathname;
    while(pathname.endsWith('/'))pathname=pathname.slice(0,-1);
    if(pathname.endsWith('/chat/completions'))pathname=pathname.slice(0,-'/chat/completions'.length);
    parsed.pathname=pathname+'/user/balance';
    const url=parsed.toString();
    const response=await fetch(url,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('余额查询失败（'+response.status+'），上次快照保留');
    const result=await response.json();
    if(!Array.isArray(result.balance_infos)||result.balance_infos.some(x=>typeof x.currency!=='string'||!Number.isFinite(+x.total_balance)))throw Error('余额响应格式无效，上次快照保留');
    usage.providerAccount(provider,{balance:result.balance_infos.map(x=>x.currency+' '+x.total_balance).join(' / '),quota:result.is_available===false?'账号当前不可用':null,available:result.is_available===true});
    const summary=usage.summary();send('usage-updated',summary);return summary;
  });
  handle('save-secrets',async values=>{const result=await vault.set(values);catalog.invalidate(Object.keys(values));send('desktop-info',info());return result;});
  handle('desktop-prefs',values=>{
    if(!['tray','exit'].includes(values.closeBehavior))throw Error('窗口关闭选项无效');
    prefs.closeBehavior=values.closeBehavior;persistPrefs();return info();
  });
  handle('choose-project',async()=>{
    const result=await dialog.showOpenDialog(win,{title:'选择 Agent 可以操作的项目文件夹',properties:['openDirectory','createDirectory']});
    if(!result.canceled&&result.filePaths[0]){
      for(const c of active.values())c.abort();
      prefs.workspaceRoot=fs.realpathSync(result.filePaths[0]);persistPrefs();send('desktop-info',info());
    }
    return info();
  });
  handle('project-list',relative=>tools.list(relative));
  handle('project-read',relative=>tools.read(relative));
  handle('project-write',args=>tools.write(args.path,args.content,new AbortController().signal,args.hash));
  handle('project-command',command=>tools.command(command,new AbortController().signal));
  handle('show-project',async()=>{if(prefs.workspaceRoot)await shell.openPath(prefs.workspaceRoot);});
  handle('show-data',()=>shell.openPath(dataDir));
  handle('show-project-file',async relative=>{const {target}=await tools.resolve(relative);shell.showItemInFolder(target);});
  handle('import-file',async()=>{
    const result=await dialog.showOpenDialog(win,{title:'导入工作台 JSON 备份',filters:[{name:'JSON 备份',extensions:['json']}],properties:['openFile']});
    if(result.canceled)return null;
    const file=result.filePaths[0],stat=fs.statSync(file);
    if(stat.size>64*1024*1024)throw Error('备份文件超过 64 MB');
    return fs.readFileSync(file,'utf8');
  });
  handle('export-file',async content=>{
    if(typeof content!=='string'||Buffer.byteLength(content)>64*1024*1024)throw Error('备份内容无效或过大');
    const result=await dialog.showSaveDialog(win,{title:'导出工作台备份',defaultPath:path.join('D:\\Codex\\outputs\\tongpin-workbench','工作台备份-'+new Date().toISOString().slice(0,10)+'.json'),filters:[{name:'JSON 备份',extensions:['json']}]});
    if(result.canceled)return false;
    fs.writeFileSync(result.filePath,content,'utf8');return true;
  });
  handle('agent-start',async data=>{
    if(!data||typeof data.id!=='string'||data.id.length>100||active.has(data.id)||!Array.isArray(data.history)||!Array.isArray(data.memberNames)||!data.agent||typeof data.agent.id!=='string')throw Error('协作请求格式无效');
    if(active.size>=4)throw Error('最多同时运行 4 个模型请求');
    // 审核步骤的工具权限由后端收紧，不能只依靠提示词。
    if(data.taskContext&&['plan','review'].includes(data.taskContext.stage)){data.agent={...data.agent,readOnlyTask:true,tools:{...data.agent.tools,code:false}};}
    const controller=new AbortController();active.set(data.id,controller);
    let receivedText='';const evidence=[];
    const localClaude=data.agent.provider==='anthropic'&&data.settings?.anthropicTransport==='claude-code';
    usage.start({id:data.id,agentId:data.agent.id,agentName:data.agent.name,chatId:data.chatId,provider:localClaude?'deepseek':data.agent.provider,model:data.agent.model,mode:localClaude?'claude-code':data.agent.provider==='openai'&&data.settings?.openaiTransport==='codex'?'codex':'api',
      prompt:data.agent.role+'\n'+data.goal+'\n'+JSON.stringify(data.history)});
    const emit=value=>{
      if(value.type==='tool-result'){const r=value.result||{};const compact={...r};for(const k of ['text','stdout','stderr','output'])if(typeof compact[k]==='string')compact[k]=compact[k].slice(-12000);if(evidence.length<80)evidence.push({name:value.name,failed:!!value.failed,result:compact,time:Date.now()});}
      if(value.type==='request-start')usage.progress(data.id,{networkStarted:true});
      if(value.type==='delta'){receivedText+=value.text;usage.progress(data.id,{text:receivedText});}
      if(value.type==='usage')usage.progress(data.id,{usage:value.usage});
      send('agent-event',{id:data.id,...value});
    };
    try{const runner=localClaude?claudeCode:data.agent.provider==='openai'&&data.settings?.openaiTransport==='codex'?codex:engine;
      const result=await runner.run(data,controller.signal,emit);result.evidence=evidence;usage.progress(data.id,{usage:result.usage});usage.finish(data.id,'success',result.text);emit({type:'done',...result});return result;}
    catch(e){usage.finish(data.id,controller.signal.aborted?'cancelled':'error',receivedText);emit({type:controller.signal.aborted?'cancelled':'error',message:e.message});throw e;}
    finally{active.delete(data.id);send('usage-updated',usage.summary());}
  });
  ipcMain.on('agent-cancel',(e,id)=>{try{checkSender(e);active.get(id)?.abort();}catch{}});
  ipcMain.on('approval-response',(e,response)=>{try{checkSender(e);const item=approvals.get(response.id);if(!item)return;if(response.approved===true&&response.remember===true&&item.rememberable){try{approvalPolicy.remember(prefs,prefs.workspaceRoot,item.details);persistPrefs();send('desktop-info',info());}catch(err){send('desktop-error',err.message);}}item.finish(response.approved===true);}catch{}});
  ipcMain.on('window-action',(e,action)=>{
    checkSender(e);
    if(action==='minimize')win.minimize();
    if(action==='maximize')win.isMaximized()?win.unmaximize():win.maximize();
    if(action==='close')win.close();
    if(action==='quit'){quitting=true;app.quit();}
    if(action==='restart'){app.relaunch();quitting=true;app.quit();}
  });
}

function makeWindow(){
  const {screen}=require('electron');
  const area=screen.getPrimaryDisplay().workAreaSize;
  const bounds=prefs.bounds||{};
  win=new BrowserWindow({
    width:Math.min(area.width,Math.max(1000,bounds.width||1280)),
    height:Math.min(area.height,Math.max(660,bounds.height||900)),
    minWidth:1000,minHeight:660,frame:false,show:false,title:'同频工作台',backgroundColor:'#ededed',icon:iconFile,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,spellcheck:false,webSecurity:true}
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({url})=>{
    if(/^https?:\/\//i.test(url))shell.openExternal(url);
    return {action:'deny'};
  });
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.on('will-attach-webview',e=>e.preventDefault());
  win.webContents.on('render-process-gone',(_,details)=>log('renderer-exit',{reason:details.reason,code:details.exitCode}));
  win.webContents.on('did-finish-load',()=>{
    store.write('runtime.json',{pid:process.pid,version:app.getVersion(),running:true,executable:process.execPath,startedAt:new Date().toISOString()});
    log('started',{version:app.getVersion(),packaged:app.isPackaged});
  });
  win.webContents.on('console-message',event=>{if(event.level==='error'||event.level===3)log('renderer-error',{message:event.message});});
  win.on('resize',()=>{if(!win.isMaximized()){prefs.bounds=win.getBounds();persistPrefs();}});
  win.on('close',e=>{
    try{store.flush();}catch(err){log('save-error',err.message);}
    if(!quitting&&prefs.closeBehavior==='tray'&&tray){e.preventDefault();win.hide();}
  });
  win.on('closed',()=>{win=null;});
  win.once('ready-to-show',()=>{if(!smoke)win.show();});
  win.loadFile(path.join(__dirname,'ui.html'));
}

if(!smoke&&!app.requestSingleInstanceLock())app.quit();
else {
  app.on('second-instance',show);
  app.whenReady().then(async()=>{
    vault=new Vault(store,safeStorage);
    catalog=new ModelCatalog(store,vault);
    try{await vault.load();}catch(e){bootWarning='无法解密已保存的密钥，请在设置中重新配置。';log('vault-error',e.message);}
    tools=new ProjectTools(()=>prefs.workspaceRoot,approve,log);
    engine=new AgentEngine(vault,tools,()=>prefs.workspaceRoot);
    codex=new CodexBridge(store,tools,()=>prefs.workspaceRoot);
    claudeCode=new ClaudeBridge(store,tools,()=>prefs.workspaceRoot);
    codex.on('status',value=>send('codex-status-updated',value));
    installIPC();
    session.defaultSession.setPermissionRequestHandler((_wc,permission,callback)=>callback(permission==='media'));
    session.defaultSession.on('will-download',(_e,item)=>{
      item.setSaveDialogOptions({title:'保存附件',defaultPath:path.join('D:\\Codex\\outputs\\tongpin-workbench',path.basename(item.getFilename()))});
    });
    fs.mkdirSync('D:\\Codex\\outputs\\tongpin-workbench',{recursive:true});
    makeWindow();
    if(!smoke){
      tray=new Tray(nativeImage.createFromPath(iconFile).resize({width:20,height:20}));
      tray.setToolTip('同频工作台 · 多 Agent 协作');
      tray.setContextMenu(Menu.buildFromTemplate([{label:'打开同频工作台',click:show},{label:'重启并加载更新',click:()=>{app.relaunch();quitting=true;app.quit();}},{type:'separator'},{label:'退出',click:()=>{quitting=true;app.quit();}}]));
      tray.on('double-click',show);tray.on('click',show);
    }
    Menu.setApplicationMenu(null);
  }).catch(e=>{log('startup-error',e.stack);dialog.showErrorBox('同频工作台启动失败',e.message);app.quit();});
}
app.on('before-quit',()=>{
  quitting=true;for(const c of active.values())c.abort();
    codex?.close();
  for(const a of approvals.values())a.finish(false);
  try{store.flush();}catch{}
  try{store.write('runtime.json',{pid:process.pid,version:app.getVersion(),running:false,stoppedAt:new Date().toISOString()});}catch{}
});
app.on('window-all-closed',()=>{if(!tray||quitting)app.quit();});
process.on('uncaughtException',e=>{log('uncaught-error',e.stack);send('desktop-error',e.message);});
process.on('unhandledRejection',e=>{log('unhandled-error',String(e));send('desktop-error',String(e));});
