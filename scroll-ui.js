 'use strict';
// 滚动跟随属于用户的阅读状态，流式内容、工具通知和重绘不能主动抢回滚动位置。
const readingPositions=new Map();
let readingChat=null,followLatest=true,newMessagesBelow=0,streamFrame=0;
const pendingStreamUpdates=new Map();
const messageScroller=$('#messages');
messageScroller.tabIndex=0;messageScroller.setAttribute('aria-label','聊天记录，可上下滚动');
const jumpLatest=document.createElement('button');jumpLatest.id='jump-latest';jumpLatest.className='jump-latest';jumpLatest.type='button';jumpLatest.hidden=true;document.querySelector('main').append(jumpLatest);
function readingSnapshot(){
 const top=messageScroller.getBoundingClientRect().top;
 const anchor=Array.from(messageScroller.querySelectorAll('[data-msg]')).find(el=>el.getBoundingClientRect().bottom>top+1);
 return {following:followLatest,top:messageScroller.scrollTop,anchor:anchor?.dataset.msg,offset:anchor?anchor.getBoundingClientRect().top-top:0,newCount:newMessagesBelow};
}
function restoreReading(saved){
 if(!saved)return;
 const node=Array.from(messageScroller.querySelectorAll('[data-msg]')).find(el=>el.dataset.msg===saved.anchor);
 messageScroller.scrollTop=node?messageScroller.scrollTop+node.getBoundingClientRect().top-messageScroller.getBoundingClientRect().top-saved.offset:saved.top;
}
function updateJumpLatest(){
 messageScroller.classList.toggle('reading-paused',!followLatest);
 jumpLatest.hidden=followLatest||!chat();
 jumpLatest.textContent=(jobs.has(state.active)?'↓ 回复生成中 · ':'↓ ')+(newMessagesBelow?newMessagesBelow+' 条新消息 · ':'')+'回到最新消息';
 jumpLatest.setAttribute('aria-label','回到最新消息并继续自动跟随');
 jumpLatest.style.bottom=($('.composer')?.getBoundingClientRect().height||140)+16+'px';
}
scrollBottom=function(force=false){
 if(force===true){followLatest=true;newMessagesBelow=0;}
 if(!followLatest){updateJumpLatest();return;}
 // 流式场景使用即时滚动，避免 smooth 动画追赶每个字造成抖动。
 messageScroller.scrollTop=messageScroller.scrollHeight;newMessagesBelow=0;updateJumpLatest();
};
const readingRenderMessages=renderMessages;
renderMessages=function(scroll=true){
 const next=state.active,changed=readingChat!==next;let saved;
 if(changed){if(readingChat)readingPositions.set(readingChat,readingSnapshot());readingChat=next;saved=readingPositions.get(next);followLatest=saved?.following??true;newMessagesBelow=saved?.newCount||0;}
 else saved=readingSnapshot();
 readingRenderMessages(scroll);
 if(followLatest)scrollBottom();else restoreReading(saved);
 if(readingChat)readingPositions.set(readingChat,readingSnapshot());updateJumpLatest();
};
const readingRenderRun=renderRun;
renderRun=function(){const saved=!followLatest?readingSnapshot():null;readingRenderRun();if(followLatest)scrollBottom();else restoreReading(saved);updateJumpLatest();};
const readingAddMessage=addMessage;
addMessage=function(c,sender,...args){
 if(c.id===state.active){if(sender==='me'){followLatest=true;newMessagesBelow=0;}else if(!followLatest)newMessagesBelow++;}
 const message=readingAddMessage(c,sender,...args);
 if(c.id===state.active)Array.from(messageScroller.querySelectorAll('[data-msg]')).find(el=>el.dataset.msg===message.id)?.classList.add('just-added');
 return message;
};
// 同一动画帧只排版一次，避免每个 token 都重建 Markdown、挤占滚轮响应时间。
updateStream=function(c,m){
 if(c.id!==state.active)return;
 pendingStreamUpdates.set(m.id,{chatId:c.id,message:m});
 if(streamFrame)return;
 streamFrame=requestAnimationFrame(()=>{
  streamFrame=0;const saved=!followLatest?readingSnapshot():null;
  for(const {chatId,message} of pendingStreamUpdates.values()){
   if(chatId!==state.active)continue;
   const row=Array.from(messageScroller.querySelectorAll('[data-msg]')).find(el=>el.dataset.msg===message.id),text=row?.querySelector('.message-text');
   if(text)text.innerHTML=richText(message.text);
  }
  pendingStreamUpdates.clear();
  if(followLatest)scrollBottom();else restoreReading(saved);
  updateJumpLatest();
 });
};
messageScroller.addEventListener('wheel',event=>{if(event.deltaY<0){followLatest=false;updateJumpLatest();}},{passive:true});
messageScroller.addEventListener('keydown',event=>{if(['PageUp','Home','ArrowUp'].includes(event.key)){followLatest=false;updateJumpLatest();}});
messageScroller.addEventListener('pointerdown',event=>{if(event.clientX>=messageScroller.getBoundingClientRect().right-18){followLatest=false;updateJumpLatest();}});
messageScroller.addEventListener('scroll',()=>{
 const distance=Math.max(0,messageScroller.scrollHeight-messageScroller.clientHeight-messageScroller.scrollTop);
 if(distance<=8){followLatest=true;newMessagesBelow=0;}else followLatest=false;
 if(readingChat)readingPositions.set(readingChat,readingSnapshot());updateJumpLatest();
},{passive:true});
jumpLatest.onclick=()=>scrollBottom(true);
// 图片加载、输入框高度变化和窗口缩放：跟随时贴底，阅读时不强行移动。
messageScroller.addEventListener('load',()=>{if(followLatest)scrollBottom();else restoreReading(readingPositions.get(readingChat));},{capture:true});
const readingResize=new ResizeObserver(()=>{if(followLatest)scrollBottom();else updateJumpLatest();});readingResize.observe(messageScroller);readingResize.observe($('.composer'));
renderMessages(false);
