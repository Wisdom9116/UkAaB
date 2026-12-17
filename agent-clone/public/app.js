/* Clone — chat client. No framework, no build step. */
(() => {
  'use strict';

  const STORE_KEY = 'clone.v1';
  const MAX_TITLE = 48;
  const THEMES = ['auto', 'light', 'dark'];
  const PROVIDERS = {
    groq: { label: 'Groq', model: 'openai/gpt-oss-120b', hint: 'Key: console.groq.com/keys (free, no card)' },
    cerebras: { label: 'Cerebras', model: 'llama3.1-8b', hint: 'Key: cloud.cerebras.ai (free, no card)' },
    openrouter: { label: 'OpenRouter', model: 'meta-llama/llama-3.3-70b-instruct:free', hint: 'Key: openrouter.ai/keys — use a model ending in :free' },
    mistral: { label: 'Mistral', model: 'mistral-small-latest', hint: 'Key: console.mistral.ai (free tier)' },
    custom: { label: 'Custom', model: '', hint: 'Any OpenAI-compatible /chat/completions URL. Host must be allowlisted.' }
  };

  // Which provider issued a key, judged by its prefix. Used to move a key into
  // the box it actually belongs to instead of letting it 401 at the wrong host.
  function routeForKey(key) {
    const value = String(key || '').trim();
    if (!value) return '';
    if (/^gsk_[A-Za-z0-9]{8,}/.test(value)) return 'groq';
    if (/^csk-[A-Za-z0-9]{8,}/.test(value)) return 'cerebras';
    if (/^sk-or-v1-[A-Za-z0-9]{8,}/.test(value)) return 'openrouter';
    if (/^AIza[0-9A-Za-z_-]{10,}/.test(value)) return 'gemini';
    if (/^sk-[A-Za-z0-9_-]{16,}$/.test(value)) return 'openai';
    return '';
  }

  const $ = (id) => document.getElementById(id);
  const el = {
    sidebar: $('sidebar'),
    sidebarClose: $('sidebarClose'),
    menuBtn: $('menuBtn'),
    scrim: $('scrim'),
    chatList: $('chatList'),
    clearAllBtn: $('clearAllBtn'),
    newChatBtn: $('newChatBtn'),
    settingsBtn: $('settingsBtn'),
    keyState: $('keyState'),
    chatTitle: $('chatTitle'),
    modelBadge: $('modelBadge'),
    themeBtn: $('themeBtn'),
    messages: $('messages'),
    empty: $('empty'),
    suggestions: $('suggestions'),
    emptyNote: $('emptyNote'),
    composer: $('composer'),
    input: $('input'),
    sendBtn: $('sendBtn'),
    dialog: $('settingsDialog'),
    settingsForm: $('settingsForm'),
    keyInput: $('keyInput'),
    geminiInput: $('geminiInput'),
    providerSelect: $('providerSelect'),
    providerKey: $('providerKey'),
    providerModel: $('providerModel'),
    providerUrl: $('providerUrl'),
    providerHint: $('providerHint'),
    providerModelList: $('providerModelList'),
    modelOverrideHint: $('modelOverrideHint'),
    modelInput: $('modelInput'),
    keyHint: $('keyHint'),
    settingsStatus: $('settingsStatus'),
    themeSeg: $('themeSeg'),
    saveSettings: $('saveSettings'),
    cancelSettings: $('cancelSettings'),
    clearKeyBtn: $('clearKeyBtn'),
    toast: $('toast')
  };

  const state = {
    conversations: [],
    activeId: null,
    settings: { model: '', key: '', geminiKey: '', provider: { id: '', key: '', model: '', url: '' }, theme: 'auto' },
    server: { configured: false, model: 'gpt-4o-mini', maxMessageChars: 8000, maxMessages: 40 },
    streaming: false,
    abort: null,
    stick: true,
    paintQueued: false,
    streamBubble: null,
    streamMsg: null
  };

  /* ---------------- utils ---------------- */

  const uid = () =>
    (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  const unescapeHtml = (s) =>
    String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

  const escapeHtml = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(message, ms = 2600) {
    el.toast.textContent = message;
    el.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.toast.classList.remove('show'), ms);
  }

  /* ---------------- markdown ---------------- */

  function inline(text) {
    return text
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  }

  function markdown(src) {
    const blocks = [];
    let text = escapeHtml(String(src || '').replace(/\r\n/g, '\n'));

    text = text.replace(/```([\w+#.-]*)[ \t]*\n?([\s\S]*?)(?:```|$)/g, (m, lang, code) => {
      const i = blocks.push({ lang, code: code.replace(/\n$/, '') }) - 1;
      return `\u0000B${i}\u0000`;
    });

    const lines = text.split('\n');
    let html = '';
    let para = [];
    let list = null;
    let quote = [];

    const flushPara = () => {
      if (!para.length) return;
      const joined = para.join(' ').trim();
      if (/^\u0000B\d+\u0000$/.test(joined)) html += joined;
      else if (joined) html += `<p>${inline(joined)}</p>`;
      para = [];
    };
    const flushList = () => {
      if (!list) return;
      html += `<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.type}>`;
      list = null;
    };
    const flushQuote = () => {
      if (!quote.length) return;
      html += `<blockquote>${quote.map((l) => inline(l)).join('<br>')}</blockquote>`;
      quote = [];
    };
    const flushAll = () => { flushPara(); flushList(); flushQuote(); };

    for (const line of lines) {
      if (/^\u0000B\d+\u0000$/.test(line.trim())) { flushAll(); html += line.trim(); continue; }
      if (!line.trim()) { flushAll(); continue; }

      const heading = line.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        flushAll();
        const level = Math.min(heading[1].length, 4);
        html += `<h${level}>${inline(heading[2].trim())}</h${level}>`;
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) { flushAll(); html += '<hr>'; continue; }

      const quoted = line.match(/^&gt;\s?(.*)$/);
      if (quoted) { flushPara(); flushList(); quote.push(quoted[1]); continue; }

      const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
      const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (bullet || numbered) {
        flushPara();
        flushQuote();
        const type = bullet ? 'ul' : 'ol';
        if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
        list.items.push((bullet ? bullet[1] : numbered[1]).trim());
        continue;
      }

      if (list) { list.items[list.items.length - 1] += ` ${line.trim()}`; continue; }
      if (quote.length) { quote.push(line.trim()); continue; }
      para.push(line.trim());
    }
    flushAll();

    return html.replace(/\u0000B(\d+)\u0000/g, (m, i) => {
      const block = blocks[Number(i)];
      if (!block) return '';
      const label = block.lang ? escapeHtml(block.lang) : 'code';
      const raw = unescapeHtml(block.code);
      return `<div class="code-block"><div class="code-head"><span>${label}</span>` +
        `<button type="button" class="code-copy" data-code="${encodeURIComponent(raw)}">Copy</button></div>` +
        `<pre><code>${block.code}</code></pre></div>`;
    });
  }

  /* ---------------- storage ---------------- */

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (raw && Array.isArray(raw.conversations)) {
        state.conversations = raw.conversations.filter((c) => c && Array.isArray(c.messages));
        state.activeId = state.conversations.some((c) => c.id === raw.activeId) ? raw.activeId : (state.conversations[0] ? state.conversations[0].id : null);
      }
      if (raw && raw.settings && typeof raw.settings === 'object') {
        state.settings = {
          model: typeof raw.settings.model === 'string' ? raw.settings.model : '',
          key: typeof raw.settings.key === 'string' ? raw.settings.key : '',
          geminiKey: typeof raw.settings.geminiKey === 'string' ? raw.settings.geminiKey : '',
          provider: raw.settings.provider && typeof raw.settings.provider === 'object'
            ? {
                id: typeof raw.settings.provider.id === 'string' ? raw.settings.provider.id : '',
                key: typeof raw.settings.provider.key === 'string' ? raw.settings.provider.key : '',
                model: typeof raw.settings.provider.model === 'string' ? raw.settings.provider.model : '',
                url: typeof raw.settings.provider.url === 'string' ? raw.settings.provider.url : ''
              }
            : { id: '', key: '', model: '', url: '' },
          theme: THEMES.includes(raw.settings.theme) ? raw.settings.theme : 'auto'
        };
      }
    } catch { /* corrupted store: start fresh */ }
  }

  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        conversations: state.conversations,
        activeId: state.activeId,
        settings: state.settings
      }));
    } catch { toast('Could not save locally (storage full?)'); }
  }

  /* ---------------- conversations ---------------- */

  const getActive = () => state.conversations.find((c) => c.id === state.activeId) || null;

  function createConversation() {
    const conv = { id: uid(), title: 'New chat', createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    state.conversations.unshift(conv);
    state.activeId = conv.id;
    return conv;
  }

  function titleFrom(text) {
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > MAX_TITLE ? `${clean.slice(0, MAX_TITLE - 1)}…` : clean || 'New chat';
  }

  function deleteConversation(id) {
    state.conversations = state.conversations.filter((c) => c.id !== id);
    if (state.activeId === id) state.activeId = state.conversations[0] ? state.conversations[0].id : null;
    saveState();
    renderSidebar();
    renderMessages();
  }

  function newChat() {
    if (state.streaming) stopStreaming();
    if (getActive() && getActive().messages.length === 0) { closeSidebar(); el.input.focus(); return; }
    createConversation();
    saveState();
    renderSidebar();
    renderMessages();
    closeSidebar();
    el.input.focus();
  }

  /* ---------------- rendering ---------------- */

  function renderSidebar() {
    el.chatList.innerHTML = '';
    if (el.clearAllBtn) el.clearAllBtn.disabled = state.conversations.length === 0;
    const chats = [...state.conversations].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (!chats.length) {
      const note = document.createElement('p');
      note.className = 'chat-empty-note';
      note.textContent = 'No saved chats yet.';
      el.chatList.appendChild(note);
      return;
    }
    for (const conv of chats) {
      const row = document.createElement('div');
      row.className = `chat-item${conv.id === state.activeId ? ' active' : ''}`;

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'chat-open';
      open.textContent = conv.title || 'New chat';
      open.title = conv.title || 'New chat';
      open.addEventListener('click', () => {
        if (state.streaming) stopStreaming();
        state.activeId = conv.id;
        saveState();
        renderSidebar();
        renderMessages();
        closeSidebar();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'chat-del';
      del.setAttribute('aria-label', `Delete ${conv.title}`);
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (conv.id === state.activeId && state.streaming) stopStreaming();
        deleteConversation(conv.id);
      });

      row.append(open, del);
      el.chatList.appendChild(row);
    }
  }

  function noticeHtml(msg) {
    if (!msg.notices || !msg.notices.length) return '';
    return `<div class="msg-notices">${msg.notices
      .map((n) => `<div class="notice">${escapeHtml(n)}</div>`)
      .join('')}</div>`;
  }

  function bubbleHtml(msg) {
    if (msg.role === 'user') return escapeHtml(msg.content).replace(/\n/g, '<br>');
    return markdown(msg.content);
  }

  function messageNode(msg, isLastAssistant) {
    const article = document.createElement('article');
    article.className = `msg msg-${msg.role}${msg.error ? ' is-error' : ''}`;
    article.dataset.id = msg.id;

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = msg.role === 'user' ? 'You' : 'C';

    const wrap = document.createElement('div');
    wrap.className = 'bubble-wrap';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    bubble.dataset.bubble = '1';
    if (msg.content) bubble.innerHTML = noticeHtml(msg) + bubbleHtml(msg);
    else if (msg.role === 'assistant' && !msg.error) bubble.innerHTML = '<span class="cursor"></span>';
    wrap.appendChild(bubble);

    const actions = document.createElement('div');
    actions.className = 'msg-actions';

    if (msg.content) {
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'msg-action';
      copy.textContent = 'Copy';
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(msg.content);
          toast('Copied');
        } catch { toast('Copy failed — select the text manually'); }
      });
      actions.appendChild(copy);
    }

    if (msg.error && isLastAssistant) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'msg-action msg-retry';
      retry.textContent = '↻ Retry';
      retry.addEventListener('click', () => regenerate());
      actions.appendChild(retry);

      if (/quota|billing/i.test(msg.content)) {
        const billing = document.createElement('button');
        billing.type = 'button';
        billing.className = 'msg-action';
        billing.textContent = 'Billing';
        billing.addEventListener('click', () => {
          window.open('https://platform.openai.com/account/billing', '_blank', 'noopener');
        });
        actions.appendChild(billing);
      }
    } else if (msg.role === 'assistant' && !msg.error && isLastAssistant) {
      const regen = document.createElement('button');
      regen.type = 'button';
      regen.className = 'msg-action';
      regen.textContent = 'Regenerate';
      regen.addEventListener('click', () => regenerate());
      actions.appendChild(regen);
    }

    if (actions.childNodes.length) wrap.appendChild(actions);
    article.append(avatar, wrap);
    return article;
  }

  function updateBadge() {
    const provider = state.settings.provider || {};
    if (state.settings.key) {
      el.modelBadge.textContent = state.settings.model || state.server.model || 'chat';
    } else if (provider.id && provider.key) {
      el.modelBadge.textContent = state.activeModel || provider.model || PROVIDERS[provider.id].model || provider.id;
    } else if (state.settings.geminiKey || state.server.geminiConfigured) {
      const custom = state.settings.model && !/^gpt|^o[0-9]/i.test(state.settings.model) ? state.settings.model : null;
      el.modelBadge.textContent = custom || state.server.geminiModel || 'gemini';
    } else if (!state.server.configured && !state.settings.key && state.server.freeModel) {
      el.modelBadge.textContent = `free · ${state.server.freeModel}`;
    } else {
      el.modelBadge.textContent = state.settings.model || state.server.model || 'chat';
    }
  }

  function renderMessages() {
    const conv = getActive();
    const msgs = conv ? conv.messages : [];
    el.messages.innerHTML = '';
    el.empty.classList.toggle('hidden', msgs.length > 0);

    if (msgs.length) {
      const inner = document.createElement('div');
      inner.className = 'messages-inner';
      const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
      for (const msg of msgs) inner.appendChild(messageNode(msg, lastAssistant && lastAssistant.id === msg.id));
      el.messages.appendChild(inner);
    }

    el.chatTitle.textContent = conv && conv.messages.length ? conv.title : 'New chat';
    updateBadge();
    updateEmptyNote();
    scrollToBottom(true);
  }

  function updateEmptyNote() {
    const hasKey = state.server.configured || state.server.geminiConfigured ||
      Boolean(state.settings.key) || Boolean(state.settings.geminiKey);
    const free = Boolean(state.server.freeModel);

    if (!hasKey && !free) {
      el.emptyNote.hidden = false;
      el.emptyNote.innerHTML = 'No model connected yet. A free Gemini key takes about two minutes — <button type="button" data-action="settings">Connect one in Settings</button>.';
      return;
    }
    if (!hasKey && free) {
      el.emptyNote.hidden = false;
      el.emptyNote.innerHTML = `Free model (${escapeHtml(state.server.freeModel)}) — nothing to set up. <button type="button" data-action="settings">Use my own key instead</button>`;
      return;
    }
    if (!hasKey && !free) {
      el.emptyNote.hidden = false;
      el.emptyNote.innerHTML = 'No model configured yet. <button type="button" data-action="settings">Add a key in Settings</button>';
      return;
    }
    el.emptyNote.hidden = true;
    el.emptyNote.innerHTML = '';
  }

  function scrollToBottom(force) {
    if (!force && !state.stick) return;
    el.messages.scrollTop = el.messages.scrollHeight;
  }

  function updateKeyState() {
    if (state.server.configured) {
      el.keyState.textContent = 'Server key active';
      el.keyState.classList.add('ok');
    } else if (state.settings.provider && state.settings.provider.id && state.settings.provider.key) {
      el.keyState.textContent = `${PROVIDERS[state.settings.provider.id].label} connected`;
      el.keyState.classList.add('ok');
    } else if (state.settings.geminiKey || state.server.geminiConfigured) {
      el.keyState.textContent = 'Gemini connected';
      el.keyState.classList.add('ok');
    } else if (state.settings.key) {
      el.keyState.textContent = 'OpenAI key (local)';
      el.keyState.classList.add('ok');
    } else if (state.server.freeModel) {
      el.keyState.textContent = 'Free model — no key';
      el.keyState.classList.add('ok');
    } else {
      el.keyState.textContent = 'No model connected';
      el.keyState.classList.remove('ok');
    }
    updateEmptyNote();
    updateBadge();
  }

  /* ---------------- streaming ---------------- */

  function setStreaming(on) {
    state.streaming = on;
    el.sendBtn.classList.toggle('streaming', on);
    el.sendBtn.setAttribute('aria-label', on ? 'Stop generating' : 'Send message');
    el.sendBtn.disabled = !on && !el.input.value.trim();
    if (!on) { state.abort = null; state.streamBubble = null; state.streamMsg = null; }
  }

  function paintStream() {
    if (state.paintQueued) return;
    state.paintQueued = true;
    requestAnimationFrame(() => {
      state.paintQueued = false;
      if (!state.streamBubble || !state.streamMsg) return;
      const notices = noticeHtml(state.streamMsg);
      state.streamBubble.innerHTML = `${notices}${markdown(state.streamMsg.content)}<span class="cursor"></span>`;
      scrollToBottom(false);
    });
  }

  function stopStreaming() {
    if (state.abort) {
      state.abort.abort();
      state.abort = null;
    }
  }

  async function runTurn() {
    const conv = getActive();
    if (!conv) return;

    const assistantMsg = { id: uid(), role: 'assistant', content: '', ts: Date.now() };
    conv.messages.push(assistantMsg);
    renderMessages();

    state.streamMsg = assistantMsg;
    state.streamBubble = el.messages.querySelector(`[data-id="${assistantMsg.id}"] [data-bubble]`);
    setStreaming(true);

    const payload = conv.messages
      .filter((m) => m.id !== assistantMsg.id && m.content && (m.role === 'user' || m.role === 'assistant'))
      .slice(-state.server.maxMessages)
      .map((m) => ({ role: m.role, content: m.content }));

    const controller = new AbortController();
    state.abort = controller;

    let res;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (state.settings.key) headers['x-openai-key'] = state.settings.key;
      if (state.settings.geminiKey) headers['x-gemini-key'] = state.settings.geminiKey;
      const provider = state.settings.provider || {};
      if (provider.id && provider.key) {
        headers['x-provider'] = provider.id;
        headers['x-provider-key'] = provider.key;
        if (provider.model) headers['x-provider-model'] = provider.model;
        if (provider.id === 'custom' && provider.url) headers['x-provider-url'] = provider.url;
      }
      res = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages: payload,
          // Never send a Gemini model id to OpenAI (or the reverse).
          model: state.settings.model && !/^gemini/i.test(state.settings.model) ? state.settings.model : undefined,
          geminiModel: state.settings.geminiKey && state.settings.model && !/^gpt|^o[0-9]/i.test(state.settings.model)
            ? state.settings.model
            : undefined
        }),
        signal: controller.signal
      });
    } catch (err) {
      finishTurn(conv, assistantMsg, controller, err && err.name === 'AbortError'
        ? null
        : 'Could not reach the server. Check your connection and try again.');
      return;
    }

    if (!res.ok) {
      let detail = `Request failed (HTTP ${res.status}).`;
      let code = '';
      try {
        const data = await res.json();
        if (data && data.error) detail = data.error;
        if (data && data.code) code = data.code;
      } catch { /* non-JSON error */ }
      if (code === 'no_key' || code === 'bad_key') openSettings(detail);
      finishTurn(conv, assistantMsg, controller, detail);
      return;
    }

    try {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });

        let split;
        while ((split = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          for (const line of frame.split('\n')) {
            if (!line.startsWith('data:')) continue;
            let event;
            try { event = JSON.parse(line.slice(5).trim()); } catch { continue; }
            if (event.type === 'delta' && typeof event.text === 'string') {
              assistantMsg.content += event.text;
              paintStream();
            } else if (event.type === 'notice' && typeof event.text === 'string') {
              assistantMsg.notices = assistantMsg.notices || [];
              assistantMsg.notices.push(event.text);
              paintStream();
            } else if (event.type === 'done' && typeof event.model === 'string' && event.model) {
              if (state.settings.provider && state.settings.provider.id) {
                state.activeModel = event.model;
                updateBadge();
              }
            } else if (event.type === 'error') {
              assistantMsg.error = true;
              assistantMsg.content += `${assistantMsg.content ? '\n\n' : ''}${event.error || 'Something went wrong.'}`;
              paintStream();
            }
          }
        }
      }
      finishTurn(conv, assistantMsg, controller, null);
    } catch (err) {
      finishTurn(conv, assistantMsg, controller, err && err.name === 'AbortError'
        ? null
        : 'The answer got cut off. Try again.');
    }
  }

  function finishTurn(conv, assistantMsg, controller, errorText) {
    if (controller && controller.signal.aborted) {
      // Keep whatever streamed in; just stop the spinner.
      state.abort = null;
    }
    if (errorText) {
      assistantMsg.error = true;
      assistantMsg.content = assistantMsg.content ? `${assistantMsg.content}\n\n${errorText}` : errorText;
    }
    if (!conv.messages.some((m) => m.id === assistantMsg.id)) return;
    if (!assistantMsg.content.trim() && !assistantMsg.error) conv.messages = conv.messages.filter((m) => m.id !== assistantMsg.id);
    conv.updatedAt = Date.now();
    state.streamBubble = null;
    state.streamMsg = null;
    setStreaming(false);
    saveState();
    renderSidebar();
    renderMessages();
    el.input.focus();
    if (errorText) toast(errorText, 4200);
  }

  async function sendMessage(raw) {
    const text = String(raw || '').replace(/\s+$/, '').trim();
    if (!text || state.streaming) return;
    if (text.length > state.server.maxMessageChars) {
      toast(`That's too long — max ${state.server.maxMessageChars} characters per message.`);
      return;
    }

    let conv = getActive();
    if (!conv) conv = createConversation();

    conv.messages.push({ id: uid(), role: 'user', content: text, ts: Date.now() });
    if (!conv.messages.some((m) => m.role === 'assistant')) conv.title = titleFrom(text);
    conv.updatedAt = Date.now();

    el.input.value = '';
    autoGrow();
    saveState();
    renderSidebar();
    renderMessages();
    await runTurn();
  }

  async function regenerate() {
    if (state.streaming) return;
    const conv = getActive();
    if (!conv) return;
    while (conv.messages.length && conv.messages[conv.messages.length - 1].role === 'assistant') conv.messages.pop();
    if (!conv.messages.length) { toast('Nothing to regenerate yet'); return; }
    saveState();
    renderMessages();
    await runTurn();
  }

  /* ---------------- composer ---------------- */

  function autoGrow() {
    el.input.style.height = 'auto';
    el.input.style.height = `${Math.min(el.input.scrollHeight, 190)}px`;
    el.sendBtn.disabled = !state.streaming && !el.input.value.trim();
  }

  /* ---------------- settings ---------------- */

  function applyTheme() {
    const theme = THEMES.includes(state.settings.theme) ? state.settings.theme : 'auto';
    document.documentElement.dataset.theme = theme;
    for (const btn of el.themeSeg.querySelectorAll('button')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === theme));
    }
  }

  // Ask the provider which models this key can use, so the field is a picker
  // instead of a guessing game.
  let modelsRequest = 0;
  let modelsLoadedFor = '';
  async function loadProviderModels() {
    if (!el.providerSelect || !el.providerKey) return;
    const id = el.providerSelect.value || '';
    const key = el.providerKey.value.trim();
    if (!id || !key) return;
    if (`${id}:${key}` === modelsLoadedFor) return;
    const ticket = ++modelsRequest;
    try {
      const response = await fetch('/api/models', {
        headers: {
          'x-provider': id,
          'x-provider-key': key,
          'x-provider-url': el.providerUrl ? el.providerUrl.value.trim() : ''
        }
      });
      const data = await response.json().catch(() => null);
      if (ticket !== modelsRequest) return;
      if (!response.ok || !data || !Array.isArray(data.models)) return;
      if (el.providerModelList) {
        el.providerModelList.innerHTML = '';
        for (const model of data.models) {
          const option = document.createElement('option');
          option.value = model;
          el.providerModelList.appendChild(option);
        }
      }
      modelsLoadedFor = `${id}:${key}`;
      if (el.providerHint) {
        el.providerHint.textContent = `${data.models.length} models available for this key — type in Model ID to pick one, or leave it empty.`;
      }
    } catch { /* offline or blocked; the field stays free-text */ }
  }

  function syncProviderFields() {
    const meta = PROVIDERS[state.settings.provider.id] || null;
    if (el.providerUrl) el.providerUrl.hidden = state.settings.provider.id !== 'custom';
    if (el.providerHint) {
      el.providerHint.textContent = meta
        ? meta.hint
        : 'Pick a provider and paste its key — none of these need a card.';
    }
    if (el.providerModel) el.providerModel.placeholder = meta && meta.model ? `Model ID — default ${meta.model}` : 'Model ID (optional)';
  }

  function openSettings(statusText) {
    el.keyInput.value = state.settings.key || '';
    if (el.geminiInput) el.geminiInput.value = state.settings.geminiKey || '';
    if (el.providerSelect) {
      el.providerSelect.value = state.settings.provider.id || '';
      el.providerKey.value = state.settings.provider.key || '';
      el.providerModel.value = state.settings.provider.model || '';
      el.providerUrl.value = state.settings.provider.url || '';
      syncProviderFields();
    }
    el.modelInput.value = state.settings.model || state.server.model || '';
    if (el.modelOverrideHint) {
      el.modelOverrideHint.textContent = state.settings.provider && state.settings.provider.id
        ? 'Ignored while a provider is selected — use the Model ID field above.'
        : 'Any chat-completions model ID your key can access.';
    }
    el.keyHint.textContent = state.server.configured
      ? 'A server key is already configured. Pasting one here overrides it for your requests only.'
      : 'Kept in this browser and used only for your messages. A Groq, Cerebras or OpenRouter key pasted here is moved to the provider it belongs to.';
    if (statusText) {
      el.settingsStatus.hidden = false;
      el.settingsStatus.textContent = statusText;
      el.settingsStatus.classList.add('bad');
    } else {
      el.settingsStatus.hidden = true;
      el.settingsStatus.classList.remove('bad');
    }
    loadProviderModels();
    if (typeof el.dialog.showModal === 'function') el.dialog.showModal();
    else el.dialog.setAttribute('open', '');
    setTimeout(() => el.keyInput.focus(), 60);
  }

  function closeSettings() {
    if (typeof el.dialog.close === 'function') el.dialog.close();
    else el.dialog.removeAttribute('open');
  }

  /* ---------------- clear all ---------------- */

  let clearArmed = false;
  let clearTimer = null;

  function disarmClear() {
    clearArmed = false;
    clearTimeout(clearTimer);
    if (el.clearAllBtn) {
      el.clearAllBtn.textContent = 'Clear all';
      el.clearAllBtn.classList.remove('armed');
    }
  }

  function clearAllChats() {
    if (!state.conversations.length) {
      toast('No chats to clear');
      return;
    }
    if (!clearArmed) {
      clearArmed = true;
      el.clearAllBtn.textContent = 'Tap again';
      el.clearAllBtn.classList.add('armed');
      clearTimer = setTimeout(disarmClear, 4000);
      return;
    }

    disarmClear();
    if (state.streaming) stopStreaming();
    state.conversations = [];
    state.activeId = null;
    saveState();
    renderSidebar();
    renderMessages();
    closeSidebar();
    toast('All chats cleared');
    el.input.focus();
  }

  /* ---------------- mobile sidebar ---------------- */

  function openSidebar() {
    el.sidebar.classList.add('open');
    el.scrim.hidden = false;
  }
  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.scrim.hidden = true;
  }

  /* ---------------- events ---------------- */

  function bindEvents() {
    el.composer.addEventListener('submit', (e) => {
      e.preventDefault();
      if (state.streaming) { stopStreaming(); return; }
      sendMessage(el.input.value);
    });

    el.input.addEventListener('input', autoGrow);
    el.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (!state.streaming) sendMessage(el.input.value);
      }
    });

    el.messages.addEventListener('scroll', () => {
      const m = el.messages;
      state.stick = m.scrollHeight - m.scrollTop - m.clientHeight < 90;
    });

    el.messages.addEventListener('click', async (e) => {
      const copy = e.target.closest('.code-copy');
      if (!copy) return;
      try {
        await navigator.clipboard.writeText(decodeURIComponent(copy.dataset.code || ''));
        copy.textContent = 'Copied';
        setTimeout(() => { copy.textContent = 'Copy'; }, 1400);
      } catch { toast('Copy failed'); }
    });

    el.empty.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-prompt]');
      if (chip) { el.input.value = chip.dataset.prompt; autoGrow(); el.input.focus(); return; }
      if (e.target.closest('[data-action="settings"]')) openSettings();
    });

    el.newChatBtn.addEventListener('click', newChat);
    el.clearAllBtn.addEventListener('click', clearAllChats);
    el.clearAllBtn.addEventListener('blur', () => { if (clearArmed) disarmClear(); });
    el.settingsBtn.addEventListener('click', () => openSettings());
    el.menuBtn.addEventListener('click', openSidebar);
    el.sidebarClose.addEventListener('click', closeSidebar);
    el.scrim.addEventListener('click', closeSidebar);

    el.themeBtn.addEventListener('click', () => {
      const order = ['auto', 'light', 'dark'];
      const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
      state.settings.theme = next;
      applyTheme();
      saveState();
      toast(`Theme: ${next}`);
    });

    if (el.providerKey) {
      el.providerKey.addEventListener('change', loadProviderModels);
      el.providerKey.addEventListener('blur', loadProviderModels);
    }

    if (el.providerSelect) {
      el.providerSelect.addEventListener('change', () => {
        state.settings.provider = {
          id: el.providerSelect.value,
          key: el.providerKey.value.trim(),
          model: el.providerModel.value.trim(),
          url: el.providerUrl.value.trim()
        };
        syncProviderFields();
      });
    }

    el.themeSeg.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-theme-choice]');
      if (!btn) return;
      state.settings.theme = btn.dataset.themeChoice;
      applyTheme();
    });

    el.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();

      // Keys are sorted into the right field by their prefix: a gsk_ key can
      // only ever work at Groq, so filing it under OpenAI just yields a 401.
      let movedTo = '';
      const previousKey = state.settings.key || '';
      const previousProviderKey = (state.settings.provider && state.settings.provider.key) || '';
      let openaiKey = el.keyInput.value.trim();
      let provId = el.providerSelect ? el.providerSelect.value || '' : '';
      let provKey = el.providerSelect ? el.providerKey.value.trim() : '';
      let geminiKey = el.geminiInput ? el.geminiInput.value.trim() : '';

      const provRoute = routeForKey(provKey);
      if (provKey && provRoute === 'openai' && !openaiKey) {
        openaiKey = provKey; provKey = ''; provId = ''; movedTo = 'openai';
      } else if (provKey && provRoute === 'gemini' && !geminiKey) {
        geminiKey = provKey; provKey = ''; provId = ''; movedTo = 'gemini';
      } else if (provKey && provRoute && PROVIDERS[provRoute] && provId !== provRoute) {
        provId = provRoute; movedTo = provRoute;
      }

      const openaiRoute = routeForKey(openaiKey);
      if (openaiKey && openaiRoute && openaiRoute !== 'openai') {
        if (openaiRoute === 'gemini') {
          if (!geminiKey) geminiKey = openaiKey;
        } else {
          if (!provKey) provKey = openaiKey;
          provId = openaiRoute;
        }
        openaiKey = ''; movedTo = openaiRoute;
      }

      // Only one credential answers at a time. Whichever key the user just
      // typed wins; a key left over from an earlier save never outranks it.
      const openaiChanged = openaiKey && openaiKey !== previousKey;
      const providerChanged = provKey && provKey !== previousProviderKey;
      if (openaiChanged && !providerChanged) {
        provId = ''; provKey = '';
      } else if (providerChanged || (provId && provKey)) {
        openaiKey = '';
      }

      state.activeModel = '';
      el.keyInput.value = openaiKey;
      if (el.geminiInput) el.geminiInput.value = geminiKey;
      if (el.providerSelect) {
        el.providerSelect.value = provId;
        el.providerKey.value = provKey;
        syncProviderFields();
      }

      state.settings.key = openaiKey;
      state.settings.geminiKey = geminiKey;
      if (el.providerSelect) {
        state.settings.provider = {
          id: provId,
          key: provKey,
          model: el.providerModel.value.trim(),
          url: el.providerUrl.value.trim()
        };
        if (state.settings.provider.id === 'custom' && state.settings.provider.key) {
          if (!/^https:\/\//.test(state.settings.provider.url)) {
            el.settingsStatus.hidden = false;
            el.settingsStatus.textContent = 'A custom provider needs an https:// chat/completions URL.';
            el.settingsStatus.classList.add('bad');
            return;
          }
        }
        if (state.settings.provider.id && !state.settings.provider.key) {
          el.settingsStatus.hidden = false;
          el.settingsStatus.textContent = 'Paste the API key for the provider you picked, or set it to None.';
          el.settingsStatus.classList.add('bad');
          return;
        }
      }
      state.settings.model = el.modelInput.value.trim();
      const badOpenAI = state.settings.key && !/^[A-Za-z0-9_\-]{16,}$/.test(state.settings.key);
      const badGemini = state.settings.geminiKey && !/^[A-Za-z0-9_\-]{16,}$/.test(state.settings.geminiKey);
      if (badOpenAI || badGemini) {
        el.settingsStatus.hidden = false;
        el.settingsStatus.textContent = 'That key looks too short — copy the full key from the provider.';
        el.settingsStatus.classList.add('bad');
        return;
      }
      saveState();
      updateKeyState();
      closeSettings();
      if (movedTo === 'gemini') {
        toast('That is a Gemini key, so it went in the Gemini box');
      } else if (movedTo === 'openai') {
        toast('That is an OpenAI key, so it went in the OpenAI box');
      } else if (movedTo) {
        toast(`That is a ${PROVIDERS[movedTo].label} key, so I picked ${PROVIDERS[movedTo].label}`);
      } else {
        toast((state.settings.key || state.settings.geminiKey) ? 'Key saved in this browser' : 'Settings saved');
      }
      el.input.focus();
    });

    el.cancelSettings.addEventListener('click', closeSettings);
    el.clearKeyBtn.addEventListener('click', () => {
      state.settings.key = '';
      state.settings.geminiKey = '';
      state.settings.provider = { id: '', key: '', model: '', url: '' };
      if (el.providerSelect) {
        el.providerSelect.value = '';
        el.providerKey.value = '';
        el.providerModel.value = '';
        el.providerUrl.value = '';
        syncProviderFields();
      }
      el.keyInput.value = '';
      if (el.geminiInput) el.geminiInput.value = '';
      saveState();
      updateKeyState();
      el.settingsStatus.hidden = false;
      el.settingsStatus.classList.remove('bad');
      el.settingsStatus.textContent = 'Browser key cleared.';
    });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        newChat();
      } else if (e.key === 'Escape') {
        if (state.streaming) stopStreaming();
        closeSidebar();
      }
    });

    window.addEventListener('beforeunload', (e) => {
      if (state.streaming) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  /* ---------------- init ---------------- */

  async function init() {
    loadState();
    applyTheme();
    bindEvents();
    autoGrow();

    renderSidebar();
    renderMessages();
    updateKeyState();

    try {
      const res = await fetch('/api/health', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const data = await res.json();
        state.server = Object.assign({}, state.server, {
          configured: Boolean(data.configured),
          freeModel: typeof data.freeModel === 'string' && data.freeModel ? data.freeModel : null,
          geminiConfigured: Boolean(data.geminiConfigured),
          geminiModel: typeof data.geminiModel === 'string' && data.geminiModel ? data.geminiModel : null,
          model: typeof data.model === 'string' && data.model ? data.model : state.server.model,
          maxMessageChars: Number(data.maxMessageChars) || state.server.maxMessageChars,
          maxMessages: Number(data.maxMessages) || state.server.maxMessages
        });
        if (!state.settings.model) state.settings.model = state.server.model;
        el.modelInput.value = state.settings.model;
        updateKeyState();
        renderMessages();
      }
    } catch { /* offline: server-key state unknown, UI still works */ }

    el.input.focus();
  }

  init();
})();
