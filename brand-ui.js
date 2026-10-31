'use strict';
// 预置头像跟随服务商；用户上传的图片或明确选择的自定义头像保持原样。
const brandForProvider=provider=>provider==='anthropic'?'claude':['qwen','deepseek','openai'].includes(provider)?provider:'openai';
const brandForModel=(model,provider)=>/^claude/i.test(model)?'claude':/^qwen/i.test(model)?'qwen':/^deepseek/i.test(model)?'deepseek':/^(gpt-|o[134](?:-|$)|codex)/i.test(model)?'openai':brandForProvider(provider);
const oldAvatars=new Set(['✳','⬡','🟠','🐋','🤖']);
let upgradedAvatars=false;
for(const a of state.agents){
  if(oldAvatars.has(a.avatar)&&!a.customAvatar){a.avatar='brand:'+brandForModel(a.model,a.provider);a.avatarStyle='';upgradedAvatars=true;}
}
if(upgradedAvatars){persist();render();}
const originalAgentEditor=editAgent;
const originalAvatarUpdate=updateAvatar;
function editorBrand(){
  const chosen=$('#agent-model').value;
  const provider=['custom','codex-label'].includes(chosen)?$('#agent-provider').value:chosen.startsWith('qwen')?'qwen':chosen.startsWith('deepseek')?'deepseek':chosen.startsWith('claude')?'anthropic':'openai';
  const model=['custom','codex-label'].includes(chosen)?$('#custom-model').value:chosen;
  return 'brand:'+brandForModel(model,provider);
}
editAgent=function(id){
  originalAgentEditor(id);
  const a=agent(id),auto=!a||a.avatar?.startsWith('brand:')||oldAvatars.has(a.avatar)&&!a.customAvatar;
  const entry=document.createElement('label');entry.className='toggle-row';entry.innerHTML='<span>头像跟随模型品牌</span><input class="toggle" type="checkbox" id="agent-auto-brand" '+(auto?'checked':'')+'>';
  $('.avatar-picker').parentElement.append(entry);
  const refresh=()=>{if($('#agent-auto-brand').checked)originalAvatarUpdate(editorBrand());};
  $('#agent-auto-brand').onchange=refresh;
  const modelChange=$('#agent-model').onchange;
  $('#agent-model').onchange=e=>{modelChange(e);refresh();};
  $('#agent-provider').onchange=refresh;
  $('#custom-model').oninput=refresh;
  const save=$('#save-agent').onclick;
  $('#save-agent').onclick=()=>{
    const auto=$('#agent-auto-brand').checked;
    if(auto)editingAvatar=editorBrand();
    save();
    if(!$('#agent-form')){
      const saved=id?agent(id):state.agents.at(-1);
      if(saved)saved.customAvatar=!auto;
      persist();
    }
  };
  refresh();
};
updateAvatar=function(value){if($('#agent-auto-brand'))$('#agent-auto-brand').checked=false;originalAvatarUpdate(value);};
actions['add-agent']=()=>editAgent();actions['edit-agent']=b=>editAgent(b.dataset.id);
