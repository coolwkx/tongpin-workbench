 'use strict';
const path=require('node:path'),{createHash}=require('node:crypto');
const modes=['manual','files','commands','both'];
const projectKey=root=>root?path.resolve(root).replace(/[\\/]+$/,'').toLowerCase():'';
const commandKey=text=>String(text||'').replace(/\r\n/g,'\n').trim();
function cleanPolicy(value){
 if(!value||!modes.includes(value.mode)||!Array.isArray(value.commands)||value.commands.length>40)throw Error('审批策略格式无效');
 if(value.commands.some(c=>typeof c!=='string'||!c.trim()||c.length>8000||c.includes('\0')))throw Error('授权命令必须是 1–8000 字符的完整命令，最多 40 条');
 return {mode:value.mode,commands:[...new Set(value.commands.map(commandKey))]};
}
function getPolicy(prefs,root){try{return cleanPolicy(prefs.approvalPolicies?.[projectKey(root)]);}catch{return {mode:'manual',commands:[]};}}
function sensitive(relative){
 if(typeof relative!=='string'||relative.includes(':')||relative.includes('\0')||path.isAbsolute(relative))return true;
 const parts=String(relative||'').replace(/\\/g,'/').toLowerCase().split('/');
 if(parts.some(p=>['.git','.ssh','.aws','.codex','.claude','.tongpin'].includes(p)||p==='..'))return true;
 const name=parts.at(-1)||'';
 return !name||/^\.env(?:\.|$)/.test(name)||/^(?:auth|secrets|credentials|desktop|workspace|settings\.local)\.json(?:\.|$)/.test(name)||/\.(?:pem|key|pfx|p12|clixml)$/.test(name);
}
function decide(prefs,root,details){
 if(!root||projectKey(details.projectRoot||details.cwd)!==projectKey(root))return {auto:false,reason:'操作项目与当前项目不一致'};
 const p=getPolicy(prefs,root);
 if(details.kind==='write'){
  if(sensitive(details.path))return {auto:false,reason:'敏感配置始终需要单独确认',rememberable:false};
  return {auto:['files','both'].includes(p.mode),reason:'项目内普通文件修改',rememberable:true};
 }
 if(details.kind==='command')return {auto:['commands','both'].includes(p.mode)&&p.commands.includes(commandKey(details.command)),reason:'完整命令白名单匹配',rememberable:true};
 return {auto:false,reason:'未知操作类型',rememberable:false};
}
function setPolicy(prefs,root,value){if(!root)throw Error('请先选择项目文件夹');const key=projectKey(root);prefs.approvalPolicies={...(prefs.approvalPolicies||{}),[key]:cleanPolicy(value)};return prefs.approvalPolicies[key];}
function remember(prefs,root,details){
 if(!decide(prefs,root,details).rememberable)throw Error('此操作不能加入自动审批');
 const p=getPolicy(prefs,root);
 if(details.kind==='write')p.mode=['commands','both'].includes(p.mode)?'both':'files';
 if(details.kind==='command'){p.mode=['files','both'].includes(p.mode)?'both':'commands';if(!p.commands.includes(commandKey(details.command)))p.commands.push(commandKey(details.command));}
 return setPolicy(prefs,root,p);
}
function audit(prefs,root,details,decision,automatic){
 const entry={time:Date.now(),project:projectKey(root),kind:details.kind,path:details.kind==='write'?details.path:undefined,commandHash:details.kind==='command'?createHash('sha256').update(commandKey(details.command)).digest('hex').slice(0,12):undefined,approved:decision===true,automatic:automatic===true};
 prefs.approvalAudit=[...(Array.isArray(prefs.approvalAudit)?prefs.approvalAudit:[]),entry].slice(-100);return entry;
}
module.exports={modes,projectKey,commandKey,cleanPolicy,getPolicy,decide,setPolicy,remember,audit,sensitive};
