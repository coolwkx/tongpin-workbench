'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const bootstrap=ipcRenderer.sendSync('bootstrap');
const invoke=async(channel,...args)=>{
  try{return await ipcRenderer.invoke(channel,...args);}
  catch(e){throw new Error(e.message.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,''));}
};
const listen=(channel,callback)=>{
  const fn=(_event,value)=>callback(value);
  ipcRenderer.on(channel,fn);
  return ()=>ipcRenderer.removeListener(channel,fn);
};
// 只暴露固定的桌面能力，网页拿不到 Node、Electron 或任意 IPC 对象。
contextBridge.exposeInMainWorld('tongpin',{
  bootstrap,
  saveState:state=>ipcRenderer.send('state-save',state),
  flushState:state=>ipcRenderer.sendSync('state-flush',state),
  info:()=>invoke('get-info'),
  listModels:args=>invoke('list-provider-models',args),
  codexStatus:()=>invoke('codex-status'),
  claudeCodeStatus:()=>invoke('claude-code-status'),
  codexModels:args=>invoke('codex-models',args),
  codexLogin:()=>invoke('codex-login'),
  onCodexStatus:fn=>listen('codex-status-updated',fn),
  usageSummary:()=>invoke('usage-summary'),
  usageRecords:id=>invoke('usage-records',id),
  saveQuota:(id,value)=>invoke('usage-manual-account',id,value),
  recordDemo:data=>invoke('usage-demo',data),
  exportUsage:()=>invoke('usage-export'),
  providerPage:(id,kind)=>invoke('provider-page',id,kind),
  refreshBalance:id=>invoke('refresh-balance',id),
  onUsage:fn=>listen('usage-updated',fn),
  saveSecrets:values=>invoke('save-secrets',values),
  setPreferences:values=>invoke('desktop-prefs',values),
  chooseProject:()=>invoke('choose-project'),
  listProject:path=>invoke('project-list',path),
  readProject:path=>invoke('project-read',path),
  writeProject:args=>invoke('project-write',args),
  command:command=>invoke('project-command',command),
  showProject:()=>invoke('show-project'),
  showData:()=>invoke('show-data'),
  showProjectFile:path=>invoke('show-project-file',path),
  importFile:()=>invoke('import-file'),
  exportFile:content=>invoke('export-file',content),
  startAgent:data=>invoke('agent-start',data),
  cancelAgent:id=>ipcRenderer.send('agent-cancel',id),
  answerApproval:(id,approved,remember=false)=>ipcRenderer.send('approval-response',{id,approved,remember}),
  approvalPolicy:()=>invoke('approval-policy-get'),
  setApprovalPolicy:value=>invoke('approval-policy-set',value),
  onAutoApproval:fn=>listen('approval-auto',fn),
  windowAction:action=>ipcRenderer.send('window-action',action),
  onAgentEvent:fn=>listen('agent-event',fn),
  onApproval:fn=>listen('approval-request',fn),
  onApprovalDismiss:fn=>listen('approval-dismiss',fn),
  onError:fn=>listen('desktop-error',fn),
  onInfo:fn=>listen('desktop-info',fn)
});
