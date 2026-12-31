/**
 * SuiiKawaii Facebook-Style Social Community SDK
 * - Collapsible threaded replies ("View N replies" / "Hide replies" + incremental pagination + @mentions)
 * - Long-comment "See more" / "See less" & main feed pagination
 * - Facebook Sort Dropdown ("Most relevant" / "Newest" / "All comments")
 * - Sleek Pill Composer (Emoji, Photo upload/URL, 2-Column Infinite Masonry GIPHY Search, Suisei Stickers)
 * - Facebook-Style Notification Panel (All / Unread, New / Earlier sections, 48px avatars + mini badges)
 * - Auto-closing 6-reaction hover docks + XSS / protocol injection hardening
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

  const SUISEI_STICKERS = [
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

  // Official GIPHY public web SDK key (200 OK, ACAO: * in Chrome, supports offset pagination & dimensions!)
  const GIPHY_PUB_KEY = 'sXpGFDGZs0Dv1mmNFvYaGUvYwKX0PWIh';
  const OTAKU_REACTIONS = new Set([
    'happy', 'laugh', 'dance', 'clap', 'hug', 'cry', 'wink', 'wave', 'blush',
    'confused', 'cool', 'celebrate', 'cheers', 'facepalm', 'love', 'mad', 'no',
    'pat', 'pout', 'sad', 'shrug', 'shy', 'sleep', 'smile', 'smug', 'surprised', 'thumbsup',
  ]);

  const gifPageCache = new Map();

  async function fetchGiphyPage(query, offset = 0, limit = 20) {
    const raw = String(query || '').trim();
    const low = raw.toLowerCase();
    const cacheKey = `${low || '__trending__'}::${offset}`;
    if (gifPageCache.has(cacheKey)) return gifPageCache.get(cacheKey);

    const items = [];
    const seen = new Set();
    let hasMore = false;

    const pushItem = (url, preview, label, w = 200, h = 160) => {
      const safe = sanitizeClientMedia(url);
      const safePrev = sanitizeClientMedia(preview || url);
      if (!safe.url || seen.has(safe.url)) return;
      seen.add(safe.url);
      items.push({
        url: safe.url,
        preview: safePrev.url || safe.url,
        label: label || raw || 'GIF',
        w: Number(w) || 200,
        h: Number(h) || 160,
      });
    };

    // 1. Live GIPHY Trending (when empty) or Live GIPHY Search (with real aspect ratios + pagination)
    try {
      const endpoint = !low
        ? `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_PUB_KEY}&limit=${limit}&offset=${offset}&rating=pg-13`
        : `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_PUB_KEY}&q=${encodeURIComponent(raw)}&limit=${limit}&offset=${offset}&rating=pg-13&lang=en`;
      const r = await fetch(endpoint);
      if (r.ok) {
        const d = await r.json();
        for (const it of d?.data || []) {
          const fw = it?.images?.fixed_width;
          const full = fw?.url || it?.images?.downsized_medium?.url || it?.images?.original?.url;
          const preview = fw?.url || it?.images?.fixed_width_small?.url || full;
          const w = Number(fw?.width || it?.images?.original?.width || 200);
          const h = Number(fw?.height || it?.images?.original?.height || 160);
          const title = (it?.title || raw || 'GIF').replace(/\s+GIF$/i, '').trim();
          if (full) pushItem(full, preview, title, w, h);
        }
        const total = Number(d?.pagination?.total_count || 0);
        hasMore = offset + (d?.data?.length || 0) < Math.min(total, 200);
      }
    } catch {}

    // 2. Optional Worker Tenor proxy boost if Worker is configured and offset === 0
    const base = getApiBase();
    if (base && low && offset === 0 && items.length < 10) {
      try {
        const r = await fetch(`${base}/api/gifs/search?q=${encodeURIComponent(raw)}`);
        if (r.ok) {
          const d = await r.json();
          for (const g of d.gifs || []) pushItem(g.url, g.url, g.label, 200, 175);
        }
      } catch {}
    }

    // 3. Fallback to otakugifs.xyz if GIPHY is ever unavailable
    if (!items.length && offset === 0) {
      const cat = OTAKU_REACTIONS.has(low) ? low : 'happy';
      try {
        const r = await fetch(`https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(cat)}`);
        if (r.ok) {
          const d = await r.json();
          if (d?.url) pushItem(d.url, d.url, cat, 200, 180);
        }
      } catch {}
    }

    const result = { items, hasMore };
    if (items.length) gifPageCache.set(cacheKey, result);
    return result;
  }

  function getApiBase() {
    return (document.body?.getAttribute('data-community-api') || '').replace(/\/+$/, '');
  }

  let memClientId = '';
  function makeSecureClientId() {
    if (crypto?.randomUUID) return crypto.randomUUID();
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function getClientId() {
    try {
      let id = localStorage.getItem(CLIENT_ID_KEY);
      if (!id || id.length < 16) {
        id = makeSecureClientId();
        localStorage.setItem(CLIENT_ID_KEY, id);
      }
      return id;
    } catch {
      if (!memClientId) memClientId = makeSecureClientId();
      return memClientId;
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
          preview: 'Drop a comment, GIF, sticker, or photo on any write-up — replies collapse cleanly just like Facebook! ☄️',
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
    if (diff < 30) return 'just now';
    if (diff < 60) return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d`;
    return `${Math.floor(diff / 604800)}w`;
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

    const iconMap = { reply: '💬', comment: '💬', like: '❤️', reaction: '☄️' };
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
        const headers = { 'Content-Type': 'application/json' };
        const adminKey = getAdminKey();
        if (adminKey) headers['X-Admin-Key'] = adminKey;
        const res = await fetch(`${base}/api/posts/${encodeURIComponent(slug)}/react`, {
          method: 'POST',
          headers,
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
        db.notifications = db.notifications.slice(0, 50);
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
        clientId,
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
        ? `${replyToName ? '@' + replyToName + ' ' : ''}${cleanBody}`.slice(0, 110)
        : media.kind === 'gif'
          ? `${replyToName ? '@' + replyToName + ' ' : ''}sent a GIF`
          : `${replyToName ? '@' + replyToName + ' ' : ''}shared a photo`;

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
      db.notifications = db.notifications.slice(0, 50);
      if (!saveLocalDb(db)) throw new Error('Browser storage full — try a smaller image or GIF');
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
        const headers = { 'Content-Type': 'application/json' };
        const adminKey = getAdminKey();
        if (adminKey) headers['X-Admin-Key'] = adminKey;
        const res = await fetch(`${base}/api/comments/${encodeURIComponent(commentId)}/like`, {
          method: 'POST',
          headers,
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
        db.notifications = db.notifications.slice(0, 50);
        showNotifToast(notif);
      }
      saveLocalDb(db);
      await refreshNotifications(false);
      return { myReaction: next, likes: total, reactions: counts };
    },

    async verifyAdminKey(candidateKey) {
      const base = getApiBase();
      if (!base) return { ok: true };
      const res = await fetch(`${base}/api/admin/verify`, {
        method: 'GET',
        headers: { 'X-Admin-Key': candidateKey },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Invalid Author key');
      return data;
    },

    async deleteComment(commentId) {
      const base = getApiBase();
      const adminKey = getAdminKey();
      const clientId = getClientId();
      if (base) {
        const headers = { 'X-Client-Id': clientId };
        if (adminKey) headers['X-Admin-Key'] = adminKey;
        const res = await fetch(`${base}/api/comments/${encodeURIComponent(commentId)}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Unauthorized or delete failed');
        }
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

  /* ==================== 1. FACEBOOK-AUTHENTIC NOTIFICATION PANEL (All / Unread · New / Earlier) ==================== */
  let cachedNotifs = [];
  let activeNotifFilter = 'all'; // 'all' | 'unread'

  function renderNotifRow(n, readSet) {
    const unread = !readSet.has(n.id);
    const href = safeNotifHref(n.postSlug, n.commentId);
    const isOwner = String(n.actorName || '').toLowerCase() === 'suiikawaii';
    const hue = avatarHue(n.actorName || 'S');
    const initials = (n.actorName || '?').trim().slice(0, 2).toUpperCase();
    const avaHtml = isOwner
      ? `<img class="ni-ava" src="/assets/ringo.gif" alt="SuiiKawaii" />`
      : `<span class="ni-ava" style="--ava-h:${hue};">${esc(initials)}</span>`;

    const badgeIcon = n.type === 'reply' ? '💬' : n.type === 'comment' ? '💬' : n.type === 'like' ? '❤️' : '☄️';
    const verb =
      n.type === 'reply'
        ? 'replied to a comment in'
        : n.type === 'comment'
          ? 'commented on'
          : n.type === 'like'
            ? 'reacted to a comment in'
            : `${n.preview || 'reacted'} on`;
    const quotePart = n.type !== 'reaction' && n.preview ? `: “${esc(n.preview)}”` : '';

    return `
      <a class="notif-item ${unread ? 'is-unread' : ''}" href="${esc(href)}" data-notif-id="${esc(n.id)}" data-notif-cid="${esc(n.commentId || '')}">
        <span class="ni-ava-wrap">
          ${avaHtml}
          <span class="ni-mini-badge ${esc(n.type)}" aria-hidden="true">${badgeIcon}</span>
        </span>
        <div class="ni-copy">
          <div class="ni-text"><strong>${esc(n.actorName)}</strong> ${esc(verb)} <span class="ni-post">${esc(n.postTitle)}</span>${quotePart}</div>
          <div class="ni-time">${timeAgo(n.createdAt)}</div>
        </div>
        ${unread ? '<span class="ni-dot" aria-hidden="true"></span>' : ''}
      </a>
    `;
  }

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
    const filtered = activeNotifFilter === 'unread'
      ? cachedNotifs.filter((n) => !readSet.has(n.id))
      : cachedNotifs;

    if (!filtered.length) {
      list.innerHTML = `<div class="notif-empty">${activeNotifFilter === 'unread' ? 'All caught up — no unread notifications ☄️' : 'No notifications yet ☄️'}</div>`;
      return;
    }

    const dayMs = 86400 * 1000;
    const now = Date.now();
    const newItems = [];
    const earlierItems = [];
    for (const n of filtered) {
      const age = now - new Date(n.createdAt).getTime();
      if (!readSet.has(n.id) || age < dayMs) newItems.push(n);
      else earlierItems.push(n);
    }

    let html = '';
    if (newItems.length) {
      html += `
        <div class="notif-sec-head">
          <span class="notif-sec-title">New</span>
          ${unreadCount > 0 ? '<button type="button" class="notif-sec-link" data-notif-mark-sec>Mark all read</button>' : ''}
        </div>
        ${newItems.map((n) => renderNotifRow(n, readSet)).join('')}
      `;
    }
    if (earlierItems.length) {
      html += `
        <div class="notif-sec-head">
          <span class="notif-sec-title">Earlier</span>
        </div>
        ${earlierItems.map((n) => renderNotifRow(n, readSet)).join('')}
      `;
    }
    list.innerHTML = html;

    list.querySelector('[data-notif-mark-sec]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const rs = getReadSet();
      cachedNotifs.forEach((n) => rs.add(n.id));
      saveReadSet(rs);
      renderNotifications();
      window.suiseiSfx?.play('pop');
    });

    list.querySelectorAll('.notif-item').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-notif-id');
        const cid = el.getAttribute('data-notif-cid');
        if (id) {
          const rs = getReadSet();
          rs.add(id);
          saveReadSet(rs);
          renderNotifications();
        }
        document.getElementById('notif-popover')?.classList.remove('open');
        if (cid) window.__suiRevealComment?.(cid);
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
    const moreBtn = document.getElementById('notif-more-btn');
    const moreMenu = document.getElementById('notif-more-menu');
    const markAll = document.getElementById('notif-mark-all');
    const openEmailBtn = document.getElementById('notif-open-email');
    const emailCtaBtn = document.getElementById('notif-email-cta');

    if (bellBtn && !bellBtn.dataset.bound) {
      bellBtn.dataset.bound = '1';
      bellBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !pop?.classList.contains('open');
        pop?.classList.toggle('open', willOpen);
        if (moreMenu) moreMenu.hidden = true;
        if (willOpen) {
          window.suiseiSfx?.play('tab');
          refreshNotifications(false);
        }
      });
    }

    if (moreBtn && !moreBtn.dataset.bound) {
      moreBtn.dataset.bound = '1';
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (moreMenu) moreMenu.hidden = !moreMenu.hidden;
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
        if (moreMenu) moreMenu.hidden = true;
        window.suiseiSfx?.play('pop');
      });
    }

    if (openEmailBtn && !openEmailBtn.dataset.bound) {
      openEmailBtn.dataset.bound = '1';
      openEmailBtn.addEventListener('click', () => {
        if (moreMenu) moreMenu.hidden = true;
        pop?.classList.remove('open');
        window.openSubscribeModal?.();
      });
    }

    if (emailCtaBtn && !emailCtaBtn.dataset.bound) {
      emailCtaBtn.dataset.bound = '1';
      emailCtaBtn.addEventListener('click', () => {
        if (moreMenu) moreMenu.hidden = true;
        pop?.classList.remove('open');
        window.openSubscribeModal?.();
      });
    }

    if (!window.__suiNotifOutsideBound) {
      window.__suiNotifOutsideBound = true;
      document.addEventListener('click', (e) => {
        const p = document.getElementById('notif-popover');
        const b = document.getElementById('open-notif-center');
        const mm = document.getElementById('notif-more-menu');
        const mb = document.getElementById('notif-more-btn');
        if (mm && !mm.hidden && !mm.contains(e.target) && !mb?.contains(e.target)) mm.hidden = true;
        if (p?.classList.contains('open') && !p.contains(e.target) && !b?.contains(e.target)) {
          p.classList.remove('open');
        }
        const sp = document.getElementById('fb-share-pop');
        const sb = document.getElementById('fb-share-toggle');
        if (sp?.classList.contains('open') && !sp.contains(e.target) && !sb?.contains(e.target)) {
          sp.classList.remove('open');
        }
        const sm = document.getElementById('fb-sort-menu');
        const sw = document.getElementById('fb-sort-wrap');
        if (sm && !sm.hidden && !sw?.contains(e.target)) {
          sm.hidden = true;
          document.getElementById('fb-sort-trigger')?.setAttribute('aria-expanded', 'false');
        }
        document.querySelectorAll('.cmt-more-pop').forEach((mp) => {
          if (!mp.hidden && !mp.closest('.cmt-more-wrap')?.contains(e.target)) mp.hidden = true;
        });
        document.querySelectorAll('[data-composer-shell]').forEach((sh) => {
          const pp = sh.querySelector('[data-picker-pop]');
          if (pp && !pp.hidden && !sh.contains(e.target)) sh.__closePicker?.();
        });
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          document.querySelectorAll('[data-composer-shell]').forEach((sh) => sh.__closePicker?.());
          document.getElementById('fb-share-pop')?.classList.remove('open');
          const sm = document.getElementById('fb-sort-menu');
          if (sm) sm.hidden = true;
          const mm = document.getElementById('notif-more-menu');
          if (mm) mm.hidden = true;
          document.querySelectorAll('.cmt-more-pop').forEach((mp) => { mp.hidden = true; });
        }
      });
    }
    refreshNotifications(false);
  }

  /* ==================== 2. REUSABLE FACEBOOK PILL COMPOSER + 2-COL MASONRY GIF SEARCH ==================== */
  function autoResizeTextarea(ta) {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(150, Math.max(40, ta.scrollHeight))}px`;
  }

  function bindComposerShell(shell, onEnterSubmit) {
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

    textarea?.addEventListener('input', () => autoResizeTextarea(textarea));
    textarea?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (typeof onEnterSubmit === 'function') onEnterSubmit();
      }
    });

    function setMedia(url) {
      const safe = sanitizeClientMedia(url);
      attachedMediaUrl = safe.url || '';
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
      autoResizeTextarea(textarea);
      textarea.focus();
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
        // TRUE Facebook Floating 2-Column Infinite Masonry GIF Picker (Images 4 & 5!)
        pickerPop.innerHTML = `
          <div class="fb-gif-search-wrap">
            <div class="fb-gif-search-box">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
                <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
              <input type="text" class="fb-gif-search-in" placeholder="Search GIFs" autocomplete="off" />
              <button type="button" class="fb-gif-clear" aria-label="Clear search" hidden>&times;</button>
            </div>
          </div>
          <div class="fb-gif-scroll" data-gif-scroll>
            <div class="fb-gif-masonry">
              <div class="fb-gif-col" data-gif-col="0"></div>
              <div class="fb-gif-col" data-gif-col="1"></div>
            </div>
            <div class="fb-gif-more-status" data-gif-status>Loading trending GIFs…</div>
          </div>
        `;
        const searchIn = pickerPop.querySelector('.fb-gif-search-in');
        const clearBtn = pickerPop.querySelector('.fb-gif-clear');
        const scrollEl = pickerPop.querySelector('[data-gif-scroll]');
        const col0 = pickerPop.querySelector('[data-gif-col="0"]');
        const col1 = pickerPop.querySelector('[data-gif-col="1"]');
        const statusBox = pickerPop.querySelector('[data-gif-status]');

        let colH = [0, 0];
        let curQuery = '';
        let curOffset = 0;
        let hasMore = false;
        let loadingPage = false;

        async function loadGifPage(reset) {
          if (loadingPage && !reset) return;
          const seq = ++gifReqSeq;
          loadingPage = true;
          if (reset) {
            curOffset = 0;
            colH = [0, 0];
            if (col0) col0.innerHTML = '';
            if (col1) col1.innerHTML = '';
            if (scrollEl) scrollEl.scrollTop = 0;
            if (statusBox) {
              statusBox.hidden = false;
              statusBox.textContent = curQuery ? `Searching “${curQuery}”…` : 'Loading trending GIFs…';
            }
          } else if (statusBox) {
            statusBox.hidden = false;
            statusBox.textContent = 'Loading more…';
          }

          const { items, hasMore: more } = await fetchGiphyPage(curQuery, curOffset, 20);
          if (seq !== gifReqSeq || activePicker !== 'gif') return;
          loadingPage = false;
          hasMore = more;
          curOffset += items.length;

          if (!items.length && curOffset === 0) {
            if (statusBox) {
              statusBox.hidden = false;
              statusBox.textContent = 'No GIFs found — try another keyword!';
            }
            return;
          }

          for (const g of items) {
            const targetCol = colH[0] <= colH[1] ? 0 : 1;
            const aspectH = Math.max(90, Math.min(280, Math.round((g.h / Math.max(1, g.w)) * 160)));
            colH[targetCol] += aspectH + 3;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'fb-gif-tile';
            btn.title = g.label;
            btn.setAttribute('data-gif', g.url);
            btn.innerHTML = `<img src="${esc(g.preview)}" alt="${esc(g.label)}" loading="lazy" referrerpolicy="no-referrer" style="aspect-ratio:${Math.max(1, g.w)}/${Math.max(1, g.h)};" />`;
            btn.addEventListener('click', () => {
              setMedia(g.url);
              window.suiseiSfx?.play('pop');
              closePicker();
            });
            (targetCol === 0 ? col0 : col1)?.appendChild(btn);
          }

          if (statusBox) statusBox.hidden = true;
        }

        const triggerSearch = () => {
          if (gifSearchTimer) { clearTimeout(gifSearchTimer); gifSearchTimer = null; }
          curQuery = (searchIn?.value || '').trim();
          if (clearBtn) clearBtn.hidden = !curQuery;
          loadGifPage(true);
        };

        searchIn?.addEventListener('input', () => {
          if (clearBtn) clearBtn.hidden = !(searchIn.value || '').trim();
          if (gifSearchTimer) clearTimeout(gifSearchTimer);
          gifSearchTimer = setTimeout(triggerSearch, 260);
        });
        searchIn?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            triggerSearch();
          }
        });
        clearBtn?.addEventListener('click', () => {
          if (searchIn) searchIn.value = '';
          triggerSearch();
          searchIn?.focus();
        });
        scrollEl?.addEventListener('scroll', () => {
          if (!hasMore || loadingPage) return;
          if (scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 120) {
            loadGifPage(false);
          }
        });

        loadGifPage(true);
        setTimeout(() => searchIn?.focus(), 20);
      } else if (kind === 'sticker') {
        pickerPop.innerHTML = `
          <div class="picker-head"><span>☄️ Suisei Stickers</span><button type="button" class="picker-x">&times;</button></div>
          <div class="sticker-grid">
            ${SUISEI_STICKERS.map((s) => `<button type="button" class="sticker-tile" data-sticker="${esc(s.url)}" title="${esc(s.label)}"><img src="${esc(s.url)}" alt="${esc(s.label)}" loading="lazy" /></button>`).join('')}
          </div>
        `;
        pickerPop.querySelectorAll('.sticker-tile').forEach((btn) => {
          btn.addEventListener('click', () => {
            setMedia(btn.getAttribute('data-sticker'));
            window.suiseiSfx?.play('pop');
            closePicker();
          });
        });
      } else if (kind === 'photo') {
        pickerPop.innerHTML = `
          <div class="picker-head"><span>Attach Photo or GIF URL</span><button type="button" class="picker-x">&times;</button></div>
          <div class="photo-pick-body">
            <button type="button" class="photo-upload-btn">📁 Upload from device</button>
            <div class="picker-url-row">
              <input type="url" class="picker-url-in" placeholder="Paste https:// image or GIF URL…" />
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
        urlIn?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); attachUrl(); } });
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

  /* ==================== 3. FACEBOOK-STYLE POST REACTIONS & SHARE BAR ==================== */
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
      document.getElementById('cmt-main-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  /* ==================== 4. FACEBOOK COMMENTS, COLLAPSIBLE REPLIES & PILL COMPOSER ==================== */
  function buildPillToolbarHtml() {
    return `
      <div class="cmt-media-preview" hidden>
        <img class="cmp-img" alt="Attachment preview" referrerpolicy="no-referrer" />
        <button type="button" class="cmp-remove" aria-label="Remove attachment">&times;</button>
      </div>
      <div class="cmt-toolbar fb-pill-toolbar">
        <div class="cmt-tool-btns">
          <button type="button" class="cmt-tool-btn" data-pick="emoji" title="Emoji" aria-label="Insert emoji">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>
          </button>
          <button type="button" class="cmt-tool-btn" data-pick="photo" title="Photo" aria-label="Attach photo">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          </button>
          <button type="button" class="cmt-tool-btn cmt-tool-gif" data-pick="gif" title="Search GIFs" aria-label="Search GIFs"><span>GIF</span></button>
          <button type="button" class="cmt-tool-btn" data-pick="sticker" title="Suisei Stickers" aria-label="Suisei Stickers">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z"/><path d="M15 3v6h6"/><path d="M8 13h.01"/><path d="M12 13h.01"/><path d="M9 16.5s1 1 2 1 2-1 2-1"/></svg>
          </button>
          <input type="file" class="sr-only" data-file-input accept="image/png,image/jpeg,image/webp,image/gif" />
        </div>
        <div class="cmt-tool-right">
          <button type="submit" class="fb-send-btn" title="Send reply (Enter)" aria-label="Send reply">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
          </button>
        </div>
      </div>
      <div class="cmt-picker-pop" data-picker-pop hidden></div>
    `;
  }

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
    const idInputs = root.querySelector('#cmt-id-inputs');
    const idChip = root.querySelector('#cmt-id-chip');
    const idDisplay = root.querySelector('#cmt-id-display');
    const idEditBtn = root.querySelector('#cmt-id-edit');
    const composerAva = root.querySelector('#cmt-composer-ava');
    const bodyIn = root.querySelector('#cmt-body');
    const statusEl = root.querySelector('#cmt-status');
    const adminBtn = root.querySelector('#cmt-admin-btn');
    const sortTrigger = root.querySelector('#fb-sort-trigger');
    const sortLabel = root.querySelector('#fb-sort-label');
    const sortMenu = root.querySelector('#fb-sort-menu');
    const mainShell = mainForm?.querySelector('[data-composer-shell]');

    const submitMain = () => mainForm?.requestSubmit?.();
    const mainComposer = mainShell ? bindComposerShell(mainShell, submitMain) : null;

    const prof = getProfile();
    if (nameIn && prof.name) nameIn.value = prof.name;
    if (emailIn && prof.email) emailIn.value = prof.email;

    let comments = [];
    let sortMode = 'relevant'; // 'relevant' | 'newest' | 'all'
    let visibleParentLimit = 8;
    const expandedThreads = new Set();     // parent comment IDs whose replies are expanded
    const replyVisibleLimits = new Map();  // parentId -> how many replies shown (starts at 4)
    const expandedTexts = new Set();       // comment IDs with "See more" expanded
    const openReplyTargets = new Map();    // parentId -> { replyToId, replyToName }
    let lastDismissedCmtReactId = null;
    let cmtDockDismissedAt = 0;
    let editingIdentity = !prof.name;

    function syncIdentityUI() {
      const unlocked = Boolean(getAdminKey());
      const curName = unlocked ? 'SuiiKawaii' : (nameIn?.value || '').trim();
      if (adminBtn) {
        adminBtn.classList.toggle('is-on', unlocked);
        adminBtn.textContent = unlocked ? '✦ Author ON' : '🔑 Author';
      }
      if (unlocked && nameIn) nameIn.value = 'SuiiKawaii';

      if (composerAva) {
        if (unlocked) {
          composerAva.innerHTML = `<img src="/assets/ringo.gif" alt="SuiiKawaii" />`;
          composerAva.style.background = '';
        } else {
          const initials = (curName || '?').slice(0, 2).toUpperCase();
          const hue = avatarHue(curName || 'Guest');
          composerAva.textContent = initials;
          composerAva.style.background = `linear-gradient(135deg, hsl(${hue}, 78%, 48%), hsl(${(hue + 38) % 360}, 82%, 34%))`;
        }
      }

      const showChip = Boolean(curName && !editingIdentity);
      if (idInputs) idInputs.hidden = showChip;
      if (idChip) idChip.hidden = !showChip;
      if (idDisplay) idDisplay.textContent = curName || 'Guest';
    }
    syncIdentityUI();

    nameIn?.addEventListener('input', syncIdentityUI);
    idEditBtn?.addEventListener('click', () => {
      editingIdentity = true;
      syncIdentityUI();
      nameIn?.focus();
    });

    // Facebook Sort Dropdown (Most relevant / Newest / All comments)
    const SORT_NAMES = { relevant: 'Most relevant', newest: 'Newest', all: 'All comments' };
    sortTrigger?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!sortMenu) return;
      const open = sortMenu.hidden;
      sortMenu.hidden = !open;
      sortTrigger.setAttribute('aria-expanded', String(open));
    });

    root.querySelectorAll('[data-cmt-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sortMode = btn.getAttribute('data-cmt-sort') || 'relevant';
        if (sortLabel) sortLabel.textContent = SORT_NAMES[sortMode] || 'Most relevant';
        root.querySelectorAll('[data-cmt-sort]').forEach((b) => b.classList.toggle('active', b === btn));
        if (sortMenu) sortMenu.hidden = true;
        sortTrigger?.setAttribute('aria-expanded', 'false');
        renderThread();
      });
    });

    adminBtn?.addEventListener('click', async () => {
      if (getAdminKey()) {
        setAdminKey('');
        editingIdentity = !(nameIn?.value || '').trim();
        syncIdentityUI();
        renderThread();
        return;
      }
      if (typeof window.openAuthorAuthModal === 'function') {
        const verifiedKey = await window.openAuthorAuthModal((k) => api.verifyAdminKey(k));
        if (verifiedKey) {
          setAdminKey(verifiedKey);
          editingIdentity = false;
          syncIdentityUI();
          renderThread();
          window.suiseiSfx?.play('celebrate');
        }
        return;
      }
      const key = prompt('Enter Author Admin Key:');
      if (key && key.trim()) {
        const cleaned = key.trim();
        try {
          await api.verifyAdminKey(cleaned);
          setAdminKey(cleaned);
          editingIdentity = false;
          syncIdentityUI();
          renderThread();
          window.suiseiSfx?.play('pop');
        } catch (err) {
          window.suiseiSfx?.play('unpop');
          alert(err?.message || 'Invalid Author key');
        }
      }
    });

    function renderInlineReacts(c) {
      const entries = Object.entries(c.reactions || {})
        .filter(([, v]) => Number(v) > 0)
        .sort((a, b) => Number(b[1]) - Number(a[1]));
      const total = entries.reduce((s, [, v]) => s + Number(v), 0);
      if (!total) return '';
      const emojis = entries.slice(0, 3).map(([k]) => POST_REACTIONS[k]?.emoji || '👍').join('');
      const tip = entries.map(([k, v]) => `${POST_REACTIONS[k]?.label || k}: ${v}`).join(' · ');
      return `<span class="cmt-inline-reacts" title="${esc(tip)}">${emojis} <b>${total}</b></span>`;
    }

    function renderBodyWithSeeMore(c, isReply) {
      const mentionHtml = isReply && c.replyToName
        ? `<span class="cmt-mention">${esc(c.replyToName)}</span>`
        : '';
      const raw = String(c.body || '');
      if (!raw && !mentionHtml) return '';

      const lines = raw.split('\n');
      const isLong = raw.length > 260 || lines.length > 4;
      const expanded = expandedTexts.has(c.id);

      if (!isLong || expanded) {
        const lessBtn = isLong ? ` <button type="button" class="cmt-see-more" data-toggle-text="${esc(c.id)}">See less</button>` : '';
        return `<div class="cmt-text">${mentionHtml}${formatBody(raw)}${lessBtn}</div>`;
      }

      const clipped = lines.length > 4 ? lines.slice(0, 4).join('\n').slice(0, 260) : raw.slice(0, 260);
      return `<div class="cmt-text">${mentionHtml}${formatBody(clipped.trimEnd())}… <button type="button" class="cmt-see-more" data-toggle-text="${esc(c.id)}">See more</button></div>`;
    }

    function renderCard(c, rootParentId = null) {
      const isReply = Boolean(rootParentId);
      const threadRootId = rootParentId || c.id;
      const hue = avatarHue(c.authorName || 'S');
      const initials = (c.authorName || '?').trim().slice(0, 2).toUpperCase();
      const canDelete = Boolean(getAdminKey()) || Boolean(c.isMine) || (!api.isRemote() && c.clientId === getClientId());
      const avaHtml = c.isAdmin
        ? `<img class="cmt-ava-img" src="/assets/ringo.gif" alt="SuiiKawaii" />`
        : `<span class="cmt-ava" style="--ava-h:${hue};">${esc(initials)}</span>`;
      const myMeta = c.myReaction ? POST_REACTIONS[c.myReaction] : null;
      const safeMedia = sanitizeClientMedia(c.mediaUrl);

      return `
        <div class="cmt-item ${isReply ? 'is-reply' : ''}" id="comment-${esc(c.id)}">
          <div class="cmt-row">
            ${avaHtml}
            <div class="cmt-main">
              <div class="fb-cmt-body-wrap">
                <div class="fb-cmt-content">
                  <div class="fb-cmt-top">
                    <strong class="cmt-author">${esc(c.authorName)}</strong>
                    ${c.isAdmin ? '<span class="cmt-author-badge">✦ Author</span>' : ''}
                    <span class="cmt-dot-sep">·</span>
                    <span class="cmt-time">${timeAgo(c.createdAt)}</span>
                  </div>
                  ${renderBodyWithSeeMore(c, isReply)}
                  ${safeMedia.url ? `<div class="cmt-media-wrap"><img class="cmt-media-img ${safeMedia.kind === 'gif' ? 'is-gif' : ''}" src="${esc(safeMedia.url)}" alt="Comment attachment" loading="lazy" referrerpolicy="no-referrer" /></div>` : ''}
                </div>

                <div class="cmt-more-wrap">
                  <button type="button" class="cmt-more-btn" data-more-btn="${esc(c.id)}" aria-label="Comment options">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>
                  </button>
                  <div class="cmt-more-pop" data-more-pop="${esc(c.id)}" hidden>
                    <button type="button" class="cmt-more-opt" data-copy-cid="${esc(c.id)}">🔗 Copy link</button>
                    ${canDelete ? `<button type="button" class="cmt-more-opt danger" data-del-id="${esc(c.id)}">🗑 Delete</button>` : ''}
                  </div>
                </div>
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
                    ${myMeta ? `${myMeta.emoji} ${myMeta.label}` : '👍 Like'}
                  </button>
                </div>

                <button
                  type="button"
                  class="cmt-fb-link cmt-reply-btn"
                  data-root-id="${esc(threadRootId)}"
                  data-reply-id="${esc(c.id)}"
                  data-reply-to="${esc(c.authorName)}"
                >Reply</button>

                <button
                  type="button"
                  class="cmt-fb-link cmt-share-btn"
                  data-copy-cid="${esc(c.id)}"
                >Share</button>

                ${renderInlineReacts(c)}
              </div>
            </div>
          </div>
        </div>
      `;
    }

    function renderInlineReplyComposer(parentId, target) {
      const unlocked = Boolean(getAdminKey());
      const curName = unlocked ? 'SuiiKawaii' : (nameIn?.value || getProfile().name || '').trim();
      const curEmail = (emailIn?.value || getProfile().email || '').trim();
      const hue = avatarHue(curName || 'Guest');
      const avaHtml = unlocked
        ? `<img src="/assets/ringo.gif" alt="SuiiKawaii" />`
        : esc((curName || '?').slice(0, 2).toUpperCase());

      return `
        <form class="fb-inline-reply-form" data-inline-reply-form="${esc(parentId)}">
          ${target?.replyToName ? `
            <div class="fb-reply-target-bar">
              <span>Replying to <strong>@${esc(target.replyToName)}</strong></span>
              <button type="button" class="fb-reply-target-x" data-close-reply="${esc(parentId)}" title="Cancel reply">&times;</button>
            </div>
          ` : ''}
          ${!curName ? `
            <div class="fb-id-inputs" style="padding-left:2.2rem;">
              <input type="text" name="rname" placeholder="Your name" required maxlength="48" />
              <input type="email" name="remail" placeholder="Email (optional)" value="${esc(curEmail)}" maxlength="160" />
            </div>
          ` : ''}
          <div class="fb-pill-row">
            <div class="fb-composer-ava" ${unlocked ? '' : `style="background:linear-gradient(135deg,hsl(${hue},78%,48%),hsl(${(hue + 38) % 360},82%,34%));"`}>${avaHtml}</div>
            <div class="cmt-input-shell fb-pill-shell" data-composer-shell>
              <textarea name="rbody" rows="1" placeholder="${target?.replyToName ? `Reply to ${esc(target.replyToName)}…` : 'Write a reply…'}" maxlength="2500"></textarea>
              ${buildPillToolbarHtml()}
            </div>
          </div>
        </form>
      `;
    }

    function revealCommentById(cid) {
      const target = comments.find((c) => c.id === cid);
      if (!target) return;
      if (target.parentId) {
        expandedThreads.add(target.parentId);
        replyVisibleLimits.set(target.parentId, 999);
      }
      visibleParentLimit = Math.max(visibleParentLimit, comments.length);
      renderThread();
      setTimeout(() => {
        const el = document.getElementById(`comment-${cid}`);
        if (el) {
          el.classList.add('cmt-highlight');
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => el.classList.remove('cmt-highlight'), 2400);
        }
      }, 60);
    }
    window.__suiRevealComment = revealCommentById;

    function renderThread(focusParentId = null) {
      syncCommentCountBadge(comments.length);
      if (!listEl) return;
      if (!comments.length) {
        listEl.innerHTML = '<div class="cmt-empty">No comments yet — be the first to drop a comment, GIF, or sticker! ☄️</div>';
        return;
      }

      const childrenMap = new Map();
      for (const c of comments) {
        if (!c.parentId) continue;
        if (!childrenMap.has(c.parentId)) childrenMap.set(c.parentId, []);
        childrenMap.get(c.parentId).push(c);
      }

      const parents = comments.filter((c) => !c.parentId);
      if (sortMode === 'relevant') {
        parents.sort((a, b) => {
          const sa = (a.likes || 0) * 2 + (childrenMap.get(a.id)?.length || 0) * 3;
          const sb = (b.likes || 0) * 2 + (childrenMap.get(b.id)?.length || 0) * 3;
          return sb - sa || new Date(b.createdAt) - new Date(a.createdAt);
        });
      } else if (sortMode === 'newest') {
        parents.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      } else {
        parents.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      }

      const shownParents = parents.slice(0, visibleParentLimit);
      const hiddenParentsCount = Math.max(0, parents.length - shownParents.length);

      let html = shownParents
        .map((p) => {
          const allReplies = (childrenMap.get(p.id) || []).sort(
            (a, b) => new Date(a.createdAt) - new Date(b.createdAt)
          );
          const isOpen = expandedThreads.has(p.id);
          const hasReplyComposer = openReplyTargets.has(p.id);
          const replyLimit = replyVisibleLimits.get(p.id) || 4;
          const shownReplies = allReplies.slice(0, replyLimit);
          const moreReplies = Math.max(0, allReplies.length - shownReplies.length);

          let branchHtml = '';
          if (allReplies.length > 0 || hasReplyComposer) {
            const toggleLabel = isOpen
              ? `Hide ${allReplies.length === 1 ? 'reply' : `${allReplies.length} replies`}`
              : `View ${allReplies.length} ${allReplies.length === 1 ? 'reply' : 'replies'}`;

            branchHtml = `
              <div class="cmt-replies-branch">
                ${allReplies.length > 0 ? `
                  <button type="button" class="cmt-replies-toggle ${isOpen ? 'is-open' : ''}" data-toggle-thread="${esc(p.id)}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                    <span>${toggleLabel}</span>
                  </button>
                ` : ''}
                ${(isOpen || hasReplyComposer) ? `
                  <div class="cmt-replies-list">
                    ${isOpen ? shownReplies.map((r) => renderCard(r, p.id)).join('') : ''}
                    ${isOpen && moreReplies > 0 ? `
                      <button type="button" class="cmt-replies-toggle" data-more-replies="${esc(p.id)}">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                        <span>View ${moreReplies} more ${moreReplies === 1 ? 'reply' : 'replies'}</span>
                      </button>
                    ` : ''}
                    ${(isOpen || hasReplyComposer) ? renderInlineReplyComposer(p.id, openReplyTargets.get(p.id) || { replyToId: p.id, replyToName: '' }) : ''}
                  </div>
                ` : ''}
              </div>
            `;
          }

          return `<div class="cmt-thread">${renderCard(p, null)}${branchHtml}</div>`;
        })
        .join('');

      if (hiddenParentsCount > 0 || (parents.length > 8 && visibleParentLimit > 8)) {
        html += `<div class="cmt-more-feed-row">`;
        if (hiddenParentsCount > 0) {
          html += `<button type="button" class="cmt-more-feed-btn" id="cmt-load-more-parents">View more comments (${hiddenParentsCount})</button>`;
        } else {
          html += `<span></span>`;
        }
        if (visibleParentLimit > 8) {
          html += `<button type="button" class="cmt-more-feed-btn" id="cmt-collapse-parents">Show fewer comments</button>`;
        }
        html += `</div>`;
      }

      listEl.innerHTML = html;

      // 1. Lightbox zoom on comment attachments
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

      // 2. See more / See less on long comment bodies
      listEl.querySelectorAll('[data-toggle-text]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-toggle-text');
          if (!id) return;
          if (expandedTexts.has(id)) expandedTexts.delete(id);
          else expandedTexts.add(id);
          renderThread();
        });
      });

      // 3. Expand / Collapse reply threads ("View N replies" / "Hide replies")
      listEl.querySelectorAll('[data-toggle-thread]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pid = btn.getAttribute('data-toggle-thread');
          if (!pid) return;
          if (expandedThreads.has(pid)) {
            expandedThreads.delete(pid);
            openReplyTargets.delete(pid);
          } else {
            expandedThreads.add(pid);
            if (!replyVisibleLimits.has(pid)) replyVisibleLimits.set(pid, 4);
          }
          window.suiseiSfx?.play('tab');
          renderThread();
        });
      });

      listEl.querySelectorAll('[data-more-replies]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pid = btn.getAttribute('data-more-replies');
          if (!pid) return;
          replyVisibleLimits.set(pid, (replyVisibleLimits.get(pid) || 4) + 6);
          renderThread();
        });
      });

      document.getElementById('cmt-load-more-parents')?.addEventListener('click', () => {
        visibleParentLimit += 10;
        renderThread();
      });
      document.getElementById('cmt-collapse-parents')?.addEventListener('click', () => {
        visibleParentLimit = 8;
        renderThread();
      });

      // 4. Three-dot menus + Copy Share links + Delete
      listEl.querySelectorAll('[data-more-btn]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const cid = btn.getAttribute('data-more-btn');
          const pop = listEl.querySelector(`[data-more-pop="${CSS.escape(cid || '')}"]`);
          listEl.querySelectorAll('.cmt-more-pop').forEach((p) => { if (p !== pop) p.hidden = true; });
          if (pop) pop.hidden = !pop.hidden;
        });
      });

      listEl.querySelectorAll('[data-copy-cid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const cid = btn.getAttribute('data-copy-cid');
          const shareUrl = `${location.origin}${location.pathname}#comment-${cid}`;
          try {
            await navigator.clipboard.writeText(shareUrl);
            const orig = btn.textContent;
            btn.textContent = btn.classList.contains('cmt-share-btn') ? 'Copied!' : '✓ Link copied';
            window.suiseiSfx?.play('pop');
            setTimeout(() => { btn.textContent = orig; }, 1100);
          } catch {}
        });
      });

      listEl.querySelectorAll('[data-del-id]').forEach((btn) => {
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

      // 5. Comment hover reaction docks (auto-close immediately on pick!)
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

      // 6. Reply buttons (works on ANY parent comment OR nested reply -> opens/expands thread + focuses inline Facebook pill!)
      listEl.querySelectorAll('.cmt-reply-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const rootId = btn.getAttribute('data-root-id');
          const replyId = btn.getAttribute('data-reply-id');
          const replyTo = btn.getAttribute('data-reply-to') || '';
          if (!rootId) return;
          expandedThreads.add(rootId);
          openReplyTargets.set(rootId, { replyToId: replyId || rootId, replyToName: replyTo });
          renderThread(rootId);
        });
      });

      // 7. Bind all open inline Facebook reply pill composers
      listEl.querySelectorAll('[data-inline-reply-form]').forEach((rform) => {
        const pid = rform.getAttribute('data-inline-reply-form');
        const rShell = rform.querySelector('[data-composer-shell]');
        const submitReply = () => rform.requestSubmit?.();
        const rComp = rShell ? bindComposerShell(rShell, submitReply) : null;

        rform.querySelector('[data-close-reply]')?.addEventListener('click', () => {
          if (pid) openReplyTargets.delete(pid);
          renderThread();
        });

        rform.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && e.target?.closest?.('[data-picker-pop]')) e.preventDefault();
        }, true);

        rform.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (document.activeElement?.closest?.('[data-picker-pop]')) return;
          const fd = new FormData(rform);
          const unlocked = Boolean(getAdminKey());
          const rname = unlocked
            ? 'SuiiKawaii'
            : String(fd.get('rname') || nameIn?.value || getProfile().name || '').trim();
          const remail = String(fd.get('remail') || emailIn?.value || getProfile().email || '').trim();
          const rbody = String(fd.get('rbody') || '').trim();
          const rmedia = rComp?.getMedia() || '';
          if (!rname) {
            rform.querySelector('input[name="rname"]')?.focus();
            return;
          }
          if (!rbody && !rmedia) return;
          const target = openReplyTargets.get(pid) || { replyToId: pid, replyToName: '' };
          try {
            const created = await api.postComment({
              slug,
              postTitle,
              parentId: pid,
              replyToId: target.replyToId || pid,
              replyToName: target.replyToName || '',
              authorName: rname,
              authorEmail: remail,
              body: rbody,
              mediaUrl: rmedia,
            });
            if (nameIn && !nameIn.value) nameIn.value = rname;
            if (emailIn && !emailIn.value && remail) emailIn.value = remail;
            editingIdentity = false;
            syncIdentityUI();
            comments.push(created);
            expandedThreads.add(pid);
            replyVisibleLimits.set(pid, Math.max(replyVisibleLimits.get(pid) || 4, comments.filter((x) => x.parentId === pid).length));
            openReplyTargets.set(pid, { replyToId: pid, replyToName: '' });
            window.suiseiSfx?.play('pop');
            renderThread(pid);
          } catch (err) {
            alert(err.message || 'Could not send reply');
          }
        });
      });

      if (focusParentId) {
        const ta = listEl.querySelector(`[data-inline-reply-form="${CSS.escape(focusParentId)}"] textarea`);
        ta?.focus();
      }

      if (location.hash && location.hash.startsWith('#comment-')) {
        const targetId = location.hash.slice('#comment-'.length);
        const hit = document.getElementById(`comment-${targetId}`);
        if (hit && !hit.dataset.highlighted) {
          hit.dataset.highlighted = '1';
          hit.classList.add('cmt-highlight');
          hit.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => hit.classList.remove('cmt-highlight'), 2400);
        } else if (!hit && comments.some((c) => c.id === targetId && c.parentId) && !root.dataset.hashExpanded) {
          root.dataset.hashExpanded = '1';
          revealCommentById(targetId);
        }
      }
    }

    mainForm?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target?.closest?.('[data-picker-pop]')) e.preventDefault();
    }, true);

    mainForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (document.activeElement?.closest?.('[data-picker-pop]')) return;
      const authorName = getAdminKey() ? 'SuiiKawaii' : (nameIn?.value || '').trim();
      const authorEmail = (emailIn?.value || '').trim();
      const body = (bodyIn?.value || '').trim();
      const mediaUrl = mainComposer?.getMedia() || '';
      if (!authorName) {
        editingIdentity = true;
        syncIdentityUI();
        nameIn?.focus();
        return;
      }
      if (!body && !mediaUrl) {
        if (statusEl) statusEl.textContent = 'Write a comment or pick a GIF!';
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
        editingIdentity = false;
        syncIdentityUI();
        comments.push(created);
        if (bodyIn) { bodyIn.value = ''; autoResizeTextarea(bodyIn); }
        mainComposer?.clearMedia();
        if (statusEl) statusEl.textContent = '';
        window.suiseiSfx?.play('pop');
        const rect = mainForm.getBoundingClientRect();
        window.burstSparklesAt?.(rect.left + rect.width * 0.85, rect.top + rect.height - 16, 14);
        renderThread();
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
