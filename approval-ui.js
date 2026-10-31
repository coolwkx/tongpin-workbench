 'use strict';
const approvalModeNames={manual:'手动',files:'自动文件',commands:'授权命令',both:'自动文件与授权命令'};
function renderApprovalControl(){let button=$('#approval-policy-button');if(!button){button=document.createElement('button');button.id='approval-policy-button';button.className='task-mini';button.onclick=showApprovalPolicy;$('.composer-footer').prepend(button);}button.textContent='审批：'+(approvalModeNames[desktopInfo.approvalMode]||'手动');button.title='设置当前项目的自动审批范围';button.disabled=!!activeApproval;}
async function showApprovalPolicy(){
 if(activeApproval)return toast('请先处理当前审批弹窗');
 try{
  const data=await desktop.approvalPolicy();let commands=[...data.commands];
  openModal('项目审批设置',`<div class="native-status">当前项目：${esc(data.projectRoot||'尚未选择项目文件夹')}</div>${field('审批模式',`<select id="approval-policy-mode"><option value="manual">全部手动确认</option><option value="files">自动批准项目内普通文件修改</option><option value="commands">自动批准已授权的完整命令</option><option value="both">自动批准普通文件修改与已授权命令</option></select>`)}<p class="help">策略仅作用于当前项目。敏感配置始终单独确认，审核 Agent 仍保持只读。命令按完整文本匹配，不使用前缀或通配符。</p><div class="subhead">已授权命令</div><div id="approval-command-list"></div>${field('新增一条完整命令','<textarea id="approval-new-command" placeholder="例如：npm test（可包含换行，整条作为一次授权）"></textarea>')}<button class="btn small" id="approval-add-command">加入列表</button><p class="help">自动执行的命令仍以当前 Windows 用户权限运行；白名单不是系统沙箱，也包含项目脚本的执行权限。保存前请核对命令。</p><details><summary>最近审批记录（当前项目）</summary>${data.recent.map(e=>`<p class="help">${esc(new Date(e.time).toLocaleString())} · ${e.automatic?'自动':'手动'} · ${e.approved?'批准':'拒绝'} · ${e.kind==='write'?esc(e.path):'命令 #'+esc(e.commandHash)}</p>`).join('')||'<p class="help">暂无记录</p>'}</details>`, '<button class="btn" id="approval-reset">恢复手动</button><button class="btn" data-action="close-modal">取消</button><button class="btn primary" id="approval-save">保存策略</button>',true);
  $('#approval-policy-mode').value=data.mode;
  const renderCommands=()=>{$('#approval-command-list').innerHTML=commands.map((c,i)=>`<div class="approval-command"><pre>${esc(c)}</pre><button class="btn small" data-remove-command="${i}">移除</button></div>`).join('')||'<p class="help">尚未授权命令；未匹配的命令仍会弹窗。</p>';$('#approval-command-list').querySelectorAll('[data-remove-command]').forEach(b=>b.onclick=()=>{commands.splice(+b.dataset.removeCommand,1);renderCommands();});};renderCommands();
  $('#approval-add-command').onclick=()=>{const value=$('#approval-new-command').value.replace(/\r\n/g,'\n').trim();if(!value||value.length>8000||commands.length>=40)return toast('请输入完整命令，最多 40 条，每条不超过 8000 字符',true);if(!commands.includes(value))commands.push(value);$('#approval-new-command').value='';renderCommands();};
  const save=async mode=>{try{await desktop.setApprovalPolicy({mode,commands});updateDesktopInfo(await desktop.info());renderApprovalControl();closeModal();toast('当前项目审批策略已保存');}catch(e){toast(e.message,true);}};
  $('#approval-save').onclick=()=>save($('#approval-policy-mode').value);$('#approval-reset').onclick=()=>save('manual');
 }catch(e){toast(e.message,true);}
}
desktop.onApproval(()=>renderApprovalControl());desktop.onApprovalDismiss(()=>queueMicrotask(renderApprovalControl));
desktop.onInfo(()=>renderApprovalControl());desktop.onAutoApproval(()=>renderApprovalControl());
const approvalRenderRun=renderRun;renderRun=function(){approvalRenderRun();renderApprovalControl();};
const approvalDesktopSettings=nativeDesktopSettings;nativeDesktopSettings=function(){approvalDesktopSettings();const b=document.createElement('button');b.className='btn';b.textContent='项目自动审批设置';b.onclick=showApprovalPolicy;$('.modal-body').append(b);};
renderApprovalControl();
