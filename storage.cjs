'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {PROVIDER_IDS}=require('./providers.cjs');

// 所有新数据落到 D 盘；写入采用临时文件 + rename，避免中途退出损坏主文件。
class Store {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(root, { recursive: true });
    this.pending = null;
    this.timer = null;
    this.lastBackup = 0;
  }
  read(name, fallback) {
    const file = path.join(this.root, name);
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) {
      if (e.code === 'ENOENT') return fallback;
      // 损坏的原文件保留，不静默覆盖；尝试恢复最近一个完整快照。
      if (name === 'workspace.json') {
        try {
          const backup = JSON.parse(fs.readFileSync(file + '.bak', 'utf8'));
          fs.copyFileSync(file, file + '.damaged-' + Date.now());
          return backup;
        } catch {}
      }
      throw new Error(`无法读取 ${name}，原文件保留在 ${file}。${e.message}`);
    }
  }
  write(name, value) {
    const file = path.join(this.root, name);
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  }
  cleanState(state) {
    if (!state || state.version !== 1 || !Array.isArray(state.agents) || !Array.isArray(state.chats) || !state.settings)
      throw new Error('工作区数据结构无效');
    const serialized = JSON.stringify(state);
    if (Buffer.byteLength(serialized) > 64 * 1024 * 1024) throw new Error('工作区超过 64 MB，请先导出并清理较大附件');
    const clean = JSON.parse(serialized);
    for (const key of PROVIDER_IDS.map(p=>p+'Key')) clean.settings[key] = '';
    return clean;
  }
  schedule(state) {
    this.pending = this.cleanState(state);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 160);
  }
  flush(state) {
    if (state) this.pending = this.cleanState(state);
    clearTimeout(this.timer);
    if (!this.pending) return;
    const file = path.join(this.root, 'workspace.json');
    if (Date.now() - this.lastBackup > 30 * 60 * 1000 && fs.existsSync(file)) {
      try {
        JSON.parse(fs.readFileSync(file, 'utf8'));
        fs.copyFileSync(file, file + '.bak');
        this.lastBackup = Date.now();
      } catch {}
    }
    this.write('workspace.json', this.pending);
    this.pending = null;
  }
}

// 密钥仅保存在主进程内存和 Windows DPAPI 加密文件；渲染进程只得到已配置状态。
class Vault {
  constructor(store, safeStorage) { this.store = store; this.crypto = safeStorage; this.keys = {}; }
  async load() {
    const record = this.store.read('secrets.json', null);
    if (!record) return;
    const buffer = Buffer.from(record.data, 'base64');
    const decoded = this.crypto.decryptStringAsync
      ? await this.crypto.decryptStringAsync(buffer)
      : this.crypto.decryptString(buffer);
    const raw = typeof decoded === 'string' ? decoded : decoded.result;
    this.keys = JSON.parse(raw);
  }
  status() {
    return Object.fromEntries(PROVIDER_IDS.map(k => [k, !!this.keys[k]]));
  }
  async set(values) {
    const next = { ...this.keys };
    for (const provider of PROVIDER_IDS) {
      if (values[provider] === null) delete next[provider];
      else if (typeof values[provider] === 'string' && values[provider].trim()) {
        if (values[provider].length > 4096) throw new Error('API Key 过长');
        next[provider] = values[provider].trim();
      }
    }
    const available = this.crypto.isAsyncEncryptionAvailable
      ? await this.crypto.isAsyncEncryptionAvailable()
      : this.crypto.isEncryptionAvailable();
    if (!available) throw new Error('Windows 密钥加密暂不可用，密钥未保存');
    const raw = JSON.stringify(next);
    const encrypted = this.crypto.encryptStringAsync
      ? await this.crypto.encryptStringAsync(raw)
      : this.crypto.encryptString(raw);
    this.store.write('secrets.json', { version: 1, data: encrypted.toString('base64') });
    this.keys = next;
    return this.status();
  }
}
module.exports = { Store, Vault };
