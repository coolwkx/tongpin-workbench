'use strict';
let codexState={connected:false,loggedIn:false};
function quotaWindow(label,window){
  if(!window)return `<div>${label}：暂未提供</div>`;
  const used=Math.min(100,Math.max(0,window.usedPercent));
  return `<div class="codex-window"><span>${esc(label)} · 已用 ${used}% / 剩余 ${Math.max(0,100-used)}%</span><progress max="100" value="${used}"></progress><small>${window.resetsAt?'重置：'+new Date(window.resetsAt*1000).toLocaleString('zh-CN'):'未提供重置时间'}</small></div>`;
}
function codexQuotaHTML(){
  const q=codexState.quota;
  const duration=w=>w?.windowDurationMins===10080?'每周窗口':w?.windowDurationMins===300?'5 小时窗口':w?.windowDurationMins?w.windowDurationMins+' 分钟窗口':'用量窗口';
  return `<div class="codex-quota"><b>本机 Codex · ${esc(codexState.plan||q?.plan||'ChatGPT')}</b><p>${codexState.loggedIn?'已使用 ChatGPT 登录，无需 OpenAI API Key':'未登录或连接不可用；请登录后刷新'}</p>${q?quotaWindow(duration(q.primary),q.primary)+quotaWindow(duration(q.secondary),q.secondary):'<div>额度尚未读取，点击刷新连接状态。</div>'}<small>会员用量由整个账号共享；剩余百分比不等同于剩余 Token 或现金余额。${q?.updatedAt?' 更新于 '+new Date(q.updatedAt).toLocaleTimeString('zh-CN'):''}</small>${q?.ordinaryUsageAllowed===false?'<p class="error">当前账号暂不允许继续使用会员额度，请在 Codex 中检查限制。</p>':''}</div>`;
}
function updateCodexPanel(){
  const panel=$('#codex-local-panel');if(panel){panel.innerHTML=`<div class="native-status">通过本机 Codex 复用 ChatGPT 登录，由 Codex 管理登录与续期。工作台不读取你的登录令牌。</div>${codexQuotaHTML()}${codexState.error?'<p class="help">'+esc(codexState.error)+'</p>':''}<div class="native-project-actions"><button class="btn small" data-action="codex-refresh">刷新连接与额度</button><button class="btn small" data-action="codex-login">使用 ChatGPT 登录</button></div>`;}
  const usage=$('#codex-usage-summary');if(usage)usage.innerHTML=codexQuotaHTML();
}
desktop.onCodexStatus(value=>{codexState=structuredClone(value);updateCodexPanel();renderChatModelBar();});
const barBeforeCodex=renderChatModelBar;
renderChatModelBar=function(){
  barBeforeCodex();const target=currentModelTarget();if(!target||target.a.provider!=='openai')return;
  const route=document.createElement('select');route.id='chat-openai-transport';route.setAttribute('aria-label','OpenAI 接入方式');
  route.innerHTML=`<option value="codex" ${isCodexTransport('openai')?'selected':''}>Codex · Plus 登录</option><option value="api" ${!isCodexTransport('openai')?'selected':''}>OpenAI API · 另计费</option>`;
  $('#chat-model-provider').hidden=true;$('#chat-model-provider').after(route);
  route.onchange=e=>{for(const id of [...jobs.keys()])stopJob(id,false);state.settings.openaiTransport=e.target.value;catalogGeneration++;persist();renderChatModelBar();if(isCodexTransport('openai'))refreshCodex(false);};
  if(!isCodexTransport(target.a.provider))return;
  const connection=$('#chat-model-provider');if(connection){connection.innerHTML='<option value="openai">本机 Codex</option>';connection.title='使用 ChatGPT 登录的本机 Codex';}
  const status=$('.model-connection-status');if(status){status.textContent=codexState.loggedIn?'已登录 · '+(codexState.plan||'ChatGPT'):codexState.error||'正在连接 Codex…';status.title='无需 API Key；使用 ChatGPT 账号的 Codex 额度';}
  const mode=$('#chat-model-mode option[value="api"]');if(mode)mode.textContent='在线';
  const manual=$('[data-action="chat-model-manual"]');if(manual){manual.hidden=true;}
  const config=$('[data-action="chat-model-config"]');if(config)config.title='本机 Codex 登录与会员额度';
  renderCodexControls(target);
};
function renderCodexControls(target){
  const entry=chatCatalogs.get(catalogKey('openai',providerBase('openai'))),model=entry?.models?.find(m=>m.id===target.a.model);
  const options={purpose:target.c.type==='direct'?'chat':'code',speed:'default',...(target.c.codexOptions?.[target.id]||{})};
  const efforts=(model?.efforts||[]).filter(e=>e.id!=='ultra');
  if(!efforts.some(e=>e.id===options.effort))options.effort=efforts.some(e=>e.id==='low')?'low':model?.defaultEffort||efforts[0]?.id||'';
  if(!model?.tiers?.some(t=>t.id==='priority'))options.speed='default';
  if(model&&JSON.stringify(target.c.codexOptions?.[target.id])!==JSON.stringify(options)){target.c.codexOptions={...(target.c.codexOptions||{}),[target.id]:options};persist();}
  const labels={none:'无',minimal:'最小',low:'低 · 更快',medium:'中',high:'高',xhigh:'超高',max:'最高'};
  const panel=document.createElement('span');panel.className='codex-controls';
  panel.innerHTML=`<label>用途 <select id="codex-purpose" title="聊天与编程均通过本机 Codex 登录；不是切换到 ChatGPT 网页端"><option value="chat" ${options.purpose==='chat'?'selected':''}>ChatGPT 风格聊天</option><option value="code" ${options.purpose==='code'?'selected':''}>Codex 编程</option></select></label><label>强度 <select id="codex-effort" aria-label="思考强度" ${!efforts.length?'disabled':''}>${efforts.length?efforts.map(e=>`<option value="${esc(e.id)}" title="${esc(e.description)}" ${options.effort===e.id?'selected':''}>${esc(labels[e.id]||e.id)}</option>`).join(''):'<option>读取中</option>'}</select></label><label>速度 <select id="codex-speed" aria-label="生成速度"><option value="default">标准</option>${model?.tiers?.some(t=>t.id==='priority')?'<option value="priority">快速 · 更多额度</option>':''}</select></label>`;
  $('#chat-model-bar').append(panel);$('#codex-speed').value=options.speed;
  const save=()=>{const next={purpose:$('#codex-purpose').value,effort:$('#codex-effort').value,speed:$('#codex-speed').value};target.c.codexOptions={...(target.c.codexOptions||{}),[target.id]:next};persist();toast('已保存，本次执行保持原设置，下一次任务生效');};
  $('#codex-purpose').onchange=save;$('#codex-effort').onchange=save;$('#codex-speed').onchange=save;
}
setInterval(()=>{const job=jobs.get(state.active);if(job)$('#run-label').textContent=`${job.label||'处理中'} · ${job.calls} / ${job.max} 轮 · ${Math.floor((Date.now()-(job.startedAt||Date.now()))/1000)} 秒`;},1000);
const apiSettingsBeforeCodex=nativeAPISettings;
nativeAPISettings=function(){
  apiSettingsBeforeCodex();const section=$('.platform-config[data-platform="openai"]');
  section.classList.toggle('using-local-codex',isCodexTransport('openai'));
  const controls=document.createElement('div');controls.className='codex-transport-field';
  controls.innerHTML=field('ChatGPT 连接方式',`<select id="openai-transport"><option value="codex" ${isCodexTransport('openai')?'selected':''}>本机 Codex · ChatGPT 登录</option><option value="api" ${!isCodexTransport('openai')?'selected':''}>OpenAI API · 独立计费</option></select>`);
  section.prepend(controls);const panel=document.createElement('div');panel.id='codex-local-panel';section.append(panel);panel.hidden=!isCodexTransport('openai');updateCodexPanel();
  $('#openai-transport').onchange=e=>{
    for(const id of [...jobs.keys()])stopJob(id,false);
    state.settings.openaiTransport=e.target.value;catalogGeneration++;chatCatalogs.clear();persist();
    section.classList.toggle('using-local-codex',isCodexTransport('openai'));panel.hidden=!isCodexTransport('openai');renderChatModelBar();
    if(isCodexTransport('openai'))refreshCodex(false);
  };
  if(isCodexTransport('openai'))refreshCodex(false);
};
async function refreshCodex(announce=true){
  try{codexState=structuredClone(await desktop.codexStatus());updateCodexPanel();renderChatModelBar();if(announce)toast(codexState.loggedIn?'本机 Codex 已连接 · '+codexState.plan:'请使用 ChatGPT 登录 Codex',!codexState.loggedIn);return codexState;}
  catch(e){codexState={connected:false,loggedIn:false,error:e.message};updateCodexPanel();renderChatModelBar();if(announce)toast(e.message,true);}
}
actions['codex-refresh']=()=>refreshCodex();
actions['codex-login']=async()=>{const result=await desktop.codexLogin();toast(result.alreadyLoggedIn?'已登录，无需再次授权':'已打开官方登录页面，完成后点击刷新连接');await refreshCodex(false);};
const originalAccountText=accountText;
accountText=function(provider){return isCodexTransport(provider)?(codexState.plan||'ChatGPT')+' 会员 · 额度见用量窗口':originalAccountText(provider);};
const originalUsagePanel=renderUsagePanel;
renderUsagePanel=function(id=''){originalUsagePanel(id);const panel=$('#usage-panel');if(panel&&isCodexTransport('openai')&&(!id||agent(id)?.provider==='openai'))panel.insertAdjacentHTML('afterbegin','<div id="codex-usage-summary">'+codexQuotaHTML()+'</div><button class="btn small" data-action="codex-refresh">刷新会员额度</button>');};
const beforeCodexSend=send;
send=function(){
  const c=chat(),text=$('#input').value;
  if(c&&state.settings.mode==='api'&&state.settings.autoReply&&isCodexTransport('openai')){
    let targets=c.type==='direct'?c.members.map(agent).filter(Boolean):mentionAgents(c,text);
    if(c.type==='group'&&!targets.length)targets=mentionAgents(c,text,false);
    if(c.type==='group'&&!targets.length&&state.settings.unmentioned)targets=c.members.map(agent).filter(Boolean);
    if(targets.some(a=>a.provider==='openai')&&!codexState.loggedIn){refreshCodex(false);return toast('本机 Codex 尚未连接，请在连接设置中刷新或登录；输入已保留',true);}
  }
  beforeCodexSend();
};
actions.send=()=>send();
renderChatModelBar();if(isCodexTransport('openai'))refreshCodex(false);
