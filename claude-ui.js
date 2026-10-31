 'use strict';
async function refreshClaudeLocal(){
 try{claudeLocal=await desktop.claudeCodeStatus();
  if(state.settings.anthropicTransport===undefined&&!desktopInfo.secrets.anthropic&&claudeLocal.available)state.settings.anthropicTransport='claude-code';
  if(isClaudeTransport('anthropic')&&claudeLocal.available){for(const c of state.chats)for(const id of c.members)if(agent(id)?.provider==='anthropic'&&!c.claudeModelOverrides?.[id]?.model)c.claudeModelOverrides={...(c.claudeModelOverrides||{}),[id]:{provider:'anthropic',model:claudeLocal.model}};}
  persist();renderChatModelBar();
 }catch(e){claudeLocal={available:false,models:[],error:e.message};renderChatModelBar();}
}
const beforeClaudeModelBar=renderChatModelBar;
renderChatModelBar=function(){beforeClaudeModelBar();const t=currentModelTarget();if(!t||t.a.provider!=='anthropic')return;
 const provider=$('#chat-model-provider'),route=document.createElement('select');route.id='chat-claude-transport';route.setAttribute('aria-label','Claude 接入方式');route.innerHTML=`<option value="claude-code" ${isClaudeTransport('anthropic')?'selected':''}>本机 Claude Code · DeepSeek</option><option value="api" ${!isClaudeTransport('anthropic')?'selected':''}>Anthropic API · Claude 模型</option>`;provider.hidden=true;provider.after(route);
 route.onchange=e=>{for(const id of [...jobs.keys()])stopJob(id,false);state.settings.anthropicTransport=e.target.value;catalogGeneration++;persist();refreshClaudeLocal();renderChatModelBar();};
 if(!isClaudeTransport('anthropic'))return;
 const status=$('.model-connection-status');status.textContent=claudeLocal.available?'本机已就绪 · DeepSeek 计费':claudeLocal.error||'正在检测本机连接';status.title='复用桌面 Claude Code + DeepSeek 的加密配置；实际模型为 DeepSeek，不是 Anthropic Claude。';
 const select=$('#chat-model-select');select.innerHTML='<option value="">请选择模型</option>'+modelOptionHTML(modelChoiceGroups(t));select.value='model:'+t.a.model;
 const effort=document.createElement('label');effort.className='model-target-label';effort.innerHTML='强度 <select id="claude-effort">'+[['low','低 · 更快'],['medium','中'],['high','高'],['max','最高']].map(([id,n])=>`<option value="${id}" ${(state.settings.claudeEffort||'low')===id?'selected':''}>${n}</option>`).join('')+'</select>';$('#chat-model-bar').append(effort);$('#claude-effort').onchange=e=>{state.settings.claudeEffort=e.target.value;persist();};
 const refresh=$('[data-action="chat-model-refresh"]');refresh.onclick=e=>{e.stopPropagation();refreshClaudeLocal();};
};
const claudeSettingsBase=nativeAPISettings;
nativeAPISettings=function(){claudeSettingsBase();const section=$('.platform-config[data-platform="anthropic"]');if(!section)return;const node=document.createElement('div');node.innerHTML=field('Claude 接入方式',`<select id="settings-claude-transport"><option value="claude-code" ${isClaudeTransport('anthropic')?'selected':''}>本机 Claude Code · DeepSeek</option><option value="api" ${!isClaudeTransport('anthropic')?'selected':''}>Anthropic API</option></select>`)+`<div class="help">本机连接无需重复填写密钥。复用 Claude Code + DeepSeek 启动器的加密配置，底层由 DeepSeek 计费。${esc(claudeLocal.version||'')}</div>`;section.prepend(node);$('#settings-claude-transport').onchange=e=>{for(const id of [...jobs.keys()])stopJob(id,false);state.settings.anthropicTransport=e.target.value;catalogGeneration++;persist();refreshClaudeLocal();};};
const claudeAccountBase=accountText;accountText=function(provider){return isClaudeTransport(provider)?'Claude Code · '+claudeAccountBase('deepseek'):claudeAccountBase(provider);};
const beforeClaudeSend=send;send=function(){const c=chat();if(c&&state.settings.mode==='api'&&state.settings.autoReply&&isClaudeTransport('anthropic')){const targets=c.type==='direct'?c.members.map(agent):c.taskEnabled?c.members.map(agent):mentionAgents(c,$('#input').value);if(targets.some(a=>a?.provider==='anthropic')&&!claudeLocal.available){refreshClaudeLocal();return toast('本机 Claude Code 尚未就绪，请刷新连接；输入已保留',true);}}beforeClaudeSend();};actions.send=()=>send();
refreshClaudeLocal();
