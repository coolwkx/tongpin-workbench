'use strict';
// 受控 Markdown 渲染：只生成白名单标签，原始 HTML 始终按文字显示。
// 不依赖网络资源；代码、路径与消息原文保持不变，流式文本可反复渲染。
(()=>{
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeURL=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
  function inline(source,names,depth=0){
    if(depth>8)return escape(source);
    let out='',i=0;
    while(i<source.length){
      const rest=source.slice(i);
      if(source[i]==='\\'&&/[\\`*{}\[\]()#+\-.!_|>~]/.test(source[i+1]||'')){out+=escape(source[i+1]);i+=2;continue;}
      if(source[i]==='`'){
        const marker=/^`+/.exec(rest)[0],end=source.indexOf(marker,i+marker.length);
        if(end>=0){out+='<code class="md-inline-code">'+escape(source.slice(i+marker.length,end))+'</code>';i=end+marker.length;continue;}
      }
      let matched=false;
      for(const [marker,tag] of [['***','strong'],['___','strong'],['**','strong'],['__','strong'],['~~','del'],['*','em'],['_','em']]){
        if(!rest.startsWith(marker)||marker.includes('_')&&/[\p{L}\p{N}]/u.test(source[i-1]||''))continue;
        const end=source.indexOf(marker,i+marker.length);
        if(end<=i+marker.length)continue;
        const body=inline(source.slice(i+marker.length,end),names,depth+1);
        out+=marker.length===3?'<strong><em>'+body+'</em></strong>':`<${tag}>${body}</${tag}>`;
        i=end+marker.length;matched=true;break;
      }
      if(matched)continue;
      const image=rest.startsWith('!['),start=image?i+1:i;
      if(source[start]==='['){
        const close=source.indexOf('](',start+1);
        if(close>=0){
          let end=close+2,balance=1;
          for(;end<source.length;end++){if(source[end]==='\\'){end++;continue;}if(source[end]==='(')balance++;if(source[end]===')'&&!--balance)break;}
          if(balance===0){
            const label=source.slice(start+1,close),raw=source.slice(close+2,end).trim().replace(/^<(.+)>$/,'$1').replace(/\s+["'][\s\S]*["']$/,'');
            const href=safeURL(raw);
            out+=href?`<a class="md-link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${image?'图片：':''}${inline(label,names,depth+1)}</a>`:inline(label,names,depth+1)+' <span class="md-invalid-link">（链接不可用）</span>';
            i=end+1;continue;
          }
        }
      }
      const auto=/^https?:\/\/[^\s<>"'，。；！？）]+/i.exec(rest);
      if(auto){const raw=auto[0].replace(/[.,;!?)]*$/,'');const href=safeURL(raw);if(href){out+=`<a class="md-link" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(raw)}</a>`;i+=raw.length;continue;}}
      if(source[i]==='@'){
        const name=names.find(n=>source.startsWith(n,i+1)&&!/[\w\u4e00-\u9fff]/.test(source[i+1+n.length]||''));
        if(name){out+='<span class="mention">@'+escape(name)+'</span>';i+=name.length+1;continue;}
      }
      out+=escape(source[i++]);
    }
    return out;
  }
  function cells(line){
    let value=line.trim();if(value.startsWith('|'))value=value.slice(1);if(value.endsWith('|')&&!value.endsWith('\\|'))value=value.slice(0,-1);
    const result=[];let cell='',ticks=0;
    for(let i=0;i<value.length;i++){
      const c=value[i];
      if(c==='\\'&&value[i+1]==='|'){cell+='|';i++;continue;}
      if(c==='`'){const marker=/^`+/.exec(value.slice(i))[0];ticks=ticks===marker.length?0:ticks||marker.length;cell+=marker;i+=marker.length-1;continue;}
      if(c==='|'&&!ticks){result.push(cell.trim());cell='';}else cell+=c;
    }
    result.push(cell.trim());return result;
  }
  const listMatch=line=>/^( *)([-+*]|\d+[.)])\s+(.+)$/.exec(line);
  const fence=line=>/^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  const rule=line=>/^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line);
  function tableAt(lines,i){
    if(i+1>=lines.length||!lines[i].includes('|'))return null;
    const head=cells(lines[i]),separator=cells(lines[i+1]);
    if(head.length!==separator.length||!separator.every(c=>/^:?-{3,}:?$/.test(c)))return null;
    return {head,align:separator.map(c=>c.startsWith(':')&&c.endsWith(':')?'center':c.endsWith(':')?'right':'left')};
  }
  function blocks(lines,names,depth=0){
    if(depth>10)return '<p>'+lines.map(l=>escape(l)).join('<br>')+'</p>';
    let out='',i=0;
    const starts=(index)=>index<lines.length&&(fence(lines[index])||/^ {0,3}#{1,6}\s+/.test(lines[index])||/^\s*>/.test(lines[index])||rule(lines[index])||listMatch(lines[index])||tableAt(lines,index));
    while(i<lines.length){
      const line=lines[i];if(!line.trim()){i++;continue;}
      const f=fence(line);
      if(f){
        const code=[],marker=f[1],lang=f[2].trim();i++;
        while(i<lines.length){const close=fence(lines[i]);if(close&&close[1][0]===marker[0]&&close[1].length>=marker.length&&!close[2].trim()){i++;break;}code.push(lines[i++]);}
        out+=`<pre><span class="code-head">${escape(lang||'code')}</span><button class="copy-code" data-action="copy-code" aria-label="复制代码">复制</button><code>${escape(code.join('\n'))}</code></pre>`;continue;
      }
      if(/^ {4}/.test(line)){const code=[];while(i<lines.length&&(/^ {4}/.test(lines[i])||!lines[i].trim()))code.push(lines[i++].replace(/^ {4}/,''));out+=`<pre><span class="code-head">code</span><button class="copy-code" data-action="copy-code" aria-label="复制代码">复制</button><code>${escape(code.join('\n'))}</code></pre>`;continue;}
      const heading=/^ {0,3}(#{1,6})\s+(.+?)\s*$/.exec(line);
      if(heading){out+=`<h${heading[1].length}>${inline(heading[2].replace(/\s+#+\s*$/,''),names)}</h${heading[1].length}>`;i++;continue;}
      if(i+1<lines.length&&/^ {0,3}(?:={3,}|-{3,})\s*$/.test(lines[i+1])){const level=lines[i+1].trim()[0]==='='?1:2;out+=`<h${level}>${inline(line,names)}</h${level}>`;i+=2;continue;}
      if(rule(line)){out+='<hr>';i++;continue;}
      if(/^\s*>/.test(line)){const quote=[];while(i<lines.length&&/^\s*>/.test(lines[i]))quote.push(lines[i++].replace(/^\s*> ?/,''));out+='<blockquote>'+blocks(quote,names,depth+1)+'</blockquote>';continue;}
      const table=tableAt(lines,i);
      if(table){
        out+='<div class="md-table-wrap"><table><thead><tr>'+table.head.map((c,n)=>`<th class="md-align-${table.align[n]}">${inline(c,names)}</th>`).join('')+'</tr></thead><tbody>';i+=2;
        while(i<lines.length&&lines[i].trim()&&lines[i].includes('|')&&!fence(lines[i])){const row=cells(lines[i++]);out+='<tr>'+table.head.map((_,n)=>`<td class="md-align-${table.align[n]}">${inline(row[n]||'',names)}</td>`).join('')+'</tr>';}
        out+='</tbody></table></div>';continue;
      }
      const first=listMatch(line);
      if(first){
        const indent=first[1].length,ordered=/\d/.test(first[2]),tag=ordered?'ol':'ul';out+='<'+tag+(ordered?' start="'+parseInt(first[2],10)+'"':'')+'>';
        while(i<lines.length){
          const match=listMatch(lines[i]);if(!match||match[1].length!==indent||/\d/.test(match[2])!==ordered)break;
          let body=match[3],task=/^\[([ xX])\]\s+/.exec(body);if(task)body=body.slice(task[0].length);
          const item=[body],contentIndent=indent+match[2].length+1;i++;
          while(i<lines.length){
            const next=listMatch(lines[i]);if(next&&next[1].length<=indent)break;
            if(!lines[i].trim()){if(i+1>=lines.length||lines[i+1].search(/\S/)<contentIndent)break;item.push('');i++;continue;}
            const leading=lines[i].search(/\S/);if(leading<=indent)break;
            item.push(lines[i++].slice(Math.min(contentIndent,leading)));
          }
          out+='<li'+(task?' class="md-task"':'')+'>'+(task?'<input type="checkbox" disabled aria-label="'+(task[1].toLowerCase()==='x'?'已完成':'未完成')+'" '+(task[1].toLowerCase()==='x'?'checked':'')+'>':'')+blocks(item,names,depth+1)+'</li>';
        }
        out+='</'+tag+'>';continue;
      }
      const paragraph=[line];i++;
      while(i<lines.length&&lines[i].trim()&&!starts(i)&&!(i+1<lines.length&&/^ {0,3}(?:={3,}|-{3,})\s*$/.test(lines[i+1])))paragraph.push(lines[i++]);
      out+='<p>'+paragraph.map(l=>inline(l,names)).join('<br>')+'</p>';
    }
    return out;
  }
  richText=function(text){
    const names=[...state.agents.map(a=>a.name),...(agent('codex')?['Codex','GPT(Codex)']:[]),state.settings.name].filter(Boolean).sort((a,b)=>b.length-a.length);
    return blocks(String(text).replace(/\r\n?/g,'\n').split('\n'),names);
  };
})();
