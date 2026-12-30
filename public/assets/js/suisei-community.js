/**
 * SuiiKawaii Social Community SDK (Facebook-Style Reactions w/ Auto-Close Dock,
 * Infinite Back-and-Forth Threaded Replies w/ @Mentions, Live Searchable Online GIF Picker,
 * Emoji Picker, Image Upload/URL, Messenger-Style Notification Center & Direct Email)
 */
(() => {
  if (window.__suiseiCommunityLoaded) return;
  window.__suiseiCommunityLoaded = true;

  const CLIENT_ID_KEY = 'sui-client-id-v1';
  const PROFILE_KEY = 'sui-comment-profile-v1';
  const ADMIN_KEY_STORAGE = 'sui-admin-key-v1';
  const READ_NOTIFS_KEY = 'sui-read-notifs-v1';
  const LOCAL_DB_KEY = 'sui-local-community-db-v2';

  const POST_REACTIONS = {
    like:    { emoji: '👍', label: 'Like',    color: '#38bdf8' },
    love:    { emoji: '❤️', label: 'Love',    color: '#fb7185' },
    stellar: { emoji: '☄️', label: 'Stellar', color: '#fde047' },
    fire:    { emoji: '🔥', label: 'Fire',    color: '#fb923c' },
    haha:    { emoji: '😆', label: 'Haha',    color: '#facc15' },
    wow:     { emoji: '😮', label: 'Wow',     color: '#c084fc' },
  };

  const CMT_REACTIONS = ['like', 'love', 'stellar', 'haha', 'wow'];

  const EMOJI_PALETTE = [
    '☄️','💙','✨','🪓','🔥','😂','🥰','😮','😢','🙌','👏','🧠',
    '🚩','💻','🛡️','🎉','💯','🫶','🎶','🎤','⭐','👑','😍','🤔',
    '😎','🥳','🤯','💀','⚡','🌌','🌠','💎','🍎','🎀','🎯','🔑',
    '🐧','👾','🤖','📌','✅','❌','👀','🫡','🙏','🩵','💜','💛',
  ];

  const SUISEI_GIFS = [
    { url: '/assets/wink.gif', label: 'Suisei Wink' },
    { url: '/assets/wah.gif', label: 'Suisei Wah' },
    { url: '/assets/ringo.gif', label: 'Suisei Ringo' },
    { url: '/assets/images/advice/suihi.gif', label: 'Suisei Hi' },
    { url: '/assets/images/advice/cinema.gif', label: 'Absolute Suinema' },
    { url: '/assets/images/suisei/chibi.gif', label: 'Suisei Chibi' },
    { url: '/assets/images/aboutme/suisei.gif', label: 'Hoshimachi Suisei' },
    { url: '/assets/images/aboutme/hecker.gif', label: 'Hecker' },
    { url: '/assets/images/aboutme/imin.gif', label: "I'm In Hacker" },
    { url: '/assets/images/bandit/suipad.gif', label: 'Suipad' },
    { url: '/assets/images/linux/suimaid.gif', label: 'Suimaid' },
    { url: '/assets/images/linux/suffer.gif', label: 'Suffer' },
    { url: '/assets/images/markdown/suii.gif', label: 'Suii' },
    { url: '/assets/images/homelab/Suiw.gif', label: 'Suiw' },
    { url: '/assets/images/picoctf/suisei-1.gif', label: 'Suisei 1' },
    { url: '/assets/images/picoctf/suisei-2.gif', label: 'Suisei 2' },
    { url: '/assets/images/picoctf/suisei-3.gif', label: 'Suisei 3' },
    { url: '/assets/images/picoctf/suisei-4.gif', label: 'Suisei 4' },
    { url: '/assets/images/picoctf/suisei-5.gif', label: 'Suisei 5' },
    { url: '/assets/images/picoctf/suisei-6.gif', label: 'Suisei 6' },
  ];

  // Live online GIF mood tabs (Suisei local pack + GIPHY Live Trending & Search + Tenor Worker proxy!)
  const GIF_MOOD_CHIPS = [
    { key: 'suisei', label: '☄️ Suisei' },
    { key: 'trending', label: '🔥 Trending' },
    { key: 'hololive', label: '🌟 Hololive' },
    { key: 'laugh', label: '😂 Laugh' },
    { key: 'dance', label: '💃 Dance' },
    { key: 'clap', label: '👏 Clap' },
    { key: 'thumbs up', label: '👍 Good' },
    { key: 'cat', label: '🐱 Cat' },
    { key: 'hacker', label: '💻 Hacker' },
    { key: 'anime happy', label: '✨ Anime' },
    { key: 'shocked', label: '😮 Shock' },
    { key: 'cry', label: '😭 Cry' },
  ];

  // Official GIPHY public web SDK key (200 OK, Access-Control-Allow-Origin: * in Chrome!)
  const GIPHY_PUB_KEY = 'sXpGFDGZs0Dv1mmNFvYaGUvYwKX0PWIh';
  const OTAKU_REACTIONS = new Set([
    'happy', 'laugh', 'dance', 'clap', 'hug', 'cry', 'wink', 'wave', 'blush',
    'confused', 'cool', 'celebrate', 'cheers', 'facepalm', 'love', 'mad', 'no', 'pat', 'pout', 'sad', 'shrug', 'shy', 'sleep', 'smile', 'smug', 'surprised', 'thumbsup',
  ]);

  const gifCache = new Map();

  async function searchOnlineGifs(query) {
    const raw = String(query || '').trim();
    const low = raw.toLowerCase();

    if (!low || low === 'suisei') {
      const base = getApiBase();
      if (base) {
        try {
          const r = await fetch(`${base}/api/gifs/search?q=${encodeURIComponent('hoshimachi suisei')}`);
          if (r.ok) {
            const d = await r.json();
            if (Array.isArray(d.gifs) && d.gifs.length) return [...SUISEI_GIFS.slice(0, 8), ...d.gifs];
          }
        } catch {}
      }
      return SUISEI_GIFS;
    }

    if (gifCache.has(low)) return gifCache.get(low);

    const out = [];
    const seen = new Set();
    const pushItem = (url, preview, label) => {
      if (!url || seen.has(url)) return;
      seen.add(url);
      out.push({ url, preview: preview || url, label: label || raw });
    };

    // Include matching local Suisei/hacker GIFs at the top if query matches them
    for (const g of SUISEI_GIFS) {
      if (g.label.toLowerCase().includes(low)) pushItem(g.url, g.url, g.label);
    }

    // 1. If Cloudflare Worker is active -> query Tenor server-side
    const base = getApiBase();
    if (base && low !== 'trending') {
      try {
        const r = await fetch(`${base}/api/gifs/search?q=${encodeURIComponent(raw)}`);
        if (r.ok) {
          const d = await r.json();
          for (const g of d.gifs || []) pushItem(g.url, g.url, g.label);
        }
      } catch {}
    }

    // 2. Live GIPHY Search / Trending (works directly in Chrome with ACAO: *!)
    if (out.length < 12) {
      try {
        const endpoint = low === 'trending'
          ? `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_PUB_KEY}&limit=20&rating=pg-13`
          : `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_PUB_KEY}&q=${encodeURIComponent(raw)}&limit=20&rating=pg-13&lang=en`;
        const r = await fetch(endpoint);
        if (r.ok) {
          const d = await r.json();
          for (const item of d?.data || []) {
            const full = item?.images?.fixed_width?.url || item?.images?.downsized_medium?.url || item?.images?.original?.url;
            const preview = item?.images?.fixed_width_small?.url || full;
            const title = (item?.title || raw).replace(/\s+GIF$/i, '').trim() || raw;
            if (full) pushItem(full, preview, title);
          }
        }
      } catch {}
    }

    // 3. Fallback to otakugifs.xyz (200 OK, ACAO: *) if GIPHY is ever rate-limited
    if (!out.length) {
      const cat = OTAKU_REACTIONS.has(low) ? low : 'happy';
      try {
        const r = await fetch(`https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(cat)}`);
        if (r.ok) {
          const d = await r.json();
          if (d?.url) pushItem(d.url, d.url, cat);
        }
      } catch {}
    }

    if (out.length) gifCache.set(low, out);
    return out;
  }

  function getApiBase() {
    return (document.body?.getAttribute('data-community-api') || '').replace(/\/+$/, '');
  }

  function getClientId() {
    try {
      let id = localStorage.getItem(CLIENT_ID_KEY);
      if (!id) {
        id = crypto?.randomUUID?.() || `u-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        localStorage.setItem(CLIENT_ID_KEY, id);
      }
      return id;
    } catch {
      return 'anon-client';
    }
  }

  function getProfile() {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch { return {}; }
  }
  function saveProfile(name, email) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: name || '', email: email || '' })); } catch {}
  }

  function getAdminKey() {
    try { return sessionStorage.getItem(ADMIN_KEY_STORAGE) || ''; } catch { return ''; }
  }
  function setAdminKey(k) {
    try {
      if (k) sessionStorage.setItem(ADMIN_KEY_STORAGE, k);
      else sessionStorage.removeItem(ADMIN_KEY_STORAGE);
    } catch {}
  }

  function getReadSet() {
    try { return new Set(JSON.parse(localStorage.getItem(READ_NOTIFS_KEY) || '[]')); } catch { return new Set(); }
  }
  function saveReadSet(set) {
    try { localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify([...set].slice(-200))); } catch {}
  }

  function loadLocalDb() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_DB_KEY) || 'null');
      if (raw && Array.isArray(raw.comments)) return raw;
    } catch {}
    const seeded = {
      comments: [],
      commentReacts: {},
      reactions: {},
      myReaction: {},
      notifications: [
        {
          id: 'welcome-notif-1',
          type: 'comment',
          actorName: 'SuiiKawaii',
          isForMe: false,
          postSlug: 'ai-agents-mcp-security-playbook',
          postTitle: 'AI Agents & MCP Security Playbook (2026)',
          commentId: '',
          preview: 'Drop a comment, emoji, GIF, or photo on any post — no GitHub login needed! ☄️',
          createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
        },
      ],
      subscribers: {},
    };
    saveLocalDb(seeded);
    return seeded;
  }

  function saveLocalDb(db) {
    try {
      localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
      return true;
    } catch {
      return false;
    }
  }

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeNotifHref(postSlug, commentId) {
    const cleanSlug = String(postSlug || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const cleanCid = String(commentId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const hash = cleanCid ? `#comment-${cleanCid}` : '#comments';
    if (cleanSlug === 'about') return `/about/${hash}`;
    if (!cleanSlug) return '/';
    return `/posts/${encodeURIComponent(cleanSlug)}/${hash}`;
  }

  function formatBody(text) {
    return esc(text)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  }

  function timeAgo(iso) {
    const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diff < 15) return 'just now';
    if (diff < 60) return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  }

  function avatarHue(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  }

  function sanitizeClientMedia(raw) {
    const s = String(raw || '').trim();
    if (!s) return { url: '', kind: '' };
    if (s.startsWith('/assets/') && !s.includes('..') && !/[\s"'<>\\]/.test(s) && s.length < 300) {
      return { url: s, kind: /\.gif$/i.test(s) ? 'gif' : 'image' };
    }
    if (/^https:\/\/[^\s"'<>]+$/i.test(s) && s.length < 600) {
      return { url: s, kind: /\.gif(\?|$)/i.test(s) ? 'gif' : 'image' };
    }
    if (/^data:image\/(webp|jpeg|jpg|png|gif);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length <= 260000) {
      return { url: s, kind: s.startsWith('data:image/gif') ? 'gif' : 'image' };
    }
    return { url: '', kind: '' };
  }

  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Please select an image file'));
        return;
      }
      if (file.type === 'image/gif' && file.size <= 200 * 1024) {
        const rd = new FileReader();
        rd.onload = () => resolve({ url: String(rd.result || ''), kind: 'gif' });
        rd.onerror = () => reject(new Error('Failed to read GIF'));
        rd.readAsDataURL(file);
        return;
      }
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 640;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            const scale = maxDim / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/webp', 0.78);
          if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', 0.8);
          resolve({ url: out, kind: 'image' });
        };
        img.onerror = () => reject(new Error('Invalid image file'));
        img.src = String(rd.result || '');
      };
      rd.onerror = () => reject(new Error('Failed to read file'));
      rd.readAsDataURL(file);
    });
  }

  /* ---- Live Messenger-Style Notification Toast ---- */
  function showNotifToast(notif) {
    const stack = document.getElementById('sui-notif-toast-stack');
    if (!stack || !notif) return;

    const iconMap = { reply: '↩️', comment: '💬', like: '❤️', reaction: '☄️' };
    const actionMap = {
      reply: 'replied on',
      comment: 'commented on',
      like: 'reacted to a comment on',
      reaction: `${notif.preview || 'reacted'} on`,
    };
    const href = safeNotifHref(notif.postSlug, notif.commentId);

    const toast = document.createElement('a');
    toast.className = 'sui-toast';
    toast.href = href;
    toast.innerHTML = `
      <span class="st-ic ${esc(notif.type)}">${iconMap[notif.type] || '🔔'}</span>
      <div class="st-body">
        <div class="st-line"><strong>${esc(notif.actorName)}</strong> ${esc(actionMap[notif.type] || 'interacted on')} <span class="st-post">${esc(notif.postTitle)}</span></div>
        ${notif.type !== 'reaction' && notif.preview ? `<div class="st-prev">“${esc(notif.preview)}”</div>` : ''}
      </div>
    `;
    stack.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('in'));
    setTimeout(() => {
      toast.classList.remove('in');
      setTimeout(() => toast.remove(), 260);
    }, 4400);
  }

  /* ---- Unified API (Cloudflare Worker D1 OR Local Interactive Mode) ---- */
  const api = {
    isRemote() { return Boolean(getApiBase()); },

    async getEngagement(slug) {
      const base = getApiBase();
      const clientId = getClientId();
      if (base) {
        const res = await fetch(`${base}/api/posts/${encodeURIComponent(slug)}/engagement?clientId=${encodeURIComponent(clientId)}`);
        if (!res.ok) throw new Error('Failed to load engagement');
        return res.json();
      }
      const db = loadLocalDb();
      const reactions = { like: 0, love: 0, stellar: 0, fire: 0, haha: 0, wow: 0, ...(db.reactions[slug] || {}) };
      const myReaction = db.myReaction[slug] || null;
      const comments = db.comments
        .filter((c) => c.postSlug === slug)
        .map((c) => {
          const counts = {};
          let mine = null;
          for (const [k, rk] of Object.entries(db.commentReacts || {})) {
            if (!rk) continue;
            const sep = k.indexOf(':');
            if (sep > 0 && k.slice(0, sep) === c.id) {
              counts[rk] = (counts[rk] || 0) + 1;
              if (k.slice(sep + 1) === clientId) mine = rk;
            }
          }
          const total = Object.values(counts).reduce((a, b) => a + b, 0);
          return { ...c, likes: total, reactions: counts, myReaction: mine };
        });
      return { reactions, myReaction, comments };
    },

    async setPostReaction(slug, postTitle, key) {
      const base = getApiBase();
      const clientId = getClientId();
      const prof = getProfile();
      const actorName = getAdminKey() ? 'SuiiKawaii' : (prof.name || 'A reader');

      if (base) {
        const res = await fetch(`${base}/api/posts/${encodeURIComponent(slug)}/react`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, clientId, actorName, postTitle }),
        });
        if (!res.ok) throw new Error('Failed to react');
        const data = await res.json();
        await refreshNotifications(Boolean(data.myReaction));
        return data;
      }

      const db = loadLocalDb();
      db.reactions[slug] = { like: 0, love: 0, stellar: 0, fire: 0, haha: 0, wow: 0, ...(db.reactions[slug] || {}) };
      const prev = db.myReaction[slug] || null;
      let next = key;

      if (prev === key) {
        db.reactions[slug][prev] = Math.max(0, (db.reactions[slug][prev] || 0) - 1);
        next = null;
      } else {
        if (prev) db.reactions[slug][prev] = Math.max(0, (db.reactions[slug][prev] || 0) - 1);
        db.reactions[slug][key] = (db.reactions[slug][key] || 0) + 1;
      }
      db.myReaction[slug] = next;

      let createdNotif = null;
      if (next) {
        const meta = POST_REACTIONS[next];
        createdNotif = {
          id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'reaction',
          actorName,
          isForMe: false,
          postSlug: slug,
          postTitle,
          commentId: '',
          preview: `reacted ${meta ? `${meta.emoji} ${meta.label}` : next}`,
          createdAt: new Date().toISOString(),
        };
        db.notifications.unshift(createdNotif);
        db.notifications = db.notifications.slice(0, 40);
      }
      saveLocalDb(db);
      await refreshNotifications(false);
      if (createdNotif) showNotifToast(createdNotif);
      return { reactions: db.reactions[slug], myReaction: next };
    },

    async postComment({ slug, postTitle, parentId, replyToId, replyToName, authorName, authorEmail, body, mediaUrl }) {
      const base = getApiBase();
      const clientId = getClientId();
      const adminKey = getAdminKey();
      const media = sanitizeClientMedia(mediaUrl);
      saveProfile(authorName, authorEmail);

      if (base) {
        const headers = { 'Content-Type': 'application/json' };
        if (adminKey) headers['X-Admin-Key'] = adminKey;
        const res = await fetch(`${base}/api/posts/${encodeURIComponent(slug)}/comments`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            postTitle,
            parentId: parentId || null,
            replyToId: replyToId || parentId || null,
            replyToName: replyToName || '',
            authorName,
            authorEmail,
            clientId,
            body,
            mediaUrl: media.url,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to post comment');
        await refreshNotifications(true);
        return data.comment;
      }

      const db = loadLocalDb();
      const isAdmin = Boolean(adminKey);
      const finalName = isAdmin ? 'SuiiKawaii' : authorName.trim();
      const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const cleanBody = String(body || '').trim();
      const comment = {
        id,
        postSlug: slug,
        postTitle,
        parentId: parentId || null,
        replyToName: replyToName || '',
        authorName: finalName,
        isAdmin,
        body: cleanBody,
        mediaUrl: media.url,
        mediaKind: media.kind,
        likes: 0,
        reactions: {},
        myReaction: null,
        createdAt: nowIso,
      };
      db.comments.push(comment);

      const preview = cleanBody
        ? `${replyToName ? '@' + replyToName + ' ' : ''}${cleanBody}`.slice(0, 100)
        : media.kind === 'gif'
          ? `${replyToName ? '@' + replyToName + ' ' : ''}sent a GIF 🎞️`
          : `${replyToName ? '@' + replyToName + ' ' : ''}shared an image 🖼️`;

      const notif = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: parentId ? 'reply' : 'comment',
        actorName: finalName,
        isForMe: Boolean(parentId),
        postSlug: slug,
        postTitle,
        commentId: id,
        preview,
        createdAt: nowIso,
      };
      db.notifications.unshift(notif);
      db.notifications = db.notifications.slice(0, 40);
      if (!saveLocalDb(db)) throw new Error('Browser storage full — try a smaller image or GIF URL');
      await refreshNotifications(false);
      showNotifToast(notif);
      return comment;
    },

    async reactComment(commentId, slug, postTitle, reactionKey = 'like') {
      const base = getApiBase();
      const clientId = getClientId();
      const prof = getProfile();
      const actorName = getAdminKey() ? 'SuiiKawaii' : (prof.name || 'Someone');

      if (base) {
        const res = await fetch(`${base}/api/comments/${encodeURIComponent(commentId)}/like`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId, actorName, reactionKey }),
        });
        if (!res.ok) throw new Error('Failed to react to comment');
        return res.json();
      }

      const db = loadLocalDb();
      const cmt = db.comments.find((c) => c.id === commentId);
      if (!cmt) return { myReaction: null, likes: 0, reactions: {} };
      db.commentReacts = db.commentReacts || {};
      const k = `${commentId}:${clientId}`;
      const prev = db.commentReacts[k] || null;
      const next = prev === reactionKey ? null : reactionKey;
      if (next) db.commentReacts[k] = next;
      else delete db.commentReacts[k];

      const counts = {};
      for (const [ck, rk] of Object.entries(db.commentReacts)) {
        if (!rk) continue;
        const sep = ck.indexOf(':');
        if (sep > 0 && ck.slice(0, sep) === commentId) counts[rk] = (counts[rk] || 0) + 1;
      }
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      cmt.likes = total;

      if (next) {
        const meta = POST_REACTIONS[next];
        const notif = {
          id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'like',
          actorName,
          isForMe: true,
          postSlug: slug,
          postTitle,
          commentId,
          preview: `${meta?.emoji || '👍'} · ${(cmt.body || 'your comment').slice(0, 68)}`,
          createdAt: new Date().toISOString(),
        };
        db.notifications.unshift(notif);
        db.notifications = db.notifications.slice(0, 40);
        showNotifToast(notif);
      }
      saveLocalDb(db);
      await refreshNotifications(false);
      return { myReaction: next, likes: total, reactions: counts };
    },

    async deleteComment(commentId) {
      const base = getApiBase();
      const adminKey = getAdminKey();
      if (base) {
        const res = await fetch(`${base}/api/comments/${encodeURIComponent(commentId)}`, {
          method: 'DELETE',
          headers: { 'X-Admin-Key': adminKey },
        });
        if (!res.ok) throw new Error('Unauthorized or delete failed');
        return true;
      }
      const db = loadLocalDb();
      db.comments = db.comments.filter((c) => c.id !== commentId && c.parentId !== commentId);
      saveLocalDb(db);
      return true;
    },

    async getNotifications() {
      const base = getApiBase();
      const clientId = getClientId();
      if (base) {
        try {
          const res = await fetch(`${base}/api/notifications?clientId=${encodeURIComponent(clientId)}`);
          if (res.ok) return (await res.json()).notifications || [];
        } catch {}
      }
      return loadLocalDb().notifications || [];
    },

    async subscribe(email) {
      const base = getApiBase();
      if (base) {
        const res = await fetch(`${base}/api/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Subscribe failed');
        return data;
      }
      const db = loadLocalDb();
      db.subscribers[email.toLowerCase()] = { status: 'active', updatedAt: new Date().toISOString() };
      saveLocalDb(db);
      return { ok: true, status: 'active', email, mode: 'local' };
    },

    async unsubscribe(email) {
      const base = getApiBase();
      if (base) {
        const res = await fetch(`${base}/api/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unsubscribe failed');
        return data;
      }
      const db = loadLocalDb();
      if (email) db.subscribers[email.toLowerCase()] = { status: 'unsubscribed', updatedAt: new Date().toISOString() };
      saveLocalDb(db);
      return { ok: true, status: 'unsubscribed', email, mode: 'local' };
    },
  };

  /* ---- Notification Center Rendering ---- */
  let cachedNotifs = [];
  let activeNotifFilter = 'all';

  function renderNotifications() {
    const badge = document.getElementById('notif-badge');
    const list = document.getElementById('notif-list');
    const readSet = getReadSet();

    const unreadCount = cachedNotifs.filter((n) => !readSet.has(n.id)).length;
    if (badge) {
      badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
      badge.hidden = unreadCount === 0;
    }

    if (!list) return;
    const filtered = cachedNotifs.filter((n) => {
      if (activeNotifFilter === 'all') return true;
      if (activeNotifFilter === 'replies') return n.type === 'reply' || n.type === 'like';
      if (activeNotifFilter === 'comments') return n.type === 'comment';
      if (activeNotifFilter === 'reactions') return n.type === 'reaction';
      return true;
    });

    if (!filtered.length) {
      list.innerHTML = '<div class="notif-empty">No notifications here yet ☄️</div>';
      return;
    }

    const iconMap = { reply: '↩️', comment: '💬', like: '❤️', reaction: '☄️' };
    const verbMap = {
      reply: 'replied on',
      comment: 'commented on',
      like: 'reacted to a comment on',
      reaction: 'reacted on',
    };

    list.innerHTML = filtered
      .map((n) => {
        const unread = !readSet.has(n.id);
        const href = safeNotifHref(n.postSlug, n.commentId);
        return `
          <a class="notif-item ${unread ? 'is-unread' : ''}" href="${esc(href)}" data-notif-id="${esc(n.id)}">
            <span class="ni-badge ${esc(n.type)}">${iconMap[n.type] || '🔔'}</span>
            <div class="ni-copy">
              <div class="ni-text"><strong>${esc(n.actorName)}</strong> ${verbMap[n.type] || 'updated'} <span class="ni-post">${esc(n.postTitle)}</span></div>
              ${n.preview ? `<div class="ni-prev">${esc(n.preview)}</div>` : ''}
              <div class="ni-time">${timeAgo(n.createdAt)}${n.isForMe ? ' · For you' : ''}</div>
            </div>
            ${unread ? '<span class="ni-dot" aria-hidden="true"></span>' : ''}
          </a>
        `;
      })
      .join('');

    list.querySelectorAll('.notif-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-notif-id');
        if (id) {
          const rs = getReadSet();
          rs.add(id);
          saveReadSet(rs);
          renderNotifications();
        }
        document.getElementById('notif-popover')?.classList.remove('open');
      });
    });
  }

  async function refreshNotifications(toastNewest = false) {
    const prevTop = cachedNotifs[0]?.id;
    cachedNotifs = await api.getNotifications();
    renderNotifications();
    if (toastNewest && cachedNotifs[0] && cachedNotifs[0].id !== prevTop) {
      showNotifToast(cachedNotifs[0]);
    }
  }

  function bindNotificationCenter() {
    const bellBtn = document.getElementById('open-notif-center');
    const pop = document.getElementById('notif-popover');
    const markAll = document.getElementById('notif-mark-all');
    const openEmailBtn = document.getElementById('notif-open-email');

    if (bellBtn && !bellBtn.dataset.bound) {
      bellBtn.dataset.bound = '1';
      bellBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !pop?.classList.contains('open');
        pop?.classList.toggle('open', willOpen);
        if (willOpen) {
          window.suiseiSfx?.play('tab');
          refreshNotifications(false);
        }
      });
    }

    if (pop && !pop.dataset.bound) {
      pop.dataset.bound = '1';
      pop.querySelectorAll('[data-nf]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeNotifFilter = btn.getAttribute('data-nf') || 'all';
          pop.querySelectorAll('[data-nf]').forEach((b) => b.classList.toggle('active', b === btn));
          renderNotifications();
        });
      });
    }

    if (markAll && !markAll.dataset.bound) {
      markAll.dataset.bound = '1';
      markAll.addEventListener('click', () => {
        const rs = getReadSet();
        cachedNotifs.forEach((n) => rs.add(n.id));
        saveReadSet(rs);
        renderNotifications();
        window.suiseiSfx?.play('pop');
      });
    }

    if (openEmailBtn && !openEmailBtn.dataset.bound) {
      openEmailBtn.dataset.bound = '1';
      openEmailBtn.addEventListener('click', () => {
        pop?.classList.remove('open');
        window.openSubscribeModal?.();
      });
    }

    if (!window.__suiNotifOutsideBound) {
      window.__suiNotifOutsideBound = true;
      document.addEventListener('click', (e) => {
        const p = document.getElementById('notif-popover');
        const b = document.getElementById('open-notif-center');
        if (p?.classList.contains('open') && !p.contains(e.target) && !b?.contains(e.target)) {
          p.classList.remove('open');
        }
        const sp = document.getElementById('fb-share-pop');
        const sb = document.getElementById('fb-share-toggle');
        if (sp?.classList.contains('open') && !sp.contains(e.target) && !sb?.contains(e.target)) {
          sp.classList.remove('open');
        }
        // Close any open Emoji/GIF/Photo picker when clicking outside its composer shell!
        document.querySelectorAll('[data-composer-shell]').forEach((sh) => {
          const pp = sh.querySelector('[data-picker-pop]');
          if (pp && !pp.hidden && !sh.contains(e.target)) {
            sh.__closePicker?.();
          }
        });
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          document.querySelectorAll('[data-composer-shell]').forEach((sh) => sh.__closePicker?.());
          document.getElementById('fb-share-pop')?.classList.remove('open');
        }
      });
    }
    refreshNotifications(false);
  }

  /* ---- Reusable Rich Composer Shell (Emoji · Online Searchable GIFs · Photo Upload/URL) ---- */
  function bindComposerShell(shell) {
    const textarea = shell.querySelector('textarea');
    const previewBox = shell.querySelector('.cmt-media-preview');
    const previewImg = shell.querySelector('.cmp-img');
    const removeBtn = shell.querySelector('.cmp-remove');
    const pickerPop = shell.querySelector('[data-picker-pop]');
    const fileInput = shell.querySelector('[data-file-input]');

    let attachedMediaUrl = '';
    let activePicker = null;
    let gifSearchTimer = null;
    let gifReqSeq = 0;

    function setMedia(url) {
      attachedMediaUrl = url || '';
      if (previewBox && previewImg) {
        if (attachedMediaUrl) {
          previewImg.src = attachedMediaUrl;
          previewBox.hidden = false;
        } else {
          previewImg.src = '';
          previewBox.hidden = true;
        }
      }
    }

    function closePicker() {
      activePicker = null;
      if (gifSearchTimer) { clearTimeout(gifSearchTimer); gifSearchTimer = null; }
      if (pickerPop) {
        pickerPop.hidden = true;
        pickerPop.innerHTML = '';
      }
      shell.querySelectorAll('.cmt-tool-btn').forEach((b) => b.classList.remove('active'));
    }
    shell.__closePicker = closePicker;

    function insertAtCaret(str) {
      if (!textarea) return;
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      textarea.value = textarea.value.slice(0, start) + str + textarea.value.slice(end);
      textarea.selectionStart = textarea.selectionEnd = start + str.length;
      textarea.focus();
    }

    async function loadGifGrid(query, gridEl) {
      if (!gridEl) return;
      const seq = ++gifReqSeq;
      gridEl.innerHTML = '<div class="gif-loading">Searching GIFs… ☄️</div>';
      const items = await searchOnlineGifs(query);
      if (seq !== gifReqSeq || activePicker !== 'gif') return;
      if (!items.length) {
        gridEl.innerHTML = '<div class="gif-loading">No GIFs matched — try happy, dance, bonk, hug, laugh, or paste a GIF URL below!</div>';
        return;
      }
      gridEl.innerHTML = items
        .map((g) => `<button type="button" class="gif-tile" data-gif="${esc(g.url)}" title="${esc(g.label)}"><img src="${esc(g.preview || g.url)}" alt="${esc(g.label)}" loading="lazy" /><span>${esc(g.label)}</span></button>`)
        .join('');
      gridEl.querySelectorAll('.gif-tile').forEach((btn) => {
        btn.addEventListener('click', () => {
          setMedia(btn.getAttribute('data-gif'));
          window.suiseiSfx?.play('pop');
          closePicker();
        });
      });
    }

    function openPicker(kind) {
      if (!pickerPop) return;
      if (activePicker === kind) {
        closePicker();
        return;
      }
      activePicker = kind;
      shell.querySelectorAll('.cmt-tool-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-pick') === kind));
      pickerPop.hidden = false;

      if (kind === 'emoji') {
        pickerPop.innerHTML = `
          <div class="picker-head"><span>Emoji</span><button type="button" class="picker-x">&times;</button></div>
          <div class="emoji-grid">${EMOJI_PALETTE.map((em) => `<button type="button" class="em-btn" data-em="${em}">${em}</button>`).join('')}</div>
        `;
        pickerPop.querySelectorAll('.em-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            insertAtCaret(btn.getAttribute('data-em') || '');
            window.suiseiSfx?.play('pop');
          });
        });
      } else if (kind === 'gif') {
        pickerPop.innerHTML = `
          <div class="picker-head">
            <span>Search GIFs · GIPHY &amp; Suisei</span>
            <button type="button" class="picker-x">&times;</button>
          </div>
          <div class="gif-search-bar">
            <input type="text" class="gif-search-in" placeholder="Search any GIF… (suisei, cat, dance, hacker, meme…)" autocomplete="off" />
            <button type="button" class="gif-search-go" aria-label="Search GIFs">🔍</button>
          </div>
          <div class="gif-mood-row">
            ${GIF_MOOD_CHIPS.map((m, i) => `<button type="button" class="gif-mood-chip ${i === 0 ? 'active' : ''}" data-mood="${esc(m.key)}">${esc(m.label)}</button>`).join('')}
          </div>
          <div class="gif-grid" data-gif-grid></div>
          <div class="picker-url-row">
            <input type="url" class="picker-url-in" placeholder="Or paste any GIF URL (https://…)" />
            <button type="button" class="picker-url-go">Add</button>
          </div>
        `;
        const gridEl = pickerPop.querySelector('[data-gif-grid]');
        const searchIn = pickerPop.querySelector('.gif-search-in');
        const searchGoBtn = pickerPop.querySelector('.gif-search-go');
        const moodBtns = pickerPop.querySelectorAll('.gif-mood-chip');

        loadGifGrid('suisei', gridEl);

        const runGifSearch = () => {
          if (gifSearchTimer) { clearTimeout(gifSearchTimer); gifSearchTimer = null; }
          const val = (searchIn?.value || '').trim();
          moodBtns.forEach((b) => b.classList.toggle('active', !val && b.getAttribute('data-mood') === 'suisei'));
          loadGifGrid(val || 'suisei', gridEl);
        };

        moodBtns.forEach((btn) => {
          btn.addEventListener('click', () => {
            const m = btn.getAttribute('data-mood') || 'suisei';
            moodBtns.forEach((b) => b.classList.toggle('active', b === btn));
            if (searchIn) searchIn.value = m === 'suisei' ? '' : m;
            loadGifGrid(m, gridEl);
          });
        });

        searchIn?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            runGifSearch();
          }
        });
        searchGoBtn?.addEventListener('click', runGifSearch);
        searchIn?.addEventListener('input', () => {
          if (gifSearchTimer) clearTimeout(gifSearchTimer);
          gifSearchTimer = setTimeout(runGifSearch, 340);
        });

        const urlIn = pickerPop.querySelector('.picker-url-in');
        const attachUrl = () => {
          const val = sanitizeClientMedia(urlIn?.value);
          if (val.url) {
            setMedia(val.url);
            window.suiseiSfx?.play('pop');
            closePicker();
          }
        };
        urlIn?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); attachUrl(); } });
        pickerPop.querySelector('.picker-url-go')?.addEventListener('click', attachUrl);
        setTimeout(() => searchIn?.focus(), 20);
      } else if (kind === 'photo') {
        pickerPop.innerHTML = `
          <div class="picker-head"><span>Attach Image</span><button type="button" class="picker-x">&times;</button></div>
          <div class="photo-pick-body">
            <button type="button" class="photo-upload-btn">📁 Upload from device</button>
            <div class="picker-url-row">
              <input type="url" class="picker-url-in" placeholder="Or paste image URL (https://…)" />
              <button type="button" class="picker-url-go">Attach</button>
            </div>
          </div>
        `;
        pickerPop.querySelector('.photo-upload-btn')?.addEventListener('click', () => fileInput?.click());
        const urlIn = pickerPop.querySelector('.picker-url-in');
        const attachUrl = () => {
          const val = sanitizeClientMedia(urlIn?.value);
          if (val.url) {
            setMedia(val.url);
            window.suiseiSfx?.play('pop');
            closePicker();
          }
        };
        urlIn?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); attachUrl(); } });
        pickerPop.querySelector('.picker-url-go')?.addEventListener('click', attachUrl);
      }
      pickerPop.querySelector('.picker-x')?.addEventListener('click', closePicker);
    }

    shell.querySelectorAll('.cmt-tool-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openPicker(btn.getAttribute('data-pick'));
      });
    });

    fileInput?.addEventListener('change', async () => {
      const f = fileInput.files?.[0];
      if (!f) return;
      try {
        const res = await compressImageFile(f);
        setMedia(res.url);
        window.suiseiSfx?.play('pop');
        closePicker();
      } catch (err) {
        alert(err?.message || 'Could not load image');
      } finally {
        fileInput.value = '';
      }
    });

    removeBtn?.addEventListener('click', () => setMedia(''));

    return {
      getMedia: () => attachedMediaUrl,
      clearMedia: () => { setMedia(''); closePicker(); },
    };
  }

  /* ---- Facebook-Style Post Reactions (Auto-Closes Immediately on Pick!) & Share Bar ---- */
  let currentPostReaction = null;

  function renderFbReactions(counts, myKey) {
    currentPostReaction = myKey || null;
    const summaryEl = document.getElementById('fb-react-summary');
    const mainBtn = document.getElementById('fb-react-main-btn');
    const mainIc = document.getElementById('fb-react-main-ic');
    const mainLbl = document.getElementById('fb-react-main-lbl');

    const entries = Object.entries(counts || {})
      .filter(([, v]) => Number(v) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]));
    const total = entries.reduce((sum, [, v]) => sum + Number(v), 0);

    if (summaryEl) {
      if (!total) {
        summaryEl.innerHTML = `<span class="fb-react-empty">Be the first to react ☄️</span>`;
      } else {
        const top3 = entries.slice(0, 3);
        const breakdown = entries
          .map(([k, v]) => `${POST_REACTIONS[k]?.emoji || ''} ${POST_REACTIONS[k]?.label || k}: ${v}`)
          .join(' · ');
        summaryEl.innerHTML = `
          <span class="fb-emoji-stack" title="${esc(breakdown)}">
            ${top3.map(([k]) => `<span class="fb-stack-em r-${esc(k)}">${POST_REACTIONS[k]?.emoji || '👍'}</span>`).join('')}
          </span>
          <span class="fb-react-total" title="${esc(breakdown)}">${total}</span>
        `;
      }
    }

    if (mainBtn && mainIc && mainLbl) {
      const meta = currentPostReaction ? POST_REACTIONS[currentPostReaction] : null;
      mainBtn.classList.toggle('is-reacted', Boolean(meta));
      mainBtn.setAttribute('aria-pressed', String(Boolean(meta)));
      mainBtn.style.setProperty('--fb-react-color', meta?.color || '');
      mainIc.textContent = meta ? meta.emoji : '👍';
      mainLbl.textContent = meta ? meta.label : 'Like';
    }

    document.querySelectorAll('.fb-dock-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-fb-react') === currentPostReaction);
    });
  }

  function syncCommentCountBadge(n) {
    const c1 = document.getElementById('cmt-count');
    const c2 = document.getElementById('fb-cmt-stat-cnt');
    if (c1) c1.textContent = String(n);
    if (c2) c2.textContent = String(n);
  }

  function initShareBar() {
    const card = document.querySelector('.fb-engage-card');
    if (!card || card.dataset.commBound) return;
    card.dataset.commBound = '1';
    currentPostReaction = null;

    const slug = card.getAttribute('data-post-slug') || location.pathname.replace(/^\/+|\/+$/g, '');
    const postTitle = card.getAttribute('data-post-title') || document.title;
    const reactWrap = document.getElementById('fb-react-wrap');
    const mainReactBtn = document.getElementById('fb-react-main-btn');
    let postDockDismissedAt = 0;

    // Cooldown prevents instant pointerleave fired when elevated dock disappears from reopening it!
    reactWrap?.addEventListener('pointerleave', () => {
      if (Date.now() - postDockDismissedAt < 380) return;
      reactWrap.classList.remove('dock-dismissed');
    });
    mainReactBtn?.addEventListener('pointerenter', () => {
      if (Date.now() - postDockDismissedAt < 260) return;
      reactWrap?.classList.remove('dock-dismissed');
    });

    api.getEngagement(slug)
      .then((data) => {
        renderFbReactions(data.reactions, data.myReaction);
        syncCommentCountBadge((data.comments || []).length);
      })
      .catch(() => {});

    async function pickReaction(key, evt, clickedEl) {
      // Immediately close the hover reaction dock and lock briefly against synthetic pointerleave!
      postDockDismissedAt = Date.now();
      reactWrap?.classList.add('dock-dismissed');
      clickedEl?.blur?.();
      try {
        const res = await api.setPostReaction(slug, postTitle, key);
        renderFbReactions(res.reactions, res.myReaction);
        if (res.myReaction) {
          window.burstSparklesAt?.(evt.clientX, evt.clientY, 16);
          window.suiseiSfx?.play('pop');
        } else {
          window.suiseiSfx?.play('unpop');
        }
      } catch {}
    }

    document.getElementById('fb-react-main-btn')?.addEventListener('click', (e) => {
      const targetKey = currentPostReaction || 'like';
      pickReaction(targetKey, e, e.currentTarget);
    });

    card.querySelectorAll('.fb-dock-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const k = btn.getAttribute('data-fb-react');
        if (k) pickReaction(k, e, btn);
      });
    });

    document.getElementById('fb-focus-cmt-btn')?.addEventListener('click', () => {
      const bodyIn = document.getElementById('cmt-body');
      document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(() => bodyIn?.focus(), 220);
    });

    const shareToggle = document.getElementById('fb-share-toggle');
    const sharePop = document.getElementById('fb-share-pop');
    shareToggle?.addEventListener('click', (e) => {
      e.stopPropagation();
      sharePop?.classList.toggle('open');
      window.suiseiSfx?.play('tab');
    });

    card.querySelectorAll('.share-copy-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        const u = btn.getAttribute('data-copy-url') || location.href;
        const txt = btn.querySelector('.copy-txt');
        try {
          await navigator.clipboard.writeText(u);
          btn.classList.add('copied');
          if (txt) txt.textContent = 'Copied!';
          window.burstSparklesAt?.(e.clientX, e.clientY, 12);
          window.suiseiSfx?.play('pop');
          setTimeout(() => {
            btn.classList.remove('copied');
            if (txt) txt.textContent = 'Copy link';
            sharePop?.classList.remove('open');
          }, 1100);
        } catch {}
      });
    });
  }

  /* ---- Rich Social Comments & Infinite Back-and-Forth Threaded Replies ---- */
  function initCommentsWidget() {
    const root = document.getElementById('comments');
    if (!root || root.dataset.bound) return;
    root.dataset.bound = '1';

    const slug = root.getAttribute('data-post-slug') || location.pathname.replace(/^\/+|\/+$/g, '');
    const postTitle = root.getAttribute('data-post-title') || document.title;
    const listEl = root.querySelector('#cmt-list');
    const mainForm = root.querySelector('#cmt-main-form');
    const nameIn = root.querySelector('#cmt-name');
    const emailIn = root.querySelector('#cmt-email');
    const bodyIn = root.querySelector('#cmt-body');
    const statusEl = root.querySelector('#cmt-status');
    const adminBtn = root.querySelector('#cmt-admin-btn');
    const mainShell = mainForm?.querySelector('[data-composer-shell]');
    const mainComposer = mainShell ? bindComposerShell(mainShell) : null;

    const prof = getProfile();
    if (nameIn && prof.name) nameIn.value = prof.name;
    if (emailIn && prof.email) emailIn.value = prof.email;

    let comments = [];
    let sortMode = 'newest';
    let lastDismissedCmtReactId = null;
    let cmtDockDismissedAt = 0;

    root.querySelectorAll('[data-cmt-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sortMode = btn.getAttribute('data-cmt-sort') || 'newest';
        root.querySelectorAll('[data-cmt-sort]').forEach((b) => b.classList.toggle('active', b === btn));
        renderThread();
      });
    });

    function syncAdminBtn() {
      const unlocked = Boolean(getAdminKey());
      if (adminBtn) {
        adminBtn.classList.toggle('is-on', unlocked);
        adminBtn.textContent = unlocked ? '✦ Author ON' : '🔑 Author';
      }
      if (unlocked && nameIn && !nameIn.value) nameIn.value = 'SuiiKawaii';
    }
    syncAdminBtn();

    adminBtn?.addEventListener('click', () => {
      if (getAdminKey()) {
        setAdminKey('');
        syncAdminBtn();
        renderThread();
        return;
      }
      const key = prompt('Enter Author Admin Key (or any passphrase in local preview mode):');
      if (key && key.trim()) {
        setAdminKey(key.trim());
        syncAdminBtn();
        renderThread();
        window.suiseiSfx?.play('pop');
      }
    });

    function renderBubbleReacts(c) {
      const entries = Object.entries(c.reactions || {})
        .filter(([, v]) => Number(v) > 0)
        .sort((a, b) => Number(b[1]) - Number(a[1]));
      const total = entries.reduce((s, [, v]) => s + Number(v), 0);
      if (!total) return '';
      const emojis = entries.slice(0, 3).map(([k]) => POST_REACTIONS[k]?.emoji || '👍').join('');
      return `<span class="cmt-bubble-reacts" title="${total} reactions">${emojis} <b>${total}</b></span>`;
    }

    function renderCard(c, rootParentId = null) {
      const isReply = Boolean(rootParentId);
      const threadRootId = rootParentId || c.id;
      const hue = avatarHue(c.authorName || 'S');
      const initials = (c.authorName || '?').trim().slice(0, 2).toUpperCase();
      const isAdminMode = Boolean(getAdminKey());
      const avaHtml = c.isAdmin
        ? `<img class="cmt-ava-img" src="/assets/ringo.gif" alt="SuiiKawaii" />`
        : `<span class="cmt-ava" style="--ava-h:${hue};">${esc(initials)}</span>`;
      const myMeta = c.myReaction ? POST_REACTIONS[c.myReaction] : null;
      const safeMedia = sanitizeClientMedia(c.mediaUrl);
      const mentionHtml = isReply && c.replyToName
        ? `<span class="cmt-mention">@${esc(c.replyToName)}</span> `
        : '';

      return `
        <div class="cmt-item ${isReply ? 'is-reply' : ''}" id="comment-${esc(c.id)}">
          <div class="cmt-row">
            ${avaHtml}
            <div class="cmt-main">
              <div class="cmt-bubble">
                <div class="cmt-meta">
                  <strong class="cmt-author">${esc(c.authorName)}</strong>
                  ${c.isAdmin ? '<span class="cmt-author-badge">✦ Author</span>' : ''}
                </div>
                ${c.body || mentionHtml ? `<div class="cmt-text">${mentionHtml}${formatBody(c.body)}</div>` : ''}
                ${safeMedia.url ? `<div class="cmt-media-wrap"><img class="cmt-media-img ${safeMedia.kind === 'gif' ? 'is-gif' : ''}" src="${esc(safeMedia.url)}" alt="Comment attachment" loading="lazy" referrerpolicy="no-referrer" /></div>` : ''}
                ${renderBubbleReacts(c)}
              </div>

              <div class="cmt-fb-foot">
                <div class="cmt-react-wrap ${lastDismissedCmtReactId === c.id ? 'dock-dismissed' : ''}">
                  <div class="cmt-mini-dock">
                    ${CMT_REACTIONS.map((rk) => `<button type="button" class="cmt-mini-em ${c.myReaction === rk ? 'active' : ''}" data-creact-id="${esc(c.id)}" data-creact-key="${rk}" title="${POST_REACTIONS[rk].label}">${POST_REACTIONS[rk].emoji}</button>`).join('')}
                  </div>
                  <button
                    type="button"
                    class="cmt-fb-link cmt-like-btn ${myMeta ? 'liked' : ''}"
                    data-like-id="${esc(c.id)}"
                    style="${myMeta ? `color:${myMeta.color}` : ''}"
                  >
                    ${myMeta ? `${myMeta.emoji} ${myMeta.label}` : 'Like'}
                  </button>
                </div>
                <button
                  type="button"
                  class="cmt-fb-link cmt-reply-btn"
                  data-slot-id="${esc(c.id)}"
                  data-root-id="${esc(threadRootId)}"
                  data-reply-to="${esc(c.authorName)}"
                >Reply</button>
                <span class="cmt-time">${timeAgo(c.createdAt)}</span>
                ${isAdminMode ? `<button type="button" class="cmt-fb-link cmt-del-btn" data-del-id="${esc(c.id)}">Delete</button>` : ''}
              </div>
              <div class="cmt-reply-slot" id="reply-slot-${esc(c.id)}"></div>
            </div>
          </div>
        </div>
      `;
    }

    function renderThread() {
      syncCommentCountBadge(comments.length);
      if (!listEl) return;
      if (!comments.length) {
        listEl.innerHTML = '<div class="cmt-empty">No comments yet — drop a comment, emoji, or GIF! ☄️</div>';
        return;
      }

      const parents = comments.filter((c) => !c.parentId);
      if (sortMode === 'top') {
        parents.sort((a, b) => (b.likes || 0) - (a.likes || 0) || new Date(b.createdAt) - new Date(a.createdAt));
      } else {
        parents.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      }

      const childrenMap = new Map();
      for (const c of comments) {
        if (!c.parentId) continue;
        if (!childrenMap.has(c.parentId)) childrenMap.set(c.parentId, []);
        childrenMap.get(c.parentId).push(c);
      }

      listEl.innerHTML = parents
        .map((p) => {
          const replies = (childrenMap.get(p.id) || []).sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
          );
          return `
            <div class="cmt-thread">
              ${renderCard(p, null)}
              ${replies.length ? `<div class="cmt-replies">${replies.map((r) => renderCard(r, p.id)).join('')}</div>` : ''}
            </div>
          `;
        })
        .join('');

      // Lightbox zoom on attached images/GIFs
      listEl.querySelectorAll('.cmt-media-img').forEach((img) => {
        img.addEventListener('click', () => {
          const lb = document.getElementById('img-lightbox');
          const lbImg = document.getElementById('img-lightbox-target');
          if (!lb || !lbImg) return;
          lbImg.src = img.currentSrc || img.src;
          lbImg.alt = img.alt || 'Comment media';
          lb.classList.add('open');
        });
      });

      // Reset auto-close dismissed state when pointer leaves or re-enters comment reaction wrap (after cooldown)
      listEl.querySelectorAll('.cmt-react-wrap').forEach((wrap) => {
        wrap.addEventListener('pointerleave', () => {
          if (Date.now() - cmtDockDismissedAt < 380) return;
          wrap.classList.remove('dock-dismissed');
          lastDismissedCmtReactId = null;
        });
        wrap.querySelector('.cmt-like-btn')?.addEventListener('pointerenter', () => {
          if (Date.now() - cmtDockDismissedAt < 260) return;
          wrap.classList.remove('dock-dismissed');
          lastDismissedCmtReactId = null;
        });
      });

      async function handleCommentReact(id, key, evt, clickedEl) {
        cmtDockDismissedAt = Date.now();
        lastDismissedCmtReactId = id;
        clickedEl?.closest('.cmt-react-wrap')?.classList.add('dock-dismissed');
        clickedEl?.blur?.();
        try {
          const res = await api.reactComment(id, slug, postTitle, key);
          const target = comments.find((c) => c.id === id);
          if (target) {
            target.myReaction = res.myReaction;
            target.likes = res.likes;
            target.reactions = res.reactions || {};
          }
          window.suiseiSfx?.play(res.myReaction ? 'pop' : 'unpop');
          if (res.myReaction) window.burstSparklesAt?.(evt.clientX, evt.clientY, 10);
          renderThread();
        } catch {}
      }

      listEl.querySelectorAll('.cmt-like-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const id = btn.getAttribute('data-like-id');
          const target = comments.find((c) => c.id === id);
          if (id) handleCommentReact(id, target?.myReaction || 'like', e, btn);
        });
      });

      listEl.querySelectorAll('.cmt-mini-em').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-creact-id');
          const key = btn.getAttribute('data-creact-key') || 'like';
          if (id) handleCommentReact(id, key, e, btn);
        });
      });

      listEl.querySelectorAll('.cmt-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-del-id');
          if (!id || !confirm('Delete this comment?')) return;
          try {
            await api.deleteComment(id);
            comments = comments.filter((c) => c.id !== id && c.parentId !== id);
            renderThread();
          } catch (err) {
            alert(err.message || 'Delete failed');
          }
        });
      });

      // Reply to ANY comment OR reply (Facebook/YouTube back-and-forth @Mention thread!)
      listEl.querySelectorAll('.cmt-reply-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const slotId = btn.getAttribute('data-slot-id');
          const rootId = btn.getAttribute('data-root-id');
          const replyTo = btn.getAttribute('data-reply-to') || '';
          const slot = listEl.querySelector(`#reply-slot-${CSS.escape(slotId)}`);
          if (!slot) return;
          if (slot.innerHTML.trim()) {
            slot.innerHTML = '';
            return;
          }
          // Close other open inline reply slots so UI stays tidy
          listEl.querySelectorAll('.cmt-reply-slot').forEach((s) => { if (s !== slot) s.innerHTML = ''; });

          const curProf = getProfile();
          slot.innerHTML = `
            <form class="cmt-inline-reply-form">
              <div class="cmt-replying-banner">Replying to <strong>@${esc(replyTo)}</strong></div>
              <div class="cmt-form-row">
                <input type="text" name="rname" placeholder="Your name" value="${esc(getAdminKey() ? 'SuiiKawaii' : (curProf.name || ''))}" required maxlength="48" />
                <input type="email" name="remail" placeholder="Email (optional)" value="${esc(curProf.email || '')}" maxlength="160" />
              </div>
              <div class="cmt-input-shell" data-composer-shell>
                <textarea name="rbody" rows="2" placeholder="Reply to @${esc(replyTo)}…" maxlength="2500"></textarea>
                <div class="cmt-media-preview" hidden>
                  <img class="cmp-img" alt="Attachment preview" />
                  <button type="button" class="cmp-remove" aria-label="Remove attachment">&times;</button>
                </div>
                <div class="cmt-toolbar">
                  <div class="cmt-tool-btns">
                    <button type="button" class="cmt-tool-btn" data-pick="emoji" title="Emoji">😊</button>
                    <button type="button" class="cmt-tool-btn cmt-tool-gif" data-pick="gif" title="Search GIFs">GIF</button>
                    <button type="button" class="cmt-tool-btn" data-pick="photo" title="Photo">🖼️</button>
                    <input type="file" class="sr-only" data-file-input accept="image/png,image/jpeg,image/webp,image/gif" />
                  </div>
                  <div class="cmt-tool-right">
                    <button type="button" class="cmt-cancel-btn">Cancel</button>
                    <button type="submit" class="cmt-submit-btn">Reply ↩</button>
                  </div>
                </div>
                <div class="cmt-picker-pop" data-picker-pop hidden></div>
              </div>
            </form>
          `;
          const rShell = slot.querySelector('[data-composer-shell]');
          const rComp = rShell ? bindComposerShell(rShell) : null;
          slot.querySelector('.cmt-cancel-btn')?.addEventListener('click', () => { slot.innerHTML = ''; });
          const rform = slot.querySelector('form');
          rform?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target?.closest?.('[data-picker-pop]')) e.preventDefault();
          }, true);
          rform?.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (document.activeElement?.closest?.('[data-picker-pop]')) return;
            const fd = new FormData(rform);
            const rname = String(fd.get('rname') || '').trim();
            const remail = String(fd.get('remail') || '').trim();
            const rbody = String(fd.get('rbody') || '').trim();
            const rmedia = rComp?.getMedia() || '';
            if (!rname || (!rbody && !rmedia)) return;
            try {
              const created = await api.postComment({
                slug,
                postTitle,
                parentId: rootId,
                replyToId: slotId,
                replyToName: replyTo,
                authorName: rname,
                authorEmail: remail,
                body: rbody,
                mediaUrl: rmedia,
              });
              comments.push(created);
              window.suiseiSfx?.play('pop');
              renderThread();
            } catch (err) {
              alert(err.message || 'Could not send reply');
            }
          });
          slot.querySelector('textarea')?.focus();
        });
      });

      if (location.hash && location.hash.startsWith('#comment-')) {
        const hit = document.getElementById(location.hash.slice(1));
        if (hit && !hit.dataset.highlighted) {
          hit.dataset.highlighted = '1';
          hit.classList.add('cmt-highlight');
          hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => hit.classList.remove('cmt-highlight'), 2400);
        }
      }
    }

    mainForm?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target?.closest?.('[data-picker-pop]')) e.preventDefault();
    }, true);

    mainForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (document.activeElement?.closest?.('[data-picker-pop]')) return;
      const authorName = (nameIn?.value || '').trim();
      const authorEmail = (emailIn?.value || '').trim();
      const body = (bodyIn?.value || '').trim();
      const mediaUrl = mainComposer?.getMedia() || '';
      if (!authorName) {
        nameIn?.focus();
        return;
      }
      if (!body && !mediaUrl) {
        if (statusEl) statusEl.textContent = 'Write a comment or pick a GIF/photo!';
        bodyIn?.focus();
        return;
      }
      if (statusEl) statusEl.textContent = 'Posting…';
      try {
        const created = await api.postComment({
          slug,
          postTitle,
          parentId: null,
          replyToId: null,
          replyToName: '',
          authorName,
          authorEmail,
          body,
          mediaUrl,
        });
        comments.push(created);
        if (bodyIn) bodyIn.value = '';
        mainComposer?.clearMedia();
        if (statusEl) statusEl.textContent = 'Posted!';
        window.suiseiSfx?.play('pop');
        const rect = mainForm.getBoundingClientRect();
        window.burstSparklesAt?.(rect.left + rect.width * 0.7, rect.top + rect.height - 20, 14);
        renderThread();
        setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 2000);
      } catch (err) {
        if (statusEl) statusEl.textContent = err.message || 'Failed to post';
      }
    });

    api.getEngagement(slug)
      .then((data) => {
        comments = data.comments || [];
        renderThread();
        renderFbReactions(data.reactions, data.myReaction);
      })
      .catch(() => renderThread());
  }

  window.suiseiCommunity = { ...api, refreshNotifications, showNotifToast };

  function bootAll() {
    bindNotificationCenter();
    initShareBar();
    initCommentsWidget();
  }

  document.addEventListener('astro:page-load', bootAll);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAll, { once: true });
  } else {
    bootAll();
  }
})();
