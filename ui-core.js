
'use strict';
/*
 * 同频 · 多 Agent 协作聊天工作台（单文件、无构建、无外部依赖）
 * 使用：双击 HTML → 点击「一键模拟任务」，或在输入框 @ 伙伴。
 * 真实接口：设置 → API 配置填写 Key/Base URL → 通用设置切换 API 模式。
 * 代码导航：状态与持久化 → 渲染 → 协作调度 → API → 弹窗 → 事件绑定。
 * API 结构参考：
 * https://developers.openai.com/api/reference/resources/chat
 * https://platform.claude.com/docs/en/build-with-claude/streaming
 * 注意：API 模式需要联网、可用模型权限以及接口支持浏览器跨域访问。
 */
// 所有应用数据均归属同一版本化 localStorage；运行中的请求、弹窗与草稿独立保存。
const STORE = 'tongpin.agent.workspace.v1';
const $ = s => document.querySelector(s),
  $$ = s => [...document.querySelectorAll(s)];
const uid = () => globalThis.crypto?.randomUUID?.() || ('id' + Date.now().toString(36) + Math.random()
  .toString(36).slice(2));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
} [c]));
const icons = {
  tasks: '<rect x="3" y="5" width="11" height="15" rx="2"/><path d="M7 5V3h4v2M7 10h3M7 14h3M17 8h4M17 12h4M17 16h4"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a5 5 0 0 1 10 0v2H3ZM16 5a3 3 0 0 1 0 6M17 14a4 4 0 0 1 4 4v1h-5"/>',
  radio: '<circle cx="12" cy="12" r="1.3"/><path d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
  sparkles: '<path d="m10 5 2.2 5.8L18 13l-5.8 2.2L10 21l-2.2-5.8L2 13l5.8-2.2L10 5ZM19 2l1.1 2.9L23 6l-2.9 1.1L19 10l-1.1-2.9L15 6l2.9-1.1L19 2Z"/>',

  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  chat: '<path d="M4 4h16v12H9l-5 4V4Z"/><path d="M7 11h.01M12 11h.01M17 11h.01"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11v1a6 6 0 0 0 12 0v-1M12 18v4M9 22h6"/>',
  folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Z"/>',
  settings: '<path d="m12 3 2.2 5 5.5.5-4.2 3.7 1.3 5.5-4.8-2.9-4.8 2.9 1.3-5.5L4.3 8.5 9.8 8 12 3Z"/>',
  members: '<rect x="4" y="4" width="4" height="4" rx="1"/><rect x="10" y="4" width="4" height="4" rx="1"/><rect x="16" y="4" width="4" height="4" rx="1"/><rect x="4" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="16" y="10" width="4" height="4" rx="1"/><rect x="4" y="16" width="4" height="4" rx="1"/><rect x="10" y="16" width="4" height="4" rx="1"/><rect x="16" y="16" width="4" height="4" rx="1"/>',
  bolt: '<path d="m13 2-8 12h6l-1 8 9-13h-6l1-7Z"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M8 9h.01M16 9h.01"/>',
  send: '<path d="m3 3 19 9-19 9 4-9-4-9ZM7 12h15"/>',
  spark: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
  edit: '<path d="m15 4 5 5M4 20l5-1L21 7l-5-5L4 14v6Z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  file: '<path d="M5 2h9l5 5v15H5V2ZM14 2v6h5M8 13h8M8 17h6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>'
};

function icon(n) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">' + (icons[n] || icons.chat) + '</svg>'
}

function hydrate(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon))
}

function defaults() {
  return {
    name: '我',
    avatar: '🧑🏻‍💻',
    fontSize: 14,
    interfaceVersion: 3,
    mode: 'demo',
    autoReply: true,
    sound: false,
    openaiKey: '',
    openaiBase: 'https://api.openai.com/v1',
    anthropicKey: '',
    anthropicBase: 'https://api.anthropic.com/v1',
    defaultModel: 'gpt-4o',
    deepseekKey: '',
    deepseekBase: 'https://api.deepseek.com',
    maxToolRounds: 6,
    maxRounds: 5,
    historyLimit: 20,
    delay: 1.2,
    interAgent: true,
    unmentioned: true
  };
}

function seed() {
  const now = new Date();
  if (now.getHours() < 18 || (now.getHours() === 18 && now.getMinutes() < 23)) now.setDate(now.getDate() - 1);
  const at = (h, m) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
  return {
    version: 1,
    settings: defaults(),
    agents: [{
      id: 'claude',
      name: 'Claude',
      avatar: '✳',
      avatarStyle: 'claude',
      role: '你是技术组长，负责需求拆解、架构设计、代码审核，给开发人员提出明确、可执行的修改意见',
      model: 'claude-3-5-sonnet-20241022',
      provider: 'anthropic',
      temperature: .7,
      tools: {
        code: false,
        files: true,
        web: true
      }
    }, {
      id: 'codex',
      name: 'GPT (Codex)',
      avatar: '⬡',
      avatarStyle: 'codex',
      role: '你是资深前端开发工程师，负责根据需求快速实现代码，根据反馈及时修改',
      model: 'gpt-4o',
      modelLabel: 'GPT-4 Codex',
      provider: 'openai',
      temperature: .7,
      tools: {
        code: true,
        files: true,
        web: false
      }
    }],
    chats: [{
      id: 'team',
      name: '今天争取不加班',
      type: 'group',
      members: ['claude', 'codex'],
      createdAt: at(9, 0),
      updatedAt: at(18, 23),
      goal: '完成首页开发与审核',
      messages: [{
        id: uid(),
        sender: 'me',
        text: 'Claude当组长，Codex写页面。你俩自己对一下，别什么都来问我。',
        time: at(16, 12)
      }, {
        id: uid(),
        sender: 'claude',
        text: 'Codex，首页再改一下。',
        time: at(18, 21)
      }, {
        id: uid(),
        sender: 'codex',
        text: '这是今天第三版了。',
        time: at(18, 22)
      }, {
        id: uid(),
        sender: 'claude',
        text: '这次应该就是最终版。',
        time: at(18, 23)
      }]
    }, {
      id: 'dm-codex',
      name: 'GPT (Codex)',
      type: 'direct',
      members: ['codex'],
      messages: [],
      createdAt: at(8, 4),
      updatedAt: at(8, 4)
    }, {
      id: 'dm-claude',
      name: 'Claude',
      type: 'direct',
      members: ['claude'],
      messages: [],
      createdAt: at(8, 3),
      updatedAt: at(8, 3)
    }, {
      id: 'notes',
      name: '产品备忘录',
      type: 'group',
      members: ['claude', 'codex'],
      messages: [],
      createdAt: at(8, 2),
      updatedAt: at(8, 2)
    }, {
      id: 'weekend',
      name: '周末去哪儿',
      type: 'group',
      members: ['claude', 'codex'],
      messages: [],
      createdAt: at(8, 1),
      updatedAt: at(8, 1)
    }],
    active: 'team',
    drafts: {}
  }
}

function validate(x) {
  if (!x || x.version !== 1 || !Array.isArray(x.agents) || !Array.isArray(x.chats) || !x.settings)
    throw Error('不是有效的同频数据文件（版本 1）');
  const ids = new Set();
  for (const a of x.agents) {
    if (!a || typeof a.id !== 'string' || !a.id || a.id === 'me' || a.id === 'system' || ids.has(a.id) ||
      typeof a.name !== 'string' || !a.name.trim() || a.name.length > 40 || /[\n\r@]/.test(a.name) || typeof a
      .role !== 'string' || typeof a.model !== 'string' || !['openai', 'anthropic', 'deepseek', 'qwen'].includes(a.provider) || !
      safeAvatar(a.avatar)) throw Error('Agent 数据格式不正确');
    ids.add(a.id);
    a.tools = {
      code: false,
      files: false,
      web: false,
      ...a.tools
    };
    a.temperature = clamp(a.temperature, 0, 1, .7)
  }
  const cids = new Set();
  for (const c of x.chats) {
    if (!c || typeof c.id !== 'string' || cids.has(c.id) || typeof c.name !== 'string' || !c.name.trim() || ![
        'group', 'direct'
      ].includes(c.type) || !Array.isArray(c.members) || !Array.isArray(c.messages) || c.members.some(id => !
        ids.has(id)) || (c.type === 'direct' && c.members.length > 1)) throw Error('会话数据格式不正确');
    for(const routeField of ['modelOverrides','codexModelOverrides','claudeModelOverrides'])if (c[routeField] !== undefined) {
      const routes=c[routeField];
      if (!routes || typeof routes !== 'object' || Array.isArray(routes)) throw Error('会话模型配置格式不正确');
      for (const [id, route] of Object.entries(routes)) {
        if (!c.members.includes(id)) { delete routes[id]; continue; }
        if (!route || !['openai','anthropic','deepseek','qwen'].includes(route.provider) || typeof route.model !== 'string' || route.model.length > 200 || /[\r\n\0]/.test(route.model)) throw Error('会话模型配置无效');
      }
    }
    if(c.codexOptions!==undefined){
      if(!c.codexOptions||typeof c.codexOptions!=='object'||Array.isArray(c.codexOptions))throw Error('Codex 选项格式不正确');
      for(const [id,option] of Object.entries(c.codexOptions)){
        if(!c.members.includes(id)){delete c.codexOptions[id];continue;}
        if(!option||!['chat','code'].includes(option.purpose)||!['default','priority'].includes(option.speed)||typeof option.effort!=='string'||option.effort.length>32)throw Error('Codex 用途、强度或速度设置不正确');
      }
    }
    cids.add(c.id);
    const mids = new Set();
    for (const m of c.messages) {
      if (!m || typeof m.id !== 'string' || mids.has(m.id) || typeof m.text !== 'string' || !Number.isFinite(m
          .time) || typeof m.sender !== 'string' || (m.attachments && !Array.isArray(m.attachments)))
        throw Error('消息数据格式不正确');
      mids.add(m.id);
      for (const f of m.attachments || [])
        if (!f || typeof f.name !== 'string' || typeof f.data !== 'string' || !
          /^data:[\w.+/-]*;base64,[a-zA-Z0-9+/=]*$/.test(f.data) || !Number.isFinite(f.size) || f.size < 0)
          throw Error('附件格式不正确');
    }
    c.createdAt = Number(c.createdAt) || Date.now();
    c.updatedAt = Number(c.updatedAt) || c.createdAt;
  }
  x.settings = {
    ...defaults(),
    ...x.settings
  };
  x.settings.name = String(x.settings.name || '我').slice(0, 40);
  if (!safeAvatar(x.settings.avatar)) x.settings.avatar = '🧑🏻‍💻';
  x.settings.mode = x.settings.mode === 'api' ? 'api' : 'demo';
  x.settings.fontSize = clamp(x.settings.fontSize, 12, 28, 14);
  x.settings.maxRounds = clamp(x.settings.maxRounds, 1, 30, 5);
  x.settings.historyLimit = clamp(x.settings.historyLimit, 1, 200, 20);
  x.settings.delay = clamp(x.settings.delay, 0, 10, 1.2);
  for (const key of ['openaiKey', 'openaiBase', 'anthropicKey', 'anthropicBase', 'defaultModel']) x.settings[
    key] = String(x.settings[key] ?? defaults()[key]);
  x.drafts = x.drafts && typeof x.drafts === 'object' ? x.drafts : {};
  if (!cids.has(x.active)) x.active = x.chats[0]?.id || null;
  return x;
}

function clamp(x, min, max, fallback) {
  return Math.min(max, Math.max(min, Number.isFinite(+x) ? +x : fallback))
}

function safeAvatar(x) {
  return typeof x === 'string' && (!x.startsWith('data:') ||
    /^data:image\/(png|jpeg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(x)) && x.length < 1500000
}
let initialError = '',
  state;
try {
  if (window.tongpin?.bootstrap?.error) throw Error(window.tongpin.bootstrap.error);
  const raw = window.tongpin ? JSON.stringify(window.tongpin.bootstrap.state) : localStorage.getItem(STORE);
  state = raw && raw !== 'null' ? validate(JSON.parse(raw)) : seed()
} catch (e) {
  state = seed();
  initialError = '本地数据读取失败：' + e.message + '。当前以临时示例打开，原数据尚未覆盖。'
}
// 仅把旧版 24px 默认字号迁移到常规 14px，保留自定义字号和全部数据。
if ((state.settings.interfaceVersion || 0) < 3) {
  if (state.settings.fontSize === 24) state.settings.fontSize = 14;
  state.settings.interfaceVersion = 3;
}
let persistenceBlocked = !!initialError;

function persist() {
  if (persistenceBlocked) return false;
  try {
    if (window.tongpin) window.tongpin.saveState(state);
    else localStorage.setItem(STORE, JSON.stringify(state));
    return true
  } catch (e) {
    toast('本地存储未成功：空间可能不足，请导出备份并删除较大附件。当前内容仅在内存中。', true);
    return false
  }
}
const agent = id => state.agents.find(a => a.id === id),
  chat = () => state.chats.find(c => c.id === state.active),
  chatBy = id => state.chats.find(c => c.id === id);
const jobs = new Map(),
  draftAttachments = new Map();
let pop = '',
  mentionIndex = 0,
  mentionOptions = [],
  editingAvatar = '',
  modalCleanup = null,
  focusReturn = null,
  voiceRecognition = null,
  loadingFiles = false;

function toast(msg, error = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast' + (error ? ' error' : '');
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.hidden = true, 4500)
}

function brandAvatar(a) {
  const aliases = { '✳': 'claude', '⬡': 'openai' };
  const brand = a.avatar?.startsWith('brand:') ? a.avatar.slice(6) : aliases[a.avatar];
  if (!['claude','openai','qwen','deepseek'].includes(brand)) return null;
  return `<img class="brand-logo" src="assets/brands/${brand}.svg" alt="${brand}">`;
}

function avatarHTML(a, extra = '') {
  if (!a) return '<span class="avatar">?</span>';
  const symbol = brandAvatar(a);
  if (symbol) return `<span class="avatar brand-avatar ${esc(a.avatarStyle || '')} ${extra}">${symbol}</span>`;
  return `<span class="avatar ${esc(a.avatarStyle||'')} ${extra}">${a.avatar?.startsWith('data:image/')?`<img src="${esc(a.avatar)}" alt="${esc(a.name)}">`:esc(a.avatar||'🤖')}</span>`
}

function human() {
  return {
    name: state.settings.name,
    avatar: state.settings.avatar,
    avatarStyle: 'me'
  }
}

// 模型选择按会话和成员分别保存，不改动其他会话的 Agent 默认配置。
function effectiveAgent(c, id, overrides = c?.modelOverrides) {
  const original = agent(id);
  if (!original) return undefined;
  const candidate = arguments.length<3&&c&&original.provider==='anthropic'&&state.settings.anthropicTransport==='claude-code'?c.claudeModelOverrides?.[id]||{provider:'anthropic',model:''}:arguments.length<3&&c&&original.provider==='openai'&&state.settings.openaiTransport==='codex'
    ?c.codexModelOverrides?.[id]||{provider:'openai',model:''}:overrides && Object.hasOwn(overrides, id) ? overrides[id] : null;
  const route = candidate?.provider === original.provider ? candidate : null;
  if (!route) return original;
  const result = {...original, provider:route.provider, model:route.model};
  if (!original.customAvatar && (original.avatar?.startsWith('brand:') || ['✳','⬡','🤖','🟠','🐋'].includes(original.avatar))) {
    const model=route.model;
    const brand=original.provider==='anthropic'&&state.settings.anthropicTransport==='claude-code'?'claude':/^claude/i.test(model)?'claude':/^qwen/i.test(model)?'qwen':/^deepseek/i.test(model)?'deepseek':/^(gpt-|o[134](?:-|$)|codex)/i.test(model)?'openai':route.provider==='anthropic'?'claude':route.provider;
    result.avatar='brand:'+brand;result.avatarStyle='';
  }
  return result;
}
function messageAgent(m) {
  const original=agent(m.sender);
  if (!original) return {name:m.senderName||'已移除的 Agent',avatar:'🤖'};
  if (!m.modelProvider || typeof m.model!=='string') return original;
  return effectiveAgent(null,original.id,{[original.id]:{provider:m.modelProvider,model:m.model}});
}

function chatAvatar(c) {
  if (c.type === 'direct') return avatarHTML(effectiveAgent(c,c.members[0]) || {
    name: c.name, avatar: '🤖'
  });
  const members = [human(), ...c.members.map(id=>effectiveAgent(c,id)).filter(Boolean)].slice(0, 4);
  const tiles = members.map(a => {
    const content = a.avatar?.startsWith('data:image/')
      ? `<img src="${esc(a.avatar)}" alt="">`
      : brandAvatar(a) || esc(a.avatar || '🤖');
    return `<span class="mini">${content}</span>`;
  }).join('');
  return `<span class="avatar group">${tiles}</span>`;
}

function hm(t) {
  return new Date(t).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}

function dayKey(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

function dateText(t, full = false) {
  const d = new Date(t),
    today = new Date(),
    y = new Date(today);
  y.setDate(y.getDate() - 1);
  if (dayKey(t) === dayKey(today)) return full ? '今天' : hm(t);
  if (dayKey(t) === dayKey(y)) return '昨天';
  return full ? d.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }) : `${d.getMonth()+1}-${d.getDate()}`
}

function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const list = [...state.chats].filter(c => !c.archived || q).sort((a, b) => (a.sidebarOrder ?? 999) - (b.sidebarOrder ?? 999) || b.updatedAt - a.updatedAt).filter(c => !q || c.name
    .toLowerCase().includes(q) || c.messages.some(m => m.text.toLowerCase().includes(q) || (m.attachments ||
      []).some(f => f.name.toLowerCase().includes(q))));
  $('#chat-count').textContent = String(state.chats.filter(c=>!c.archived).length).padStart(2, '0');
  $('#chats').innerHTML = list.map(c => {
    const m = c.messages.at(-1),
      who = m?.sender === 'me' ? '' : m?.sender === 'system' ? '系统' : agent(m?.sender)?.name ||
      '已移除的 Agent';
    const preview = m ? (who ? who + '：' : '') + (m.text || ((m.attachments || []).length ? '[附件]' :
      '')) : '还没有消息，开始聊聊吧';
    return `<button class="chat-item ${c.id===state.active?'active':''}" data-action="select-chat" data-id="${esc(c.id)}">${chatAvatar(c)}<div class="chat-meta"><div class="chat-row"><b>${esc(c.name)}</b><time>${m?dateText(m.time):''}</time></div><p>${esc(preview)}</p></div></button>`
  }).join('') || '<div class="no-result">没有找到相关会话</div>'
}
// 先转义文本，再渲染受控的 @ 和代码块；绝不把模型输出作为 HTML 执行。
function richText(text) {
  const parts = String(text).split(/(```[\s\S]*?```)/g);
  return parts.map(part => {
    if (part.startsWith('```')) {
      const body = part.slice(3, -3),
        nl = body.indexOf('\n'),
        lang = nl >= 0 ? body.slice(0, nl) : '',
        code = nl >= 0 ? body.slice(nl + 1) : body;
      return `<pre><span class="code-head">${esc(lang||'code')}</span><button class="copy-code" data-action="copy-code">复制</button><code>${esc(code)}</code></pre>`
    }
    const names = [...state.agents.map(a => a.name), ...(agent('codex') ? ['Codex', 'GPT(Codex)'] : []),
      state.settings.name
    ].sort((a, b) => b.length - a.length);
    let out = '',
      pos = 0;
    while (pos < part.length) {
      if (part[pos] === '@') {
        const name = names.find(n => part.startsWith(n, pos + 1) && !/[\w\u4e00-\u9fff]/.test(part[pos +
          1 + n.length] || ''));
        if (name) {
          out += `<span class="mention">@${esc(name)}</span>`;
          pos += name.length + 1;
          continue
        }
      }
      out += esc(part[pos++])
    }
    return out.replace(/\n/g, '<br>')
  }).join('')
}

function fileHTML(f) {
  const image = /^data:image\/(png|jpeg|webp|gif);base64,/.test(f.data);
  return `${image?`<a href="${esc(f.data)}" download="${esc(f.name)}"><img class="attachment-img" src="${esc(f.data)}" alt="${esc(f.name)}"></a>`:''}<a class="file-card" href="${esc(f.data)}" download="${esc(f.name)}">${icon('file')}<span><b>${esc(f.name)}</b><small>${sizeText(f.size)} · 点击下载</small></span>${icon('download')}</a>`
}

function sizeText(n) {
  return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'
}

function messageHTML(m) {
  if (m.sender === 'system')
    return `<div class="notice ${m.error?'error':''}" data-msg="${esc(m.id)}">${esc(m.text)}<button class="icon-btn" data-action="delete-message" data-id="${esc(m.id)}" title="删除提示" style="width:20px;height:20px;font-size:12px">×</button></div>`;
  const isMe = m.sender === 'me',
    a = isMe ? human() : messageAgent(m);
  return `<article class="msg ${isMe?'human':''}" data-msg="${esc(m.id)}">${avatarHTML(a)}<div class="msg-body">${!isMe?`<div class="sender">${esc(a.name)}</div>`:''}<div class="bubble"><div class="message-text">${richText(m.text)}</div>${(m.attachments||[]).map(fileHTML).join('')}<div class="msg-time">${hm(m.time)}</div></div><button class="msg-delete" data-action="delete-message" data-id="${esc(m.id)}" aria-label="删除消息" title="删除消息">×</button></div></article>`
}

function scrollBottom() {
  const el = $('#messages');
  el.scrollTop = el.scrollHeight
}

function renderMessages(scroll = true) {
  const c = chat();
  $('#header-name').innerHTML = c ?
    `${esc(c.name)}${c.type==='group'?` <span>(${c.members.length+1})</span>`:''}` : '同频 · Agent 工作台';
  $('#input').placeholder = c ? '发送给 ' + c.name : '创建一个会话，开始协作';
  $('#input').disabled = !c;
  $('#send').disabled = !c || loadingFiles;
  const el = $('#messages');
  let last = '';
  el.innerHTML = c?.messages.length ? c.messages.map(m => {
      const date = dayKey(m.time),
        prefix = date !== last ? `<div class="date-divider">${dateText(m.time,true)} ${hm(m.time)}</div>` :
        '';
      last = date;
      return prefix + messageHTML(m)
    }).join('') :
    `<div class="empty">${icon('chat')}<b>${c?'对话从一个想法开始':'让你的 AI 团队就位'}</b><p>${c?'发送一条消息，或 @ 一位伙伴开始协作。':'添加 Agent，创建会话，一起把事情做好。'}</p><button data-action="${c?'demo':'new-chat'}">${c?'试试一键模拟任务':'创建第一个会话'}</button></div>`;
  renderRun();
  if (scroll) requestAnimationFrame(scrollBottom)
}

function renderRun() {
  const job = jobs.get(state.active);
  $('#run-bar').hidden = !job;
  $('#run-label').textContent = job ? `${job.label||'Agent 正在协作'} · ${job.calls} / ${job.max} 轮 · ${Math.floor((Date.now()-(job.startedAt||Date.now()))/1000)} 秒` : '';
  $('#compose-status').textContent = job ? '伙伴正在处理任务，你可以继续发送消息' : '和伙伴一起，把想法变成结果';
  $$('.typing-row').forEach(e => e.remove());
  if (job?.typing) {
    const a = agent(job.typing);
    if (a) {
      const el = document.createElement('article');
      el.className = 'msg typing-row';
      el.innerHTML =
        `${avatarHTML(a)}<div class="msg-body"><div class="sender">${esc(a.name)} 正在输入</div><div class="bubble typing"><i></i><i></i><i></i></div></div>`;
      $('#messages').append(el)
    }
  }
}

function applySettings() {
  $('#rail-profile').innerHTML = avatarHTML(human());
  $(':root').style.setProperty('--font', state.settings.fontSize + 'px');
  $('#mode-label').textContent = state.settings.mode === 'demo' ? '模拟协作' : 'API 协作';
  $('#foot-mode').textContent = state.settings.mode === 'demo' ? '本地模拟模式 · 数据保存在此设备' : 'API 模式 · 数据保存在此设备'
}

function render() {
  applySettings();
  renderList();
  renderMessages()
}

function selectChat(id) {
  if (!chatBy(id)) return;
  saveDraft();
  state.active = id;
  persist();
  closePop();
  $('#input').value = state.drafts[id] || '';
  resizeInput();
  render();
  renderDrafts();
  $('#input').focus()
}

function saveDraft() {
  if (state.active) state.drafts[state.active] = $('#input').value;
  persist()
}

function addMessage(c, sender, text, attachments = [], extra = {}) {
  const m = {
    id: uid(),
    sender,
    senderName: agent(sender)?.name || '',
    text,
    time: Date.now(),
    ...extra
  };
  if (attachments.length) m.attachments = attachments;
  c.messages.push(m);
  c.updatedAt = m.time;
  persist();
  renderList();
  if (c.id === state.active) renderMessages();
  if (sender !== 'me' && sender !== 'system') playSound();
  return m
}

function resizeInput() {
  const el = $('#input');
  el.style.height = 'auto';
  el.style.height = Math.min(150, Math.max(54, el.scrollHeight)) + 'px'
}

function renderDrafts() {
  const fs = draftAttachments.get(state.active) || [];
  $('#draft-files').innerHTML = fs.map((f, i) =>
    `<span class="draft-chip">${/^data:image\/(png|jpeg|webp|gif);base64,/.test(f.data)?`<img class="draft-thumb" src="${esc(f.data)}" alt="图片预览">`:""}<span>📎 ${esc(f.name)}</span><button data-action="remove-file" data-index="${i}" title="移除附件">×</button></span>`
  ).join('');
  $('#send').disabled = !chat() || loadingFiles
}

function send() {
  const c = chat(),
    el = $('#input'),
    text = el.value.trim(),
    fs = draftAttachments.get(state.active) || [];
  if (!c || loadingFiles || (!text && !fs.length)) return;
  stopJob(c.id, false);
  addMessage(c, 'me', text, fs);
  if (text) c.goal = text;
  el.value = '';
  delete state.drafts[c.id];
  draftAttachments.delete(c.id);
  persist();
  resizeInput();
  renderDrafts();
  closePop();
  if (state.settings.autoReply) startTask(c, text);
  el.focus()
}
// 有界协作队列：每次模型回复计一轮；新的人类消息会取消旧任务，防止上下文竞争。
function mentionAgents(c, text, explicit = true) {
  return c.members.map(agent).filter(Boolean).filter(a => {
    const names = [a.name, ...(a.id === 'codex' ? ['Codex', 'GPT(Codex)'] : [])];
    return names.some(n => {
      let index = -1;
      while ((index = text.toLowerCase().indexOf((explicit ? '@' : '') + n.toLowerCase(), index +
          1)) >= 0) {
        const end = index + n.length + (explicit ? 1 : 0);
        if (!/[\w\u4e00-\u9fff]/.test(text[end] || '') || (!explicit && /[，,：:\s当写做负责请帮给]/.test(text[
            end] || ''))) return true
      }
      return false
    })
  })
}

function startTask(c, text, force = false) {
  const agents = c.members.map(agent).filter(Boolean);
  if (!agents.length) {
    toast('请先添加会话成员');
    return
  }
  let targets;
  if (c.type === 'direct') targets = agents;
  else {
    targets = mentionAgents(c, text);
    if (!targets.length) targets = mentionAgents(c, text, false);
    if (!targets.length && (force || state.settings.unmentioned)) targets = state.settings.mode === 'demo' ? [
      agents[0]
    ] : agents
  }
  if(c.type==='group'&&c.taskEnabled)targets=agents;
  if (!targets?.length) return;
  const max = state.settings.mode === 'demo' ? Math.min(3, state.settings.maxRounds) : state.settings
    .maxRounds;
  const job = {
    id: uid(),
    startedAt: Date.now(),
    controller: new AbortController(),
    calls: 0,
    max,
    typing: null,
    label: '正在拆解需求',
    demo: state.settings.mode === 'demo',
    demoFlow: force,
    ids: c.members.slice(),
    modelOverrides: JSON.parse(JSON.stringify({...c.modelOverrides,...(state.settings.openaiTransport==='codex'?c.codexModelOverrides:{}),...(state.settings.anthropicTransport==='claude-code'?c.claudeModelOverrides:{})})),
    config: {
      ...state.settings,
      codexOptions: JSON.parse(JSON.stringify(Object.fromEntries(c.members.map(id=>[id,{purpose:c.type==='direct'?'chat':'code',...(c.codexOptions?.[id]||{})}]))))
    }
  };
  jobs.set(c.id, job);
  renderRun();
  runTask(c, targets.map(a => a.id), job).catch(e => {
    if (e.name !== 'AbortError') addMessage(c, 'system', e.message || '协作运行失败', [], {
      error: true
    })
  }).finally(() => {
    if (jobs.get(c.id) === job) {
      jobs.delete(c.id);
      if (c.id === state.active) renderMessages(false)
    }
  })
}

function alive(c, job) {
  return !job.controller.signal.aborted && jobs.get(c.id) === job && !!chatBy(c.id)
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('已停止', 'AbortError'));
    const done = () => {
        signal.removeEventListener('abort', abort);
        resolve()
      },
      timer = setTimeout(done, ms);

    function abort() {
      clearTimeout(timer);
      reject(new DOMException('已停止', 'AbortError'))
    }
    signal.addEventListener('abort', abort, {
      once: true
    })
  })
}
async function runTask(c, queue, job) {
  while (queue.length && job.calls < job.max && alive(c, job)) {
    const id = queue.shift(),
      a = effectiveAgent(c,id,job.modelOverrides);
    if (!a || !c.members.includes(id)) continue;
    job.calls++;
    job.typing = id;
    job.label = !job.demo&&c.type==='direct'?'正在连接模型':job.calls === 1 ? '正在拆解需求' : job.calls === 2 ? '正在开发与交付' : '正在审核与定稿';
    if (c.id === state.active) {
      renderRun();
      scrollBottom()
    }
    const wait = job.demo ? (job.calls === 1 ? 1000 + Math.random() * 500 : 1000 + Math.random() * 1000) :
      job.calls > 1 ? 1000 : 0;
    await sleep(job.demo?Math.max(wait,job.config.delay*1000):job.calls>1?Math.max(1000,job.config.delay*1000):0,job.controller.signal);
    let text;
    if (job.demo) {
      text = simulate(c, a, job);
      job.typing = null;
      const m = addMessage(c, id, '', [], {model:a.model,modelProvider:a.provider});
      await typeText(c, m, text, job);
      desktop.recordDemo({id:uid(),agentId:a.id,agentName:a.name,chatId:c.id,provider:a.provider,model:a.model,prompt:c.goal||'',reply:text}).catch(()=>{});
    } else {
      text = await apiReply(c, a, job)
    }
    if (!alive(c, job)) return;
    job.typing = null;
    persist();
    if (/任务完成/.test(text)) break;
    if (job.config.interAgent) {
      const next = mentionAgents(c, text).filter(a => a.id !== id);
      queue = [...next.map(a => a.id), ...queue].filter((id, i, all) => all.indexOf(id) === i)
    } else queue = [];
    if (c.id === state.active) renderRun();
  }
  if (alive(c, job) && job.calls >= job.max && queue.length) addMessage(c, 'system', '已达到最大协作轮次，请人工确认');
}

function simulate(c, a, job) {
  const peers = c.members.map(agent).filter(x => x && x.id !== a.id),
    peer = peers[0],
    lead = /组长|审核|架构|负责人|lead/i.test(a.role),
    lastHuman = [...c.messages].reverse().find(m => m.sender === 'me')?.text || '当前任务';
  const summary = lastHuman.replace(/@[^\s，。,:：]+/g, '').slice(0, 95);
  if (c.type === 'direct' || !peer || !job.config.interAgent)
    return `收到，我会以${a.name}的角色处理。\n\n${lead?'我先梳理需求、明确验收项，再检查实现与边界情况。':'我会先完成可运行的实现，再检查交互、异常状态和持久化。'}\n当前目标：${summary||'整理本次任务'}\n\n这是离线演示回复；切换到 API 模式后可生成真实结果。任务完成。`;
  if (job.calls === 1) return lead ?
    `收到，我来负责拆解和验收。\n\n本次目标：${summary||'完成一个清晰、可用的页面'}\n1. 先完成主流程与页面布局。\n2. 补齐空状态、交互反馈和数据保存。\n3. 交付前检查边界条件。\n\n@${peer.name} 请按这些验收点实现，完成后同步结果，我来审核。` :
    `收到，我来实现。\n\n已把需求拆成界面、交互和数据三个部分，优先打通核心流程。\n\n@${peer.name} 请确认验收标准，我会据此补齐边界情况并完成定稿。`;
  if (job.calls === 2) return lead ?
    `我已检查实现思路。请补充两处：\n1. 空数据时提供下一步入口。\n2. 操作失败时保留输入，并给出明确提示。\n\n@${peer.name} 按这两点完成修改后即可交付。` :
    `第一版已完成，按验收项补齐了布局、输入交互和数据保存。\n\n\`\`\`javascript\n// 演示代码：保存当前工作区\nfunction saveWorkspace(data) {\n  localStorage.setItem('workspace', JSON.stringify(data));\n}\n\`\`\`\n\n空状态、异常提示也已处理。@${peer.name} 请审核这版，确认后定稿。`;
  return lead ? '审核通过。需求和交互已逐项核对，修改建议已落实，可以作为本轮定稿交付。\n\n任务完成。\n（以上为离线模拟协作记录）' :
    '已按审核意见完成修改，补齐空状态和异常反馈，本轮结果已定稿。\n\n任务完成。\n（以上为离线模拟协作记录）';
}
async function typeText(c, m, text, job) {
  for (let i = 0; i < text.length; i += 5) {
    if (!alive(c, job)) return;
    m.text = text.slice(0, i + 5);
    updateStream(c, m);
    await sleep(14, job.controller.signal)
  }
  persist();
  renderList()
}

function updateStream(c, m) {
  if (c.id !== state.active) return;
  const el = $$('[data-msg]').find(el => el.dataset.msg === m.id);
  if (el) {
    const text = el.querySelector('.message-text');
    if (text) text.innerHTML = richText(m.text)
  }
  scrollBottom()
}

function stopJob(id = state.active, notify = true) {
  const job = jobs.get(id);
  if (!job) return;
  job.controller.abort();
  jobs.delete(id);
  persist();
  if (id === state.active) renderMessages(false);
  if (notify) toast('协作已停止，已生成的内容已保留')
}
// 工具开关是扩展点，当前不会在浏览器自动执行模型返回的代码。
const toolAdapters = {
  code: null,
  files: null,
  web: null
};
window.AgentWorkspaceTools = toolAdapters;

function systemPrompt(c, a) {
  return `${a.role}\n\n你在一个 IM 多 Agent 工作台中。你的名称：${a.name}。\n群内成员：${state.settings.name}（人类）、${c.members.map(id=>agent(id)?.name).filter(Boolean).join('、')}。\n当前目标：${c.goal||'回应用户并协作完成目标'}\n可用工具：${Object.entries(a.tools||{}).filter(([k,v])=>v&&typeof toolAdapters[k]==='function').map(([k])=>k).join('、')||'无；不可声称已经执行工具或完成未经验证的操作'}。\n如需另一个 Agent 接力，请使用精确的 @成员名称，并给出明确任务。不要 @ 自己。没有下一步时不要提及其他 Agent。结果最终完成时回复“任务完成”。当前运行最多 ${state.settings.maxRounds} 轮，请保持简洁、避免循环。\n附件可读取图片内容，其他文件仅提供元数据，不可声称读过未提供的文件内容。`
}
// API 适配层：OpenAI Chat Completions / Anthropic Messages，支持 SSE 与非流式代理。
function apiURL(base, endpoint) {
  let u;
  try {
    u = new URL(base)
  } catch {
    throw Error('API Base URL 无效，请在设置中填写完整 https 地址')
  }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.search || u.hash)
    throw Error('API Base URL 仅支持无查询参数的 HTTP(S) 地址');
  let p = u.pathname.replace(/\/+$/, '');
  if (p.endsWith('/' + endpoint)) return u.origin + p;
  if (!p) p = '/v1';
  return u.origin + p + '/' + endpoint
}

function historyFor(c, a) {
  return c.messages.filter(m => m.sender !== 'system' && (m.text || (m.attachments || []).length)).slice(-
    state.settings.historyLimit).map(m => ({
    role: m.sender === a.id ? 'assistant' : 'user',
    text: `[${m.sender==='me'?state.settings.name:agent(m.sender)?.name||m.senderName||'其他成员'}] ${m.text}`,
    attachments: m.attachments || []
  }))
}
async function apiReply(c, a, job) {
  if (window.tongpin) return desktopApiReply(c, a, job);
  const anth = a.provider === 'anthropic',
    cfg = job.config,
    key = anth ? cfg.anthropicKey : cfg.openaiKey;
  if (!key) throw Error(`${anth?'Anthropic':'OpenAI'} API Key 未填写，请打开设置 → API 配置`);
  const history = historyFor(c, a),
    model = a.model || cfg.defaultModel,
    headers = {
      'Content-Type': 'application/json'
    },
    system = systemPrompt(c, a);
  let body;
  if (anth) {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    headers['anthropic-dangerous-direct-browser-access'] = 'true';
    const messages = [];
    for (const item of history) {
      const content = [{
        type: 'text',
        text: item.text + (item.attachments.length ? '\n附件：' + item.attachments.map(f =>
          `${f.name} (${sizeText(f.size)})`).join('、') : '')
      }];
      for (const f of item.attachments) {
        const match = f.data.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
        if (match) content.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: match[1],
            data: match[2]
          }
        })
      }
      const last = messages.at(-1);
      if (last?.role === item.role) last.content.push(...content);
      else messages.push({
        role: item.role,
        content
      })
    }
    if (messages[0]?.role === 'assistant') messages.unshift({
      role: 'user',
      content: [{
        type: 'text',
        text: c.goal || '继续当前协作任务'
      }]
    });
    body = {
      model,
      max_tokens: 4096,
      temperature: a.temperature,
      system,
      messages,
      stream: true
    }
  } else {
    headers.Authorization = 'Bearer ' + key;
    body = {
      model,
      temperature: a.temperature,
      messages: [{
        role: 'system',
        content: system
      }, ...history.map(item => {
        const images = item.attachments.filter(f => /^data:image\/(png|jpeg|webp|gif);base64,/.test(
          f.data));
        const text = item.text + (item.attachments.length ? '\n附件：' + item.attachments.map(f =>
          `${f.name} (${sizeText(f.size)})`).join('、') : '');
        return {
          role: item.role,
          content: images.length && item.role === 'user' ? [{
            type: 'text',
            text
          }, ...images.map(f => ({
            type: 'image_url',
            image_url: {
              url: f.data
            }
          }))] : text
        }
      })],
      stream: true
    }
  }
  const url = apiURL(anth ? cfg.anthropicBase : cfg.openaiBase, anth ? 'messages' : 'chat/completions');
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    job.controller.abort()
  }, 120000);
  let m;
  try {
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: job.controller.signal
      })
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw Error('网络请求失败。请检查网络与 Base URL；本地 HTML 的跨域请求需要接口允许 CORS。')
    }
    if (!response.ok) {
      let detail = '';
      try {
        const data = await response.json();
        detail = data.error?.message || data.message || ''
      } catch {}
      const errors = {
        401: 'API Key 无效或已过期',
        403: '接口拒绝访问，请检查权限或浏览器跨域支持',
        404: '模型或接口地址不存在，请核对 Agent 的模型 ID 和 Base URL',
        429: '请求被限流或额度不足，请稍后重试'
      };
      throw Error(
        `${errors[response.status]||'API 请求失败'}（${response.status}）${detail?': '+detail.slice(0,240):''}`)
    }
    if (!alive(c, job)) throw new DOMException('已停止', 'AbortError');
    job.typing = null;
    m = addMessage(c, a.id, '');
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
      const data = await response.json();
      if (data.error) throw Error(data.error.message || 'API 返回错误');
      m.text = anth ? (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('') : data
        .choices?.[0]?.message?.content || '';
      if (typeof m.text !== 'string') m.text = JSON.stringify(m.text);
      updateStream(c, m)
    } else {
      if (!response.body) throw Error('当前浏览器不支持流式响应');
      const reader = response.body.getReader(),
        decoder = new TextDecoder();
      let buffer = '';

      function event(block) {
        const raw = block.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart())
          .join('\n');
        if (!raw || raw === '[DONE]') return;
        let data;
        try {
          data = JSON.parse(raw)
        } catch {
          throw Error('无法解析接口流式响应，请检查代理是否兼容 SSE')
        }
        if (data.error) throw Error(data.error.message || '流式输出中断');
        const delta = anth ? data.delta?.text : data.choices?.[0]?.delta?.content;
        if (typeof delta === 'string') {
          m.text += delta;
          updateStream(c, m)
        }
      }
      try {
        while (true) {
          const {
            value,
            done
          } = await reader.read();
          buffer += decoder.decode(value || new Uint8Array(), {
            stream: !done
          });
          buffer = buffer.replace(/\r\n/g, '\n');
          let boundary;
          while ((boundary = buffer.indexOf('\n\n')) >= 0) {
            event(buffer.slice(0, boundary));
            buffer = buffer.slice(boundary + 2)
          }
          if (done) {
            if (buffer.trim()) event(buffer);
            break
          }
        }
      } finally {
        reader.releaseLock()
      }
    }
    if (!m.text.trim()) throw Error('接口未返回文本，请确认所选模型支持文本聊天');
    persist();
    renderList();
    return m.text
  } catch (e) {
    if (m && !m.text) {
      c.messages = c.messages.filter(x => x.id !== m.id);
      if (c.id === state.active) renderMessages(false)
    }
    if (timedOut) throw Error('请求超时（120 秒），已停止本轮协作，请检查网络后重试');
    throw e
  } finally {
    clearTimeout(timer);
    persist()
  }
}
// 居中弹窗：支持点击遮罩、Esc、键盘焦点约束，关闭时恢复触发按钮焦点。
function openModal(title, content, footer = '', wide = false) {
  closeModal();
  focusReturn = document.activeElement;
  $('#modal-root').innerHTML =
    `<div class="modal-backdrop"><section class="modal ${wide?'wide':''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-header"><h2>${esc(title)}</h2><button class="icon-btn" data-action="close-modal" data-icon="close" aria-label="关闭"></button></div><div class="modal-body">${content}</div>${footer?`<div class="modal-footer">${footer}</div>`:''}</section></div>`;
  hydrate($('#modal-root'));
  const first = $('#modal-root input:not([type=checkbox]),#modal-root textarea,#modal-root button');
  first?.focus()
}

function closeModal() {
  if (modalCleanup) {
    modalCleanup();
    modalCleanup = null
  }
  $('#modal-root').innerHTML = '';
  focusReturn?.focus?.();
  focusReturn = null
}

function confirmModal(title, text, onYes, danger = true) {
  openModal(title, `<div class="confirm-text">${esc(text)}</div>`,
    `<button class="btn" id="confirm-cancel">取消</button><button class="btn ${danger?'danger':'primary'}" id="confirm-ok">${danger?'确认删除':'确认'}</button>`
  );
  $('#confirm-cancel').onclick = closeModal;
  $('#confirm-ok').onclick = () => {
    closeModal();
    onYes()
  }
}

function field(label, control, help = '') {
  return `<div class="field"><label>${label}</label>${control}${help?`<small>${help}</small>`:''}</div>`
}

function toggle(id, label, checked) {
  return `<label class="toggle-row"><span>${label}</span><input id="${id}" class="toggle" type="checkbox" ${checked?'checked':''}></label>`
}
const emojiSet = ['🧑🏻‍💻', '🤖', '🦊', '🐼', '🦉', '🧠', '🚀', '🎨', '✳', '⬡', '😊', '👩🏻‍💻', '🌱', '🔬', '✅', '👍', '🎉',
  '✨', '👀', '💡', '🔥', '❤️', '🙏', '😂', '🤝', '☕', '🛠️', '📝'
];

function avatarPicker(value) {
  return `<div class="avatar-picker"><span id="avatar-preview">${avatarHTML({name:'头像',avatar:value})}</span>${emojiSet.slice(0,10).map(e=>`<button data-action="pick-avatar" data-emoji="${esc(e)}" title="选择 ${esc(e)}">${e}</button>`).join('')}<button class="btn small" data-action="upload-avatar" style="width:auto;font-size:11px">上传图片</button></div>`
}

function updateAvatar(value) {
  editingAvatar = value;
  $('#avatar-preview').innerHTML = avatarHTML({
    name: '头像',
    avatar: value
  })
}

function editAgent(id) {
  const a = agent(id),
    isEdit = !!a;
  editingAvatar = a?.avatar || '🤖';
  const models = [
    ['gpt-4o', 'GPT-4o'],
    ['deepseek-flash', 'DeepSeek Flash'],
    ['deepseek-v4-pro', 'DeepSeek V4 Pro'],
    ['qwen-plus', '千问 Qwen Plus'],
    ['qwen3.8-max', '千问 Qwen3.8 Max'],
    ['claude-3-5-sonnet-20241022', 'Claude 3.5 Sonnet'],
    ['codex-label', 'GPT-4 Codex'],
    ['custom', '自定义模型']
  ];
  const current = a?.modelLabel === 'GPT-4 Codex' ? 'codex-label' : a ? (models.some(([v]) => v === a.model) ? a.model : 'custom') : (models.some(([v]) => v === state.settings.defaultModel) ? state.settings.defaultModel : 'custom');
  openModal(isEdit ? '编辑 Agent' : '创建 Agent',
    `<form id="agent-form">${field('头像',avatarPicker(editingAvatar))}${field('Agent 名称',`<input id="agent-name" maxlength="40" required value="${esc(a?.name||'')}" placeholder="例如 Claude、GPT (Codex)">`)}${field('角色设定 / 系统提示词',`<textarea id="agent-role" required placeholder="定义身份、能力与协作规则">${esc(a?.role||'')}</textarea>`)}${field('模型',`<select id="agent-model">${models.map(([v,n])=>`<option value="${v}" ${v===current?'selected':''}>${n}</option>`).join('')}</select>`)}<div id="custom-model-fields" ${['custom','codex-label'].includes(current)?'':'hidden'}>${field('实际 API 模型 ID',`<input id="custom-model" value="${esc(a?.model||state.settings.defaultModel)}" placeholder="填写账号可访问的准确模型 ID">`,'GPT-4 Codex 为角色标签，API 以此处实际模型 ID 为准。历史模型可能需要改为你可访问的版本。')}${field('接口提供方',`<select id="agent-provider"><option value="openai">OpenAI 兼容接口</option><option value="anthropic" ${a?.provider==='anthropic'?'selected':''}>Anthropic</option><option value="deepseek" ${a?.provider==='deepseek'?'selected':''}>DeepSeek</option><option value="qwen" ${a?.provider==='qwen'?'selected':''}>千问</option></select>`)}</div><div class="subhead">工具能力 · 桌面后端</div>${toggle('tool-code','代码执行',a?.tools?.code)}${toggle('tool-files','文件读写',a?.tools?.files)}${toggle('tool-web','网页浏览',a?.tools?.web)}<div class="help">选择项目文件夹后，文件读写和命令执行即可使用。写入文件、执行命令前会展示内容等待你确认。网页浏览可直接读取公开网页。</div>${field('温度 <span id="temp-value">'+(a?.temperature??.7)+'</span>',`<input type="range" id="agent-temp" min="0" max="1" step="0.1" value="${a?.temperature??.7}">`)}</form>`,
    `<button class="btn" data-action="agents">返回列表</button><button class="btn primary" id="save-agent">保存 Agent</button>`
  );
  $('#agent-model').onchange = e => $('#custom-model-fields').hidden = !['custom', 'codex-label'].includes(e
    .target.value);
  $('#agent-temp').oninput = e => $('#temp-value').textContent = e.target.value;
  $('#save-agent').onclick = () => {
    const name = $('#agent-name').value.trim(),
      role = $('#agent-role').value.trim(),
      chosen = $('#agent-model').value;
    if (!name || !role) return toast('请填写 Agent 名称和角色设定', true);
    if (/[@\n\r]/.test(name)) return toast('名称不能含 @ 或换行符', true);
    if (state.agents.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return toast(
      'Agent 名称不能重复', true);
    const custom = ['custom', 'codex-label'].includes(chosen),
      model = custom ? $('#custom-model').value.trim() : chosen;
    // 模型允许暂不选择，创建聊天后由输入区的模型选择器指定。
    const data = {
      id: a?.id || uid(),
      name,
      role,
      avatar: editingAvatar,
      avatarStyle: editingAvatar === '✳' ? 'claude' : editingAvatar === '⬡' ? 'codex' : '',
      model,
      modelLabel: chosen === 'codex-label' ? 'GPT-4 Codex' : '',
      provider: custom ? $('#agent-provider').value : chosen.startsWith('claude') ? 'anthropic' : chosen.startsWith('deepseek') ? 'deepseek' : chosen.startsWith('qwen') ? 'qwen' : 'openai',
      temperature: +$('#agent-temp').value,
      tools: {
        code: $('#tool-code').checked,
        files: $('#tool-files').checked,
        web: $('#tool-web').checked
      }
    };
    if (a) state.agents[state.agents.indexOf(a)] = data;
    else state.agents.push(data);
    persist();
    closeModal();
    render();
    toast('Agent 已保存')
  };
  $('#agent-form').onsubmit = e => {
    e.preventDefault();
    $('#save-agent').click()
  }
}

function manageAgents() {
  openModal('Agent 管理',
    `<div class="status-note">你的 AI 伙伴 · ${state.agents.length} 位<br>为每个 Agent 设置独立角色与模型，让分工更清晰。</div><div style="margin-top:18px">${state.agents.map(a=>`<div class="agent-card">${avatarHTML(a)}<div class="info"><b>${esc(a.name)}</b><p>${esc(a.role)}</p></div><button class="icon-btn" data-action="edit-agent" data-id="${esc(a.id)}" title="编辑 Agent" data-icon="edit"></button><button class="icon-btn" data-action="delete-agent" data-id="${esc(a.id)}" title="删除 Agent" data-icon="trash"></button></div>`).join('')||'<p class="help">还没有 Agent，添加第一位伙伴吧。</p>'}</div>`,
    `<button class="btn primary" data-action="add-agent">+ 添加 Agent</button>`)
}

function deleteAgent(id) {
  const a = agent(id);
  if (!a) return;
  confirmModal('删除 Agent', `确认删除 ${a.name}？相关单聊将删除，群聊中该成员将移除，历史群消息会保留。`, () => {
    for (const c of state.chats.filter(c => c.members.includes(id))) stopJob(c.id, false);
    state.agents = state.agents.filter(x => x.id !== id);
    state.chats = state.chats.filter(c => !(c.type === 'direct' && c.members.includes(id)));
    state.chats.forEach(c => c.members = c.members.filter(x => x !== id));
    if (!chat()) state.active = state.chats[0]?.id || null;
    persist();
    $('#input').value = state.drafts[state.active] || '';
    render();
    renderDrafts();
    manageAgents();
    toast('Agent 已删除')
  })
}

function newChat() {
  openModal('创建会话',
    `${field('会话类型','<select id="chat-type"><option value="group">群聊 · 多 Agent 协作</option><option value="direct">单聊 · 一对一交流</option></select>')}${field('会话名称','<input id="chat-name" maxlength="60" placeholder="给这段协作起个名字">')}<div class="subhead">选择 AI 伙伴（人类用户默认加入）</div><div id="member-choices">${memberChoices([])}</div>`,
    `<button class="btn" data-action="close-modal">取消</button><button class="btn primary" id="create-chat">创建会话</button>`
  );
  $('#chat-type').onchange = () => {
    const direct = $('#chat-type').value === 'direct';
    $$('#member-choices input').forEach(el => {
      el.type = direct ? 'radio' : 'checkbox';
      el.name = direct ? 'single-agent' : 'members';
      el.checked = false
    })
  };
  $('#create-chat').onclick = () => {
    const ids = $$('#member-choices input:checked').map(el => el.value),
      type = $('#chat-type').value;
    if (!ids.length) return toast('请选择至少一位 Agent', true);
    if (type === 'direct' && ids.length !== 1) return toast('单聊只能选择一位 Agent', true);
    const name = $('#chat-name').value.trim() || (type === 'direct' ? agent(ids[0]).name : '新的协作群');
    const c = {
      id: uid(),
      name,
      type,
      members: ids,
      messages: [],
      goal: '',
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.chats.push(c);
    closeModal();
    selectChat(c.id);
    toast('会话已创建')
  }
}

function memberChoices(selected, exclude = []) {
  return state.agents.filter(a => !exclude.includes(a.id)).map(a =>
    `<label class="member-choice">${avatarHTML(a)}<b>${esc(a.name)}</b><input type="checkbox" value="${esc(a.id)}" ${selected.includes(a.id)?'checked':''}></label>`
  ).join('') || '<p class="help">暂无可选 Agent，请先添加伙伴。</p>'
}

function members() {
  const c = chat();
  if (!c) return toast('请先创建会话');
  openModal(c.type === 'group' ? '群聊详情' : '会话详情',
    `${field('会话名称',`<input id="rename-chat" maxlength="60" value="${esc(c.name)}">`)}${c.type==='group'?field('当前协作目标',`<textarea id="group-goal" placeholder="可选，API 调用时自动注入">${esc(c.goal||'')}</textarea>`):''}<div class="subhead">成员 · ${c.members.length+1}</div><div class="agent-card">${avatarHTML(human())}<div class="info"><b>${esc(state.settings.name)}</b><span class="pill">当前使用者</span></div></div>${c.members.map(id=>agent(id)).filter(Boolean).map(a=>`<div class="agent-card">${avatarHTML(a)}<div class="info"><b>${esc(a.name)}</b><p>${esc(a.modelLabel||a.model)}</p></div>${c.type==='group'?`<button class="btn small danger" data-action="remove-member" data-id="${esc(a.id)}">移除</button>`:''}</div>`).join('')}${c.type==='group'?'<button class="btn small" data-action="add-members">+ 添加成员</button>':''}<div class="danger-zone"><button class="btn danger small" data-action="clear-messages">清空消息</button> <button class="btn danger small" data-action="delete-chat">删除会话</button></div>`,
    `<button class="btn" data-action="close-modal">关闭</button><button class="btn primary" id="save-chat">保存修改</button>`
  );
  $('#save-chat').onclick = () => {
    const name = $('#rename-chat').value.trim();
    if (!name) return toast('会话名称不能为空', true);
    c.name = name;
    if ($('#group-goal')) c.goal = $('#group-goal').value.trim();
    persist();
    closeModal();
    render();
    toast('会话已更新')
  }
}

function addMembers() {
  const c = chat();
  if (!c) return;
  openModal('添加群成员', memberChoices([], c.members),
    '<button class="btn" data-action="members">返回</button><button class="btn primary" id="save-members">添加成员</button>'
  );
  $('#save-members').onclick = () => {
    const ids = $$('#modal-root input:checked').map(el => el.value);
    if (!ids.length) return toast('请选择 Agent');
    stopJob(c.id, false);
    c.members = [...new Set([...c.members, ...ids])];
    persist();
    render();
    members();
    toast('成员已加入')
  }
}

function settings(tab = 'general') {
  const s = state.settings;
  let body = '';
  if (tab === 'general') body =
    `${field('你的昵称',`<input id="set-name" maxlength="40" value="${esc(s.name)}">`)}${field('你的头像',avatarPicker(s.avatar))}${field('消息字号 <span id="font-value">'+s.fontSize+' px</span>',`<input id="set-font" type="range" min="12" max="28" value="${s.fontSize}">`)}${field('协作模式',`<select id="set-mode"><option value="demo" ${s.mode==='demo'?'selected':''}>模拟模式 · 无需 API Key</option><option value="api" ${s.mode==='api'?'selected':''}>真实 API 模式</option></select>`)}${toggle('set-auto','AI 自动回复',s.autoReply)}${toggle('set-sound','消息提示音',s.sound)}`;
  if (tab === 'api') body =
    `<div class="status-note" style="margin-bottom:18px">密钥仅保存在当前浏览器 localStorage。导出默认不含密钥；使用可信设备，直连 API 需要服务端允许跨域。</div>${field('OpenAI API Key',`<input type="password" id="set-openai-key" autocomplete="off" value="${esc(s.openaiKey)}" placeholder="sk-…">`)}${field('OpenAI Base URL',`<input id="set-openai-base" value="${esc(s.openaiBase)}" placeholder="https://api.openai.com/v1">`)}${field('Anthropic API Key',`<input type="password" id="set-anthropic-key" autocomplete="off" value="${esc(s.anthropicKey)}" placeholder="sk-ant-…">`)}${field('Anthropic Base URL',`<input id="set-anthropic-base" value="${esc(s.anthropicBase)}">`)}${field('默认模型 ID',`<input id="set-default-model" value="${esc(s.defaultModel)}" list="default-models"><datalist id="default-models"><option value="gpt-4o"><option value="claude-3-5-sonnet-20241022"></datalist>`,'用于新 Agent 初始模型；已有 Agent 使用各自配置。请填写你账号可调用的模型 ID。')}`;
  if (tab === 'collab') body =
    `<div class="two-col">${field('最大自动协作轮次',`<input id="set-rounds" type="number" min="1" max="30" value="${s.maxRounds}">`)}${field('历史上下文条数',`<input id="set-history" type="number" min="1" max="200" value="${s.historyLimit}">`)}</div>${field('Agent 回复延迟（秒）',`<input id="set-delay" type="number" min="0" max="10" step="0.1" value="${s.delay}">`)}${toggle('set-inter','允许 Agent 之间自动对话',s.interAgent)}${toggle('set-unmentioned','群聊未 @ 时自动回复',s.unmentioned)}<div class="status-note">模拟模式最多自动迭代 3 轮；API 模式遵循此处上限，每轮请求至少间隔 1 秒。新的人类消息会停止上一轮协作，再按最新目标启动。</div>`;
  if (tab === 'data') body =
    `<div class="status-note">${state.agents.length} 位 Agent · ${state.chats.length} 个会话 · ${state.chats.reduce((n,c)=>n+c.messages.length,0)} 条消息<br>附件和数据由当前浏览器保存。较大文件会占用 localStorage 空间，建议定期备份。</div><div class="subhead">备份与恢复</div>${toggle('export-keys','导出时包含 API 密钥',false)}<button class="btn" data-action="export">导出全部数据 JSON</button> <button class="btn" data-action="import">导入 JSON 数据</button><div class="help">导入会验证结构并替换当前工作区。导出文件包含原始附件，请妥善保管。</div><div class="danger-zone"><button class="btn danger" data-action="reset">清空所有数据</button><div class="help">清空 Agent、会话和消息，保留你的设置。不会自动重新生成示例。</div></div>`;
  openModal('设置', body,
    `<button class="btn" data-action="close-modal">关闭</button>${tab!=='data'?'<button class="btn primary" id="save-settings">保存设置</button>':''}`,
    true);
  editingAvatar = s.avatar;
  const tabs = document.createElement('div');
  tabs.className = 'tabs';
  tabs.innerHTML = [
      ['general', '通用设置'],
      ['api', 'API 配置'],
      ['collab', '协作设置'],
      ['data', '数据管理']
    ].map(([id, label]) =>
      `<button class="${tab===id?'active':''}" data-action="settings-tab" data-tab="${id}">${label}</button>`)
    .join('');
  $('.modal-header').after(tabs);
  if ($('#set-font')) $('#set-font').oninput = e => $('#font-value').textContent = e.target.value + ' px';
  if ($('#save-settings')) $('#save-settings').onclick = () => {
    const next = {
      ...s
    };
    if (tab === 'general') {
      const name = $('#set-name').value.trim();
      if (!name) return toast('昵称不能为空', true);
      Object.assign(next, {
        name,
        avatar: editingAvatar,
        fontSize: +$('#set-font').value,
        mode: $('#set-mode').value,
        autoReply: $('#set-auto').checked,
        sound: $('#set-sound').checked
      })
    }
    if (tab === 'api') {
      Object.assign(next, {
        openaiKey: $('#set-openai-key').value.trim(),
        openaiBase: $('#set-openai-base').value.trim(),
        anthropicKey: $('#set-anthropic-key').value.trim(),
        anthropicBase: $('#set-anthropic-base').value.trim(),
        defaultModel: $('#set-default-model').value.trim()
      });
      try {
        apiURL(next.openaiBase, 'chat/completions');
        apiURL(next.anthropicBase, 'messages')
      } catch (e) {
        return toast(e.message, true)
      }
      if (!next.defaultModel) return toast('默认模型不能为空', true)
    }
    if (tab === 'collab') {
      for (const el of $$('#modal-root input[type=number]'))
        if (!el.checkValidity()) return el.reportValidity();
      Object.assign(next, {
        maxRounds: +$('#set-rounds').value,
        historyLimit: +$('#set-history').value,
        delay: +$('#set-delay').value,
        interAgent: $('#set-inter').checked,
        unmentioned: $('#set-unmentioned').checked
      })
    }
    for (const id of [...jobs.keys()]) stopJob(id, false);
    state.settings = next;
    persist();
    closeModal();
    render();
    toast('设置已保存')
  }
}

function download(name, data, type) {
  const blob = new Blob([data], {
      type
    }),
    url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function exportData() {
  saveDraft();
  const copy = JSON.parse(JSON.stringify(state));
  if (!$('#export-keys')?.checked) {
    copy.settings.openaiKey = '';
    copy.settings.anthropicKey = ''
  }
  download('同频工作区-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(copy, null, 2),
    'application/json');
  toast('数据备份已导出')
}
async function importData(file) {
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) return toast('备份超过 15 MB，请精简后导入', true);
  try {
    const imported = validate(JSON.parse(await file.text()));
    confirmModal('导入工作区',
      `将替换当前所有 Agent、会话、消息和设置。新数据包含 ${imported.agents.length} 位 Agent、${imported.chats.length} 个会话。请先确认已备份当前数据。`,
      () => {
        try {
          localStorage.setItem(STORE, JSON.stringify(imported))
        } catch {
          return toast('本地空间不足，导入已取消，原数据保留', true)
        }
        for (const id of [...jobs.keys()]) stopJob(id, false);
        state = imported;
        persistenceBlocked = false;
        draftAttachments.clear();
        $('#input').value = state.drafts[state.active] || '';
        persist();
        render();
        renderDrafts();
        toast('工作区已恢复')
      }, false)
  } catch (e) {
    toast('导入失败：' + e.message, true)
  }
}

function clearAll() {
  confirmModal('清空所有数据', '确认清空所有 Agent、会话和消息？该操作无法撤销，建议先导出备份。', () => {
    for (const id of [...jobs.keys()]) stopJob(id, false);
    state = {
      version: 1,
      settings: state.settings,
      agents: [],
      chats: [],
      active: null,
      drafts: {}
    };
    persistenceBlocked = false;
    draftAttachments.clear();
    $('#input').value = '';
    persist();
    render();
    renderDrafts();
    toast('所有数据已清空')
  })
}

function clearMessages() {
  const c = chat();
  if (!c) return;
  confirmModal('清空消息', `确认清空「${c.name}」的全部消息？`, () => {
    stopJob(c.id, false);
    c.messages = [];
    c.updatedAt = Date.now();
    persist();
    render();
    toast('消息已清空')
  })
}

function deleteChat() {
  const c = chat();
  if (!c) return;
  confirmModal('删除会话', `确认删除「${c.name}」及全部消息？`, () => {
    stopJob(c.id, false);
    state.chats = state.chats.filter(x => x.id !== c.id);
    delete state.drafts[c.id];
    draftAttachments.delete(c.id);
    state.active = state.chats[0]?.id || null;
    $('#input').value = state.drafts[state.active] || '';
    persist();
    render();
    renderDrafts();
    toast('会话已删除')
  })
}
// @ 菜单基于光标前的片段定位，支持中文名称、空格名称和键盘选择。
function mentionContext() {
  const el = $('#input'),
    left = el.value.slice(0, el.selectionStart),
    index = left.lastIndexOf('@');
  if (index < 0 || left.slice(index).includes('\n')) return null;
  const query = left.slice(index + 1);
  if (query.length > 40) return null;
  return {
    start: index,
    end: el.selectionStart,
    query
  }
}

function closePop() {
  pop = '';
  $('#popover').hidden = true;
  $('#popover').innerHTML = ''
}

function renderMentions() {
  const ctx = mentionContext(),
    c = chat();
  if (!ctx || !c) {
    if (pop === 'mentions') closePop();
    return
  }
  mentionOptions = c.members.map(agent).filter(Boolean).filter(a => a.name.toLowerCase().includes(ctx.query
    .toLowerCase()) || (a.id === 'codex' && 'codex'.includes(ctx.query.toLowerCase())));
  if (!mentionOptions.length) {
    if (pop === 'mentions') closePop();
    return
  }
  pop = 'mentions';
  mentionIndex = Math.max(0, Math.min(mentionIndex, mentionOptions.length - 1));
  const el = $('#popover');
  el.className = 'popover mentions';
  el.hidden = false;
  el.innerHTML = '<div class="pop-title">选择伙伴 · ↑ ↓ 选择，Enter 确认</div>' + mentionOptions.map((a, i) =>
    `<button class="mention-option ${i===mentionIndex?'active':''}" data-action="mention" data-id="${esc(a.id)}">${avatarHTML(a)}<span>${esc(a.name)}</span></button>`
  ).join('')
}

function insertMention(id) {
  const a = agent(id),
    ctx = mentionContext(),
    el = $('#input');
  if (!a || !ctx) return;
  el.setRangeText('@' + a.name + ' ', ctx.start, ctx.end, 'end');
  closePop();
  el.focus();
  resizeInput();
  saveDraft()
}

function insertText(text) {
  const el = $('#input');
  if (!chat()) return toast('请先创建会话');
  const start = el.selectionStart,
    end = el.selectionEnd;
  el.setRangeText(text, start, end, 'end');
  el.focus();
  resizeInput();
  saveDraft();
  closePop()
}

function emojiPanel() {
  if (pop === 'emoji') return closePop();
  pop = 'emoji';
  const el = $('#popover');
  el.className = 'popover';
  el.hidden = false;
  el.innerHTML = '<div class="pop-title">给对话加一点表情</div><div class="emojis">' + emojiSet.map(e =>
    `<button data-action="insert-emoji" data-emoji="${esc(e)}">${e}</button>`).join('') + '</div>'
}

function commands() {
  if (pop === 'commands') return closePop();
  pop = 'commands';
  const c = chat(),
    first = c?.members.map(agent).find(Boolean),
    el = $('#popover');
  el.className = 'popover';
  el.hidden = false;
  el.innerHTML = '<div class="pop-title">快捷指令</div><button class="command-option" data-action="demo">' + icon('spark') + ' 一键模拟任务</button>' + [
    ['帮我拆解需求', `${first?'@'+first.name+' ':''}请将这个目标拆成可执行任务，并分配给合适的成员：`],
    ['请审核当前结果', `${first?'@'+first.name+' ':''}请检查当前结果，列出具体修改意见。`],
    ['总结本轮协作', '请总结本轮协作进展、已完成事项与待办。']
  ].map(([label, text]) =>
    `<button class="command-option" data-action="insert-command" data-text="${esc(text)}">${icon('bolt')} ${label}</button>`
  ).join('')
}

function demo() {
  closePop();
  const c = chat();
  if (!c) return newChat();
  if (jobs.has(c.id)) stopJob(c.id, false);
  if (!c.members.length) return toast('请先为群聊添加 Agent');
  const first = c.members.map(agent).filter(Boolean).find(a => /组长|审核|架构/.test(a.role)) || agent(c.members[
    0]);
  const goal = `@${first.name} 请组织大家完成一个简洁的任务管理首页，包含任务列表、状态切换与数据保存。请自主分工，完成开发、审核和定稿。`;
  addMessage(c, 'me', goal);
  c.goal = goal;
  persist();
  const previous = state.settings.mode;
  state.settings.mode = 'demo';
  startTask(c, goal, true);
  state.settings.mode = previous;
  applySettings();
  toast('已启动离线模拟任务')
}
async function readData(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(Error('文件读取失败'));
    fr.readAsDataURL(file)
  })
}
// 统一排队，连续粘贴不会互相覆盖，异步读取仍归属粘贴时的会话。
let attachmentQueue = Promise.resolve();
function attachFiles(files) {
  const id = state.active, selected = Array.from(files);
  if (!chatBy(id) || !selected.length) return Promise.resolve();
  loadingFiles = true; renderDrafts();
  attachmentQueue = attachmentQueue.catch(()=>{}).then(()=>attachFilesNow(selected,id));
  return attachmentQueue;
}
async function attachFilesNow(files,id) {
  if (!chatBy(id)) { loadingFiles=false; renderDrafts(); return; }
  loadingFiles = true;
  renderDrafts();
  try {
    let selected = draftAttachments.get(id) || [], added=0;
    for (const f of files) {
      const current = JSON.stringify(state).length + JSON.stringify(selected).length;
      const fileLimit=window.tongpin?8:1.5, totalLimit=window.tongpin?48:4.5;
      if (f.size > fileLimit * 1024 * 1024 || current + f.size * 1.4 > totalLimit * 1024 * 1024) {
        toast('附件 ' + f.name + ' 过大；单文件限 '+fileLimit+' MB，工作区建议小于 '+totalLimit+' MB', true);
        continue
      }
      let data = await readData(f);
      if(!chatBy(id))return;
      if (!/^data:[\w.+/-]*;base64,/.test(data)) throw Error('不支持此文件格式');
      selected.push({
        id: uid(),
        name: f.name,
        size: f.size,
        type: f.type || 'application/octet-stream',
        data
      });
      draftAttachments.set(id, selected);added++;
    }
    if (id === state.active) renderDrafts();
    if(added)toast('已添加 '+added+' 个附件，点击发送后保存到会话')
  } catch (e) {
    toast(e.message, true)
  } finally {
    loadingFiles = false;
    renderDrafts()
  }
}
async function uploadAvatar(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return toast('请选择 PNG、JPEG、WebP 或 GIF 图片', true);
  if (file.size > 8 * 1024 * 1024) return toast('头像图片请小于 8 MB', true);
  try {
    const data = await readData(file),
      img = new Image();
    img.src = data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d'),
      side = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 128, 128);
    if ($('#avatar-preview')) updateAvatar(canvas.toDataURL('image/png'))
  } catch {
    toast('图片读取失败，请换一张图片', true)
  }
}

function showFiles() {
  const all = state.chats.flatMap(c => c.messages.flatMap(m =>
    (m.attachments || []).map(f => ({
      f,
      c,
      m
    }))
  ));
  const rows = all.map(({
      f,
      c,
      m
    }) =>
    '<div class="help" style="margin-bottom:6px">' + esc(c.name) +
    ' · ' + hm(m.time) + '</div>' + fileHTML(f)
  ).join('');
  const empty = '<div class="empty" style="min-height:180px">' + icon('folder') +
    '<b>文件都在这里，井井有条</b><p>发送第一个附件，开启协作。</p></div>';
  openModal('文件',
    '<div class="status-note">共 ' + all.length + ' 个附件 · 点击文件下载<br>' +
    '在聊天输入区通过「+」添加本地文件，发送后会归档到这里。</div>' +
    '<div class="file-list" style="margin-top:18px">' + (rows || empty) + '</div>',
    '<button class="btn" data-action="close-modal">关闭</button>'
  );
}
let audioContext;

function playSound() {
  if (!state.settings.sound) return;
  try {
    audioContext = audioContext || new(window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    const osc = audioContext.createOscillator(),
      gain = audioContext.createGain();
    osc.connect(gain);
    gain.connect(audioContext.destination);
    osc.frequency.value = 660;
    gain.gain.setValueAtTime(.025, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + .12);
    osc.start();
    osc.stop(audioContext.currentTime + .12)
  } catch {}
}

function voice() {
  const supported = window.SpeechRecognition || window.webkitSpeechRecognition;
  openModal('语音输入',
    `<div class="empty" style="min-height:190px">${icon('mic')}<b>${supported?'把想法说出来':'当前浏览器不支持语音识别'}</b><p>${supported?'点击开始，识别的文字会填入下方文本框。<br>语音识别可能需要联网及麦克风授权。':'可使用系统听写输入文字，或尝试支持 SpeechRecognition 的浏览器。'}</p></div><textarea id="voice-text" style="width:100%;border:1px solid #e1e5d8;border-radius:7px;padding:10px;min-height:85px;resize:vertical" placeholder="也可以在这里直接输入"></textarea><p id="voice-status" class="help"></p>`,
    `<button class="btn" id="record-voice" ${supported?'':'disabled'}>开始识别</button><button class="btn primary" id="insert-voice">插入输入框</button>`
  );
  let recording = false;
  modalCleanup = () => {
    voiceRecognition?.abort();
    voiceRecognition = null
  };
  $('#record-voice').onclick = () => {
    if (recording) {
      voiceRecognition?.stop();
      return
    }
    try {
      const r = new supported();
      voiceRecognition = r;
      r.lang = 'zh-CN';
      r.interimResults = true;
      r.continuous = true;
      r.onstart = () => {
        recording = true;
        $('#record-voice') && ($('#record-voice').textContent = '停止识别')
      };
      r.onresult = e => {
        if ($('#voice-text')) $('#voice-text').value = Array.from(e.results).map(x => x[0]
          .transcript).join('')
      };
      r.onerror = e => {
        if ($('#voice-status')) $('#voice-status').textContent = '识别失败：' + e.error + '，可直接输入文字。'
      };
      r.onend = () => {
        recording = false;
        if ($('#record-voice')) $('#record-voice').textContent = '开始识别'
      };
      r.start()
    } catch (e) {
      toast('无法启动语音：' + e.message, true)
    }
  };
  $('#insert-voice').onclick = () => {
    const text = $('#voice-text').value;
    closeModal();
    if (text) insertText(text)
  }
}
// 左侧任务入口汇总各会话的目标，可直接回到相应聊天继续协作。
function showTasks() {
  const list = state.chats.filter(c => c.goal || jobs.has(c.id));
  const rows = list.map(c => `<button class="task-entry" data-action="select-task" data-id="${esc(c.id)}"><span class="task-entry-head"><b>${esc(c.name)}</b><span class="pill">${jobs.has(c.id) ? '协作中' : '查看对话'}</span></span><span>${esc(c.goal || '正在处理当前目标')}</span></button>`).join('');
  openModal('协作任务', rows || '<div class="empty">' + icon('tasks') + '<b>从一个目标开始</b><p>在聊天中发起任务，或用快捷指令启动模拟协作。</p></div>', '<button class="btn" data-action="close-modal">关闭</button>');
}

const actions = {
  'tasks': showTasks,
  'select-task': b => { closeModal(); selectChat(b.dataset.id); },
  'new-chat': newChat,
  'add-agent': () => editAgent(),
  'agents': manageAgents,
  'edit-agent': b => editAgent(b.dataset.id),
  'delete-agent': b => deleteAgent(b.dataset.id),
  'select-chat': b => selectChat(b.dataset.id),
  'chats': () => {
    closeModal();
    $('#search').value = '';
    renderList();
    $('#input').focus()
  },
  'voice': voice,
  'files': showFiles,
  'settings': () => settings(),
  'settings-tab': b => settings(b.dataset.tab),
  'members': members,
  'add-members': addMembers,
  'close-modal': closeModal,
  'send': send,
  'emoji': emojiPanel,
  'commands': commands,
  'demo': demo,
  'stop': () => stopJob(),
  'attach': () => {
    if (!chat()) return toast('请先创建会话');
    $('#attachment-input').click()
  },
  'pick-avatar': b => updateAvatar(b.dataset.emoji),
  'upload-avatar': () => $('#avatar-input').click(),
  'insert-emoji': b => insertText(b.dataset.emoji),
  'insert-command': b => insertText(b.dataset.text),
  'mention': b => insertMention(b.dataset.id),
  'remove-file': b => {
    const fs = draftAttachments.get(state.active) || [];
    fs.splice(+b.dataset.index, 1);
    renderDrafts()
  },
  'clear-messages': clearMessages,
  'delete-chat': deleteChat,
  'export': exportData,
  'import': () => $('#import-input').click(),
  'reset': clearAll,
  'delete-message': b => {
    const c = chat();
    if (!c) return;
    stopJob(c.id, false);
    c.messages = c.messages.filter(m => m.id !== b.dataset.id);
    c.updatedAt = c.messages.at(-1)?.time || c.createdAt;
    persist();
    renderList();
    renderMessages(false);
    toast('消息已删除')
  },
  'remove-member': b => {
    const c = chat(),
      a = agent(b.dataset.id);
    if (!c || !a) return;
    confirmModal('移除成员', `确认将 ${a.name} 移出「${c.name}」？历史消息将保留。`, () => {
      stopJob(c.id, false);
      c.members = c.members.filter(id => id !== a.id);
      persist();
      render();
      members()
    })
  },
  'copy-code': async b => {
    const text = b.parentElement.querySelector('code').textContent;
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = '已复制';
      setTimeout(() => {
        if (b.isConnected) b.textContent = '复制'
      }, 1500)
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.cssText = 'position:fixed;left:-9999px';
      document.body.append(el);
      el.select();
      const ok = document.execCommand('copy');
      el.remove();
      toast(ok ? '代码已复制' : '浏览器限制复制，请手动选择代码', !ok)
    }
  }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-action]');
  if (b) {
    Promise.resolve().then(() => actions[b.dataset.action]?.(b)).catch(err => toast('操作失败：' + err
      .message, true))
  }
  if (e.target.classList.contains('modal-backdrop')) closeModal();
  if (!e.target.closest('.composer')) closePop()
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closePop();
    closeModal()
  }
  if (e.key === 'Tab' && $('.modal')) {
    const nodes = $$(
        '.modal button:not(:disabled),.modal input:not(:disabled),.modal textarea,.modal select,.modal a[href]'
      ).filter(n => !n.closest('[hidden]')),
      first = nodes[0],
      last = nodes.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus()
    }
  }
});
$('#search').addEventListener('input', renderList);
$('#input').addEventListener('input', () => {
  resizeInput();
  mentionIndex = 0;
  renderMentions();
  saveDraft()
});
// 只拦截包含图片的剪贴板事件，纯文字继续使用浏览器原生粘贴。
$('#input').addEventListener('paste', e => {
  const clipboard=e.clipboardData;
  if(!clipboard)return;
  const images=Array.from(clipboard.items||[]).filter(item=>item.kind==='file'&&item.type.startsWith('image/')).map(item=>item.getAsFile()).filter(Boolean);
  if(!images.length)images.push(...Array.from(clipboard.files||[]).filter(file=>file.type.startsWith('image/')));
  if(!images.length)return;
  e.preventDefault();
  const files=images.map((file,index)=>file.name?file:new File([file],'粘贴图片-'+Date.now()+'-'+(index+1)+'.'+(file.type.split('/')[1]||'png'),{type:file.type}));
  // 同时包含文本和图片时保留纯文字，不注入剪贴板 HTML。
  const text=clipboard.getData('text/plain');
  if(text){const input=$('#input');input.setRangeText(text,input.selectionStart,input.selectionEnd,'end');resizeInput();saveDraft();}
  attachFiles(files);
});
$('#input').addEventListener('keydown', e => {
  if (e.isComposing) return;
  if (pop === 'mentions' && ['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key) && !e.shiftKey) {
    e.preventDefault();
    if (e.key === 'Enter') insertMention(mentionOptions[mentionIndex]?.id);
    else {
      mentionIndex = (mentionIndex + (e.key === 'ArrowDown' ? 1 : -1) + mentionOptions.length) %
        mentionOptions.length;
      renderMentions()
    }
    return
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send()
  }
});
$('#attachment-input').onchange = async e => {
  await attachFiles([...e.target.files]);
  e.target.value = ''
};
$('#avatar-input').onchange = async e => {
  await uploadAvatar(e.target.files[0]);
  e.target.value = ''
};
$('#import-input').onchange = async e => {
  await importData(e.target.files[0]);
  e.target.value = ''
};
window.addEventListener('beforeunload', () => {
  saveDraft();
  persist();
  if (window.tongpin) window.tongpin.flushState(state);
});
hydrate();
$('#input').value = state.drafts[state.active] || '';
render();
if (!initialError) persist();
else setTimeout(() => toast(initialError, true), 300);
