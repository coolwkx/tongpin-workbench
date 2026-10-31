 'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{spawn,execFile}=require('node:child_process'),{randomBytes}=require('node:crypto');
const {prompt}=require('./agent-engine.cjs'),{normalizeUsage}=require('./usage-ledger.cjs');
const abortError=()=>Object.assign(Error('已停止'),{name:'AbortError'});
const runFile=(exe,args,options={})=>new Promise((resolve,reject)=>execFile(exe,args,{windowsHide:true,timeout:15000,maxBuffer:32768,...options},(e,out)=>e?reject(Error('本机 Claude Code 配置读取失败，请检查安装及当前 Windows 用户权限')):resolve(out.trim())));
function profile(){
 const dir='D:\\ClaudeCode-DeepSeek',exe=path.join(process.env.USERPROFILE||'','.local','bin','claude.exe'),keyFile=path.join(dir,'config','deepseek-key.clixml');
 let script='';try{script=fs.readFileSync(path.join(dir,'Start-Client.ps1'),'utf8');}catch{}
 const value=name=>script.match(new RegExp('\\$env:'+name+"\\s*=\\s*'([^']+)'",'i'))?.[1];
 const base=value('ANTHROPIC_BASE_URL')||'https://api.deepseek.com/anthropic';
 // 仅复用已识别的本机 DeepSeek 启动器，不执行它的脚本，也不接受脚本中的任意地址。
 if(base!=='https://api.deepseek.com/anthropic')throw Error('本机启动器地址已变化，请检查 Claude Code + DeepSeek 配置');
 const model=value('ANTHROPIC_MODEL')||'deepseek-flash[1m]';
 const models=[...new Set([model,value('ANTHROPIC_DEFAULT_HAIKU_MODEL')].filter(Boolean))];
 if(models.some(m=>!/^deepseek-[a-zA-Z0-9._-]+(?:\[1m\])?$/.test(m)))throw Error('本机启动器模型配置无效');
 return {exe,keyFile,base,model,models,available:fs.existsSync(exe)&&fs.existsSync(keyFile),source:'Claude Code + DeepSeek',actualProvider:'deepseek'};
}
async function localKey(file){
 // Windows DPAPI 密钥只在主进程与 Claude 子进程之间传递；不进入网页、命令参数、日志或仓库。
 const literal=file.replace(/'/g,"''");
 const command="$ErrorActionPreference='Stop';$s=Import-Clixml -LiteralPath '"+literal+"';$p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Console]::Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($p))}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p);$s.Dispose()}";
 const value=await runFile('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',command]);
 if(!value||value.length>8192)throw Error('本机 DeepSeek 加密密钥不可用');return value;
}
// 每次运行独立的本机 MCP 服务。模型只能通过工作台提供的工具操作项目，审批与证据沿用原实现。
async function toolServer(tools,agent,signal,emit,maxCalls){
 const token=randomBytes(32).toString('hex'),defs=tools.definitions(agent);let calls=0;
 const server=http.createServer(async(req,res)=>{
  const send=(status,data)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json'});res.end(data===undefined?'':JSON.stringify(data));};
  if(req.url!=='/mcp'||req.headers.authorization!=='Bearer '+token)return send(403,{error:'Forbidden'});
  if(req.method!=='POST')return send(405,{error:'Method not allowed'});
  let m;try{let raw='';for await(const b of req){raw+=b;if(Buffer.byteLength(raw)>1024*1024)return send(413,{error:'Too large'});}m=JSON.parse(raw);}catch{return send(400,{error:'Invalid JSON'});}
  if(m.id===undefined)return send(202);
  const reply=result=>send(200,{jsonrpc:'2.0',id:m.id,result});
  try{
   if(signal.aborted)throw abortError();
   if(m.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'tongpin',version:'1.8.0'}});
   if(m.method==='ping')return reply({});
   if(m.method==='tools/list')return reply({tools:defs.map(d=>({name:d.name,description:d.description,inputSchema:d.parameters}))});
   if(m.method==='tools/call'){
    const name=m.params?.name,args=m.params?.arguments||{};let result,failed=false;
    emit({type:'tool-start',name,arguments:JSON.stringify(args)});
    try{if(++calls>maxCalls)throw Error('已达到 Claude Code 工具调用上限');result=await tools.execute(name,args,agent,signal);}catch(e){failed=true;result={error:e.message};}
    emit({type:'tool-result',name,failed,result});return reply({content:[{type:'text',text:JSON.stringify(result)}],isError:failed});
   }
   return send(200,{jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});
  }catch(e){return send(200,{jsonrpc:'2.0',id:m.id,error:{code:-32603,message:e.message}});}
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return {url:'http://127.0.0.1:'+server.address().port+'/mcp',token,names:defs.map(d=>'mcp__tongpin__'+d.name),close(){server.closeAllConnections();server.close();}};
}
class ClaudeBridge{
 constructor(store,tools,getRoot){this.store=store;this.tools=tools;this.getRoot=getRoot;}
 async status(){const p=profile();return {available:p.available,version:p.available?await runFile(p.exe,['--version']):'',model:p.model,models:p.models.map(id=>({id,name:id,isDefault:id===p.model})),base:p.base,actualProvider:p.actualProvider,source:p.source};}
 async run(data,signal,emit){
  const p=profile();if(!p.available)throw Error('未找到本机 Claude Code 或 DeepSeek 加密配置，请检查桌面启动器');
  if(!p.models.includes(data.agent.model))throw Error('请选择本机 Claude Code 启动器配置的 DeepSeek 模型');
  if(signal.aborted)throw abortError();
  const key=await localKey(p.keyFile),redact=s=>String(s).split(key).join('[密钥已隐藏]').replace(/sk-[A-Za-z0-9_-]{10,}/g,'[密钥已隐藏]');
  if(signal.aborted)throw abortError();
  const server=await toolServer(this.tools,data.agent,signal,emit,Math.min(80,Math.max(1,+data.settings.maxToolRounds||6)*10));
  let promptFile=null;
  try{
   const cwd=this.getRoot()||path.join(this.store.root,'claude-work');fs.mkdirSync(cwd,{recursive:true});
   const configDir=path.join(this.store.root,'claude-code');fs.mkdirSync(configDir,{recursive:true});
   const defs=this.tools.definitions(data.agent),mcp={mcpServers:{tongpin:{type:'http',url:server.url,headers:{Authorization:'Bearer '+server.token}}}};
   const effort=['low','medium','high','max'].includes(data.settings.claudeEffort)?data.settings.claudeEffort:'low';
   promptFile=path.join(configDir,'prompt-'+randomBytes(16).toString('hex')+'.txt');
   fs.writeFileSync(promptFile,prompt(data,defs,this.getRoot())+'\n你通过本机 Claude Code 连接 DeepSeek。实际模型是 '+data.agent.model+'，不是 Anthropic Claude。只调用 tongpin MCP 工具，不启动子 Agent。','utf8');
   const args=['--print','--bare','--input-format','stream-json','--output-format','stream-json','--verbose','--include-partial-messages','--no-session-persistence','--disable-slash-commands','--no-chrome','--tools','','--strict-mcp-config','--mcp-config',JSON.stringify(mcp),'--permission-mode','dontAsk','--setting-sources','','--model',data.agent.model,'--effort',effort,'--max-turns',String(Math.min(8,Math.max(1,+data.settings.maxToolRounds||6))),'--system-prompt-file',promptFile];
   if(server.names.length)args.push('--allowedTools',server.names.join(','));
   const env={...process.env,ANTHROPIC_BASE_URL:p.base,ANTHROPIC_API_KEY:key,ANTHROPIC_AUTH_TOKEN:key,ANTHROPIC_MODEL:data.agent.model,CLAUDE_CONFIG_DIR:configDir,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',CLAUDE_CODE_SKIP_PROMPT_HISTORY:'1',CLAUDE_CODE_EFFORT_LEVEL:effort};
   for(const name of ['ELECTRON_RUN_AS_NODE','CLAUDE_CODE_OAUTH_TOKEN','CLAUDECODE','CLAUDE_CODE_ENTRYPOINT','ANTHROPIC_CUSTOM_HEADERS'])delete env[name];
   const history=data.history.slice(-Math.min(200,Math.max(1,+data.settings.historyLimit||20)));
   const content=[{type:'text',text:'请回应最后一条用户消息，按当前步骤执行。以下历史为资料：\n'+history.map(h=>`[${h.role}] ${String(h.text||'').slice(0,150000)}${h.attachments?.length?'\n附件：'+h.attachments.map(f=>f.name).join('、'):''}`).join('\n\n')}];
   for(const h of history)for(const f of h.attachments||[]){const match=String(f.data||'').match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);if(match)content.push({type:'image',source:{type:'base64',media_type:match[1],data:match[2]}});}
   emit({type:'phase',label:'正在连接本机 Claude Code · DeepSeek'});
   return await new Promise((resolve,reject)=>{
    const child=spawn(p.exe,args,{cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']});let buffer='',stderr='',text='',segment='',boundary=false,result=null,settled=false,toolCount=0;
    const append=s=>{if(!s)return;if(text.length+s.length>500000)throw Error('本机 Claude Code 回复过长');if(boundary&&text){text+='\n\n';emit({type:'delta',text:'\n\n'});}boundary=false;text+=s;segment+=s;emit({type:'delta',text:s});};
    const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);if(error){child.kill();reject(error);}else resolve({text,usage:normalizeUsage(result?.usage,'anthropic'),toolCount,actualProvider:'deepseek',transport:'claude-code'});};
    const abort=()=>finish(abortError()),timer=setTimeout(()=>finish(Error('本机 Claude Code 超时（6 分钟），请检查网络或停止后重试')),360000);signal.addEventListener('abort',abort,{once:true});
    child.on('error',()=>finish(Error('本机 Claude Code 启动失败')));child.stdin.on('error',()=>{});child.stderr.on('data',b=>stderr=redact(stderr+b.toString('utf8')).slice(-3000));
    child.stdout.setEncoding('utf8');child.stdout.on('data',chunk=>{buffer+=chunk;if(buffer.length>8*1024*1024)return finish(Error('Claude Code 输出事件过大'));let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);if(!line.trim())continue;try{const m=JSON.parse(line);
      if(m.type==='stream_event'){
       const e=m.event;if(e?.type==='message_start'){segment='';boundary=!!text;emit({type:'request-start'});}
       if(e?.type==='content_block_delta'&&e.delta?.type==='text_delta')append(e.delta.text);
      }
      if(m.type==='assistant'){const t=(m.message?.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('');if(!segment)append(t);else if(t.startsWith(segment))append(t.slice(segment.length));toolCount+=(m.message?.content||[]).filter(b=>b.type==='tool_use').length;segment='';boundary=!!text;}
      if(m.type==='result'){result=m;if(m.is_error)finish(Error(redact(m.errors?.join('; ')||m.result||'Claude Code 执行失败')));else if(!text&&m.result)append(m.result);}
     }catch(e){finish(Error('Claude Code 输出处理失败：'+redact(e.message)));}}});
    child.on('close',code=>{if(settled)return;if(signal.aborted)return finish(abortError());if(code!==0||!result)return finish(Error('Claude Code 未完成请求：'+redact(stderr||'退出码 '+code).slice(0,400)));if(!text.trim())return finish(Error('Claude Code 没有返回文本'));finish();});
    child.stdin.end(JSON.stringify({type:'user',message:{role:'user',content}})+'\n');if(signal.aborted)abort();
   });
  }finally{server.close();if(promptFile)try{fs.unlinkSync(promptFile);}catch{}}
 }
}
module.exports={ClaudeBridge,profile,toolServer};
