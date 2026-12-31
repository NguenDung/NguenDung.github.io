#!/usr/bin/env node
/**
 * Fetches complete live data for SuiiKawaii blog:
 *   1. Dedicated Hoshimachi Suisei Live / Upcoming / Latest Streams (separated cleanly!)
 *      combining YouTube /live real-time probe + Holodule + Suisei Channel RSS titles
 *   2. ALL Hololive Girls Streams (JP, EN, ID, DEV_IS — ZERO truncation, excluding Suisei)
 *   3. Hololive & Official Branch Videos (JP, EN, ID, DEV_IS MVs, Shorts, HoloGra)
 *   4. CTF Contests (CTFtime + Hack The Box)
 *   5. Official Hoshimachi Suisei Merch from shop.hololivepro.com
 *   6. FULL Official Hoshimachi Suisei Discography -> src/data/suisei-music.json
 *      (All Albums & Singles from /releases + MV + Covers + 3D Live + Karaoke + MGO + Collabs!)
 */
import fs from 'node:fs';
import path from 'node:path';

const SUISEI_CHANNEL_ID = 'UC5CwaMl1eIgY8h02uZw7u8A';

const SUISEI_PLAYLISTS = [
  { key: 'mv', label: 'MV', name: 'Official Music Videos', id: 'PLAo9RlHR2tDZwddeEyp9nTfpaFB58DrXd' },
  { key: 'covers', label: 'Covers', name: '☄ Cover Songs ☄', id: 'PLAo9RlHR2tDakgakxbOxT9dAZD0rpwvXQ' },
  { key: 'live', label: '3D Live', name: '3D Live Performances', id: 'PLAo9RlHR2tDYyj9SAzpX-C55xHpThZwDU' },
  { key: 'karaoke', label: 'Karaoke', name: '歌枠 · Singing Streams', id: 'PLAo9RlHR2tDaVNy6eZb-LQWj2W7LxYTCW' },
  { key: 'mgo', label: 'MGO', name: 'Midnight Grand Orchestra', id: 'PLAo9RlHR2tDYvFj5mxCkNHXCw4qqpQG7Z' },
  { key: 'collabs', label: 'Collabs', name: 'Featured & Collabs', id: 'PLAo9RlHR2tDZRNIVsqxS3U8kTgyROY1Xg' },
];

const VIDEO_CHANNELS = [
  { name: '星街すいせい (Suisei)', id: 'UC5CwaMl1eIgY8h02uZw7u8A', branch: 'JP' },
  { name: 'hololive Official', id: 'UCJFZiqLMntJufDCHc6bQixg', branch: 'JP' },
  { name: 'hololive English', id: 'UCotXwY6s8pWmuWd_snKYjhg', branch: 'EN' },
  { name: 'hololive Indonesia', id: 'UCfrWoRGlawPQDQxxeIDRP0Q', branch: 'ID' },
  { name: 'hololive DEV_IS', id: 'UC10wVt6hoQiwySRhz7RdOUA', branch: 'ReGLOSS' },
  { name: 'さくらみこ (Miko)', id: 'UC-hM6YJuNYVAmUWxeIr9FeA', branch: 'JP' },
  { name: 'AZKi', id: 'UC0TXe_LYZ4scaW2XMyi5_kw', branch: 'JP' },
  { name: '宝鐘マリン (Marine)', id: 'UCCzUftO8KOVkV4wQG1vkUvg', branch: 'JP' },
  { name: '兎田ぺこら (Pekora)', id: 'UC1DCedRgGHBdm81E1llLhOQ', branch: 'JP' },
  { name: '白上フブキ (Fubuki)', id: 'UCdn5BQ06XqgXoAxIhbqw5Rg', branch: 'JP' },
  { name: '常闇トワ (Towa)', id: 'UC1uv2Oq6kNxgATlIiez59hw', branch: 'JP' },
  { name: 'Mori Calliope', id: 'UCL_qhgtOy0dy1Agp8vkySQg', branch: 'EN' },
  { name: 'Kobo Kanaeru', id: 'UCjLEmnpCNeisMxy134KPwWw', branch: 'ID' },
];

// Accurate classification across ALL Hololive branches & units: JP · EN · ID · ReGLOSS · FLOW GLOW · Asobi★
const EN_MEMBERS = new Set([
  'calli', 'calliope', 'kiara', 'ina', 'inanis', 'gura', 'ame', 'amelia',
  'irys', 'kronii', 'mumei', 'bae', 'baelz', 'fauna', 'sana',
  'shiori', 'bijou', 'biboo', 'nerissa', 'fuwamoco', 'fuwawa', 'mococo',
  'elizabeth', 'erb', 'gigi', 'cecilia', 'cc', 'raora',
  'holoen', 'hololive english',
]);

const ID_MEMBERS = new Set([
  'risu', 'moona', 'iofi', 'ollie', 'anya', 'reine', 'zeta', 'kaela', 'kobo',
  'holoid', 'hololive indonesia',
]);

const REGLOSS_RX = /regloss|火威青|音乃瀬奏|一条莉々華|儒烏風亭らでん|轟はじめ|hiodoshi|otonose|ichijou|juufuutei|todoroki/i;
const FLOWGLOW_RX = /flow\s*glow|響咲リオナ|虎金妃笑虎|水宮枢|輪堂千速|綺々羅々ヴィヴィ|isaki|koganei|mizumiya|rindo|kikirara/i;
const ASOBI_RX = /アソビ[★☆]?まわり隊|百灯キョーコ|熱千めら|鈴鳴つづり|宙科そぴあ|asobi|momoto|atsuchi|suzunari|sorashina/i;

function detectBranch(talent = '', title = '') {
  const combined = `${talent} ${title}`;
  if (ASOBI_RX.test(combined)) return 'Asobi';
  if (FLOWGLOW_RX.test(combined)) return 'FLOW GLOW';
  if (REGLOSS_RX.test(combined)) return 'ReGLOSS';
  const low = talent.trim().toLowerCase();
  for (const name of EN_MEMBERS) {
    if (low === name || low.includes(name)) return 'EN';
  }
  for (const name of ID_MEMBERS) {
    if (low === name || low.includes(name)) return 'ID';
  }
  return 'JP';
}

const MEMBER_REGEX = /メン限|メンバー限定|メンバーシップ限定|members?\s*-?\s*only|membership\s*(?:only|stream|exclusive)|member'?s?\s*stream|🔒\s*メン/i;

function isMembersOnlyTitle(title = '') {
  return MEMBER_REGEX.test(title);
}

async function enrichStreamsWithOembed(streams = []) {
  // Batch YouTube oEmbed (no API key needed, ~1.2s total) to get real stream titles & detect Members-Only!
  const batchSize = 18;
  for (let i = 0; i < streams.length; i += batchSize) {
    const chunk = streams.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (st) => {
        try {
          const r = await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(st.vid)}&format=json`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (r.ok) {
            const j = await r.json();
            if (j?.title && (!st.title || st.title === '星街すいせい Stream / Live')) {
              st.title = String(j.title).trim();
            }
          }
        } catch {}
        st.isMember = Boolean(st.isMember || isMembersOnlyTitle(st.title || ''));
      })
    );
  }
}

function decodeXml(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function fetchSuiseiRssMap() {
  const map = new Map();
  const list = [];
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${SUISEI_CHANNEL_ID}`, {
      headers: { 'User-Agent': 'SuiiKawaiiBlog/2.2' },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return { map, list };
    const xml = await res.text();
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const b = m[1];
      const vid = b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] || '';
      const title = decodeXml(b.match(/<title>([^<]+)<\/title>/)?.[1] || '');
      const published = b.match(/<published>([^<]+)<\/published>/)?.[1] || '';
      const link = b.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || `https://www.youtube.com/watch?v=${vid}`;
      if (!vid || !title) continue;
      const isShort = /\/shorts\//i.test(link) || /#shorts?\b/i.test(title);
      const isFreeChat = /フリーチャット|free\s*chat/i.test(title);
      const entry = { vid, title, published, url: link, isShort, isFreeChat };
      map.set(vid, entry);
      list.push(entry);
    }
  } catch (e) {
    console.warn('Suisei RSS fetch failed:', e.message);
  }
  return { map, list };
}

async function fetchSuiseiStreamsTab() {
  const streams = [];
  const seen = new Set();
  try {
    const res = await fetch(`https://www.youtube.com/channel/${SUISEI_CHANNEL_ID}/streams`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return streams;
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!m) return streams;
    const data = JSON.parse(m[1]);

    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.lockupViewModel && n.lockupViewModel.contentId) {
        const lm = n.lockupViewModel;
        const vid = String(lm.contentId);
        if (vid.length !== 11 || seen.has(vid)) return;
        const title = String(lm.metadata?.lockupMetadataViewModel?.title?.content || '').trim();
        if (!title) return;
        const isFreeChat = /フリーチャット|free\s*chat/i.test(title);
        const rows = lm.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        const parts = rows
          .flatMap((row) => (row.metadataParts || []).map((p) => p.text?.content || ''))
          .filter(Boolean);
        const metaText = parts.join(' · ');
        const isLive = /\bwatching\b/i.test(metaText);
        const isUpcoming = /\bwaiting\b|Scheduled for/i.test(metaText);
        if (isFreeChat && !isLive) return;

        seen.add(vid);
        const relLabel =
          parts.find((p) => /Streamed|Scheduled|watching|waiting|ago/i.test(p)) ||
          parts[parts.length - 1] ||
          '';
        const isMember = isMembersOnlyTitle(title) || /Members only/i.test(metaText);

        streams.push({
          vid,
          title,
          url: `https://www.youtube.com/watch?v=${vid}`,
          start: '',
          relLabel: relLabel.replace(/^Streamed\s+/i, ''),
          thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          isLive,
          isMember,
          status: isLive ? 'live' : isUpcoming ? 'upcoming' : 'ended',
        });
      }
      if (Array.isArray(n)) n.forEach(walk);
      else Object.values(n).forEach(walk);
    };
    walk(data);
  } catch (e) {
    console.warn('Suisei /streams tab fetch failed:', e.message);
  }
  return streams.slice(0, 24);
}

async function fetchSuiseiVideosTab() {
  const videos = [];
  const seen = new Set();
  try {
    const res = await fetch(`https://www.youtube.com/channel/${SUISEI_CHANNEL_ID}/videos`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return videos;
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!m) return videos;
    const data = JSON.parse(m[1]);
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.videoRenderer?.videoId) {
        const v = n.videoRenderer;
        const vid = String(v.videoId);
        const title = v.title?.runs?.[0]?.text || v.title?.simpleText || '';
        if (vid.length === 11 && title && !seen.has(vid)) {
          seen.add(vid);
          const rel = v.publishedTimeText?.simpleText || '';
          const dur = v.lengthText?.simpleText || '';
          const isMv = /mv|music video|official|オリジナル|歌ってみた|cover|dancemv/i.test(title);
          videos.push({
            vid,
            title: title.trim(),
            url: `https://www.youtube.com/watch?v=${vid}`,
            relLabel: rel,
            duration: dur,
            thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            kind: isMv ? 'MV' : 'Video',
            isMember: isMembersOnlyTitle(title),
          });
        }
      }
      if (n.lockupViewModel && n.lockupViewModel.contentId) {
        const lm = n.lockupViewModel;
        const vid = String(lm.contentId);
        const title = String(lm.metadata?.lockupMetadataViewModel?.title?.content || '').trim();
        if (vid.length === 11 && title && !seen.has(vid)) {
          seen.add(vid);
          const rows = lm.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
          const parts = rows.flatMap((r) => (r.metadataParts || []).map((p) => p.text?.content || '')).filter(Boolean);
          const rel = parts.find((p) => /ago|day|week|month|year/i.test(p)) || parts[parts.length - 1] || '';
          const isMv = /mv|music video|official|オリジナル|歌ってみた|cover|dancemv/i.test(title);
          videos.push({
            vid,
            title,
            url: `https://www.youtube.com/watch?v=${vid}`,
            relLabel: rel,
            duration: '',
            thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            kind: isMv ? 'MV' : 'Video',
            isMember: isMembersOnlyTitle(title),
          });
        }
      }
      if (Array.isArray(n)) n.forEach(walk);
      else Object.values(n).forEach(walk);
    };
    walk(data);
  } catch (e) {
    console.warn('Suisei /videos tab fetch failed:', e.message);
  }
  return videos.slice(0, 24);
}

async function fetchSuiseiShortsTab() {
  const shorts = [];
  const seen = new Set();
  try {
    const res = await fetch(`https://www.youtube.com/channel/${SUISEI_CHANNEL_ID}/shorts`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return shorts;
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!m) return shorts;
    const data = JSON.parse(m[1]);
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      if (n.shortsLockupViewModel) {
        const s = n.shortsLockupViewModel;
        const vid = s.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
          String(s.entityId || '').replace(/^shorts-shelf-item-/, '');
        const title = String(s.overlayMetadata?.primaryText?.content || s.accessibilityText || '').trim();
        const views = String(s.overlayMetadata?.secondaryText?.content || '').trim();
        if (vid && vid.length === 11 && title && !seen.has(vid)) {
          seen.add(vid);
          shorts.push({
            vid,
            title,
            url: `https://www.youtube.com/shorts/${vid}`,
            relLabel: views || 'Short',
            thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            kind: 'Short',
            isMember: isMembersOnlyTitle(title),
          });
        }
      }
      if (Array.isArray(n)) n.forEach(walk);
      else Object.values(n).forEach(walk);
    };
    walk(data);
  } catch (e) {
    console.warn('Suisei /shorts tab fetch failed:', e.message);
  }
  return shorts.slice(0, 24);
}

async function fetchSuiseiCommunityPosts() {
  const posts = [];
  const seen = new Set();
  try {
    const res = await fetch(`https://www.youtube.com/channel/${SUISEI_CHANNEL_ID}/posts`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return posts;
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!m) return posts;
    const data = JSON.parse(m[1]);
    const walk = (n) => {
      if (!n || typeof n !== 'object') return;
      const bp = n.backstagePostRenderer || n.sharedPostRenderer;
      if (bp?.postId && !seen.has(bp.postId)) {
        seen.add(bp.postId);
        const text = (bp.contentText?.runs || bp.content?.runs || []).map((r) => r.text || '').join('').trim();
        const time = bp.publishedTimeText?.runs?.[0]?.text || '';
        const likes = bp.voteCount?.simpleText || '';
        const att = bp.backstageAttachment || {};
        const img =
          att.backstageImageRenderer?.image?.thumbnails?.slice(-1)?.[0]?.url ||
          att.postMultiImageRenderer?.images?.[0]?.backstageImageRenderer?.image?.thumbnails?.slice(-1)?.[0]?.url ||
          att.videoRenderer?.thumbnail?.thumbnails?.slice(-1)?.[0]?.url ||
          '';
        const attachedVid = att.videoRenderer?.videoId || '';
        if (text) {
          posts.push({
            id: String(bp.postId),
            text: text.slice(0, 420),
            time,
            likes,
            image: img,
            attachedVid,
            url: `https://www.youtube.com/post/${bp.postId}`,
            source: 'YouTube Community',
          });
        }
      }
      if (Array.isArray(n)) n.forEach(walk);
      else Object.values(n).forEach(walk);
    };
    walk(data);
  } catch (e) {
    console.warn('Suisei /posts tab fetch failed:', e.message);
  }
  return posts.slice(0, 12);
}

async function probeSuiseiLiveRealtime() {
  try {
    const res = await fetch(`https://www.youtube.com/channel/${SUISEI_CHANNEL_ID}/live`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const vid = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/)?.[1];
    if (!vid) return null;
    const title = decodeXml(html.match(/<meta name="title" content="([^"]+)"/)?.[1] || 'Hoshimachi Suisei Live');
    const isLiveNow = /"isLiveNow":true/.test(html);
    const isUpcoming = /"isUpcoming":true/.test(html);
    const startTs = html.match(/"scheduledStartTime":"(\d+)"/)?.[1];
    const start = startTs ? new Date(Number(startTs) * 1000).toISOString() : new Date().toISOString();
    const isFreeChat = /フリーチャット|free\s*chat/i.test(title);

    // Ignore permanent Free Chat waiting room unless actually live
    if (isFreeChat && !isLiveNow) return { freeChatVid: vid, freeChatTitle: title };
    if (!isLiveNow && !isUpcoming) return null;

    return {
      vid,
      title,
      url: `https://www.youtube.com/watch?v=${vid}`,
      start,
      thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      isLive: isLiveNow,
      status: isLiveNow ? 'live' : 'upcoming',
    };
  } catch {
    return null;
  }
}

async function fetchHoloduleAllGirls(suiseiRssMap, realtimeProbe) {
  const suiseiStreams = [];
  const hololiveStreams = [];
  const seen = new Set();
  const nowMs = Date.now();

  try {
    // /lives/hololive = ALL Hololive girls (JP + EN + ID + DEV_IS), excluding Holostars
    const res = await fetch('https://schedule.hololive.tv/lives/hololive', {
      headers: { 'User-Agent': 'SuiiKawaiiBlog/2.2' },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const blocks = html.split('class="col-6 col-sm-4 col-md-3 schedule-card"').slice(1);

      for (const block of blocks) {
        const linkMatch = block.match(/href="(https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11}))"/);
        if (!linkMatch) continue;
        const url = linkMatch[1];
        const vid = linkMatch[2];
        if (seen.has(vid)) continue;
        seen.add(vid);

        const talent =
          block.match(/event_category':'([^']+)'/)?.[1]?.trim() ||
          block.match(/class="col text-right name"[^>]*>([\s\S]*?)<\/div>/)?.[1]?.replace(/<[^>]+>/g, '').trim() ||
          'Hololive';

        const start = block.match(/data-start-time="([^"]+)"/)?.[1] || '';
        const startMs = start ? new Date(start).getTime() : nowMs;
        const isLive = /border:\s*3px\s+(?:solid\s+red|red\s+solid)/i.test(block);
        const isSuisei = /すいせい|suisei/i.test(talent);
        const status = isLive ? 'live' : startMs > nowMs ? 'upcoming' : 'ended';

        if (isSuisei) {
          const rssHit = suiseiRssMap.get(vid);
          suiseiStreams.push({
            vid,
            title: rssHit?.title || '星街すいせい Stream / Live',
            url,
            start,
            thumb: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            isLive,
            status,
          });
        } else {
          hololiveStreams.push({
            vid,
            talent,
            branch: detectBranch(talent),
            url,
            start,
            thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
            isLive,
            status,
          });
        }
      }
    }
  } catch (e) {
    console.warn('Hololive streams fetch failed:', e.message);
  }

  // Merge real-time YouTube /live probe for Suisei (catches live/upcoming even faster than Holodule!)
  let freeChatUrl = 'https://www.youtube.com/watch?v=O9V_EFbgpKQ';
  if (realtimeProbe?.freeChatVid) {
    freeChatUrl = `https://www.youtube.com/watch?v=${realtimeProbe.freeChatVid}`;
  } else if (realtimeProbe?.vid) {
    const existing = suiseiStreams.find((s) => s.vid === realtimeProbe.vid);
    if (existing) {
      existing.isLive = realtimeProbe.isLive;
      existing.status = realtimeProbe.status;
      if (realtimeProbe.title) existing.title = realtimeProbe.title;
    } else {
      suiseiStreams.unshift(realtimeProbe);
    }
  }

  // Sort Suisei's own streams: Live -> Upcoming (soonest) -> Ended (newest)
  const rank = { live: 0, upcoming: 1, ended: 2 };
  suiseiStreams.sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    const at = new Date(a.start || 0).getTime();
    const bt = new Date(b.start || 0).getTime();
    return a.status === 'upcoming' ? at - bt : bt - at;
  });

  // Sort ALL other Hololive girls (ZERO truncation — keep full JP + EN + ID + DEV_IS!)
  const live = hololiveStreams
    .filter((s) => s.status === 'live')
    .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
  const upcoming = hololiveStreams
    .filter((s) => s.status === 'upcoming')
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
  const ended = hololiveStreams
    .filter((s) => s.status === 'ended')
    .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());

  return {
    suiseiStreams,
    freeChatUrl,
    hololiveStreams: [...live, ...upcoming, ...ended],
  };
}

async function fetchHololiveVideos(streamVids = new Set()) {
  const results = await Promise.all(
    VIDEO_CHANNELS.map(async (ch) => {
      try {
        const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${ch.id}`, {
          headers: { 'User-Agent': 'SuiiKawaiiBlog/2.2' },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) return [];
        const xml = await res.text();
        const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0, 8);
        return entries
          .map((m) => {
            const b = m[1];
            const vid = b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] || '';
            const title = decodeXml(b.match(/<title>([^<]+)<\/title>/)?.[1] || '');
            const published = b.match(/<published>([^<]+)<\/published>/)?.[1] || '';
            const link = b.match(/<link rel="alternate" href="([^"]+)"/)?.[1] || `https://www.youtube.com/watch?v=${vid}`;
            if (!vid || !title || streamVids.has(vid)) return null;
            const isShort = /\/shorts\//i.test(link) || /#shorts?\b/i.test(title);
            const isMv = /mv|official|music video|original|cover|歌ってみた|オリジナル|ミュージックビデオ|dancemv/i.test(title);
            const detectedBranch =
              ch.id === 'UC10wVt6hoQiwySRhz7RdOUA'
                ? FLOWGLOW_RX.test(title)
                  ? 'FLOW GLOW'
                  : 'ReGLOSS'
                : ASOBI_RX.test(title)
                  ? 'Asobi'
                  : ch.branch;
            return {
              vid,
              title,
              channel: ch.name,
              branch: detectedBranch,
              url: link,
              published,
              thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
              kind: isShort ? 'Short' : isMv ? 'MV' : 'Video',
              isMember: isMembersOnlyTitle(title),
            };
          })
          .filter(Boolean);
      } catch {
        return [];
      }
    })
  );

  const merged = [];
  const seen = new Set();
  for (const list of results) {
    for (const v of list) {
      if (seen.has(v.vid)) continue;
      seen.add(v.vid);
      merged.push(v);
    }
  }
  merged.sort((a, b) => new Date(b.published).getTime() - new Date(a.published).getTime());
  return merged.slice(0, 72);
}

async function fetchSuiseiMerch() {
  try {
    const res = await fetch('https://shop.hololivepro.com/en/collections/hoshimachisuisei/products.json?limit=18', {
      headers: { 'User-Agent': 'SuiiKawaiiBlog/2.2' },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const products = Array.isArray(data?.products) ? data.products : [];
    return products
      .filter((p) => p?.title && p?.handle && p?.images?.[0]?.src)
      .slice(0, 14)
      .map((p) => {
        const title = String(p.title).trim();
        let badge = 'Official Goods';
        if (/blu-ray|bd/i.test(title)) badge = 'Blu-ray';
        else if (/anniversary|fes\./i.test(title)) badge = 'Anniversary';
        else if (/live|supernova|concert/i.test(title)) badge = 'Live Goods';
        else if (/plush|mascot|friends/i.test(title)) badge = 'Plush';
        else if (/records|album|cd|vinyl/i.test(title)) badge = 'Music / CD';
        else if (/badge|acrylic|charm/i.test(title)) badge = 'Collector';

        const rawImg = String(p.images[0].src);
        const image = rawImg.includes('?') ? `${rawImg}&width=540` : `${rawImg}?width=540`;
        const v0 = Array.isArray(p.variants) ? p.variants[0] : null;
        const rawPrice = v0?.price ? Number(v0.price) : 0;
        const price = rawPrice > 0 ? (rawPrice >= 100 ? `¥${Math.round(rawPrice).toLocaleString()}` : `$${rawPrice.toFixed(2)}`) : '';
        const available = Array.isArray(p.variants) ? p.variants.some((v) => v?.available !== false) : true;

        return {
          id: String(p.id),
          title,
          url: `https://shop.hololivepro.com/en/products/${p.handle}`,
          image,
          badge,
          price,
          available,
          isSolo: /hoshimachi|suisei|supernova/i.test(title),
        };
      })
      .sort((a, b) => (a.isSolo !== b.isSolo ? (a.isSolo ? -1 : 1) : 0))
      .slice(0, 12);
  } catch (e) {
    console.warn('Suisei merch fetch failed:', e.message);
    return [];
  }
}

async function fetchSuiseiNews(suiseiRssList = []) {
  const items = [];
  const seen = new Set();

  // 1. Official Hololive News mentioning Hoshimachi Suisei / MGO
  try {
    const res = await fetch('https://hololive.hololivepro.com/en/wp-json/wp/v2/news?search=Hoshimachi+Suisei&per_page=6', {
      headers: { 'User-Agent': 'SuiiKawaiiBlog/2.2' },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const posts = await res.json();
      if (Array.isArray(posts)) {
        for (const p of posts) {
          const title = decodeXml(String(p?.title?.rendered || '').replace(/<[^>]+>/g, '').trim());
          const url = String(p?.link || '');
          if (!title || !url || seen.has(url)) continue;
          seen.add(url);
          items.push({
            title,
            url,
            date: String(p?.date || ''),
            source: 'hololive News',
            kind: /concert|live|tour|budokan|fes/i.test(title) ? 'Concert' : 'News',
          });
        }
      }
    }
  } catch {}

  // 2. Recent Suisei YouTube releases / announcements from RSS
  for (const r of suiseiRssList.slice(0, 6)) {
    if (r.isFreeChat || seen.has(r.url)) continue;
    seen.add(r.url);
    items.push({
      title: r.title,
      url: r.url,
      date: r.published,
      source: 'YouTube',
      kind: r.isShort ? 'Short' : /official|mv|music video|album|live/i.test(r.title) ? 'Release' : 'Stream',
    });
  }

  return items
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
    .slice(0, 10);
}

async function fetchCtfs() {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const futureSec = nowSec + 60 * 60 * 24 * 60;

  const [ctftime, htb, dreamhack, portswigger] = await Promise.all([
    (async () => {
      try {
        const res = await fetch(
          `https://ctftime.org/api/v1/events/?limit=20&start=${nowSec}&finish=${futureSec}`,
          {
            headers: { 'User-Agent': 'SuiiKawaiiBlog/2.3 (+https://nguendung.github.io)' },
            signal: AbortSignal.timeout(9000),
          }
        );
        if (!res.ok) return [];
        const data = await res.json();
        if (!Array.isArray(data)) return [];
        return data.map((e) => ({
          id: `ctftime-${e.id}`,
          title: String(e.title ?? 'CTF Event'),
          url: String(e.ctftime_url || e.url || 'https://ctftime.org/event/list/upcoming'),
          start: String(e.start ?? ''),
          finish: String(e.finish ?? ''),
          format: String(e.format || 'Jeopardy'),
          weight: Number(e.weight || 0),
          source: 'CTFtime',
          status: new Date(e.start).getTime() <= nowMs ? 'Ongoing' : 'Upcoming',
        }));
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        const res = await fetch('https://ctf.hackthebox.com/api/public/ctfs', {
          headers: { 'User-Agent': 'SuiiKawaiiBlog/2.3' },
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) return [];
        const data = await res.json();
        if (!Array.isArray(data)) return [];
        return data
          .filter((e) => e.status === 'Upcoming' || e.status === 'Ongoing')
          .slice(0, 8)
          .map((e) => ({
            id: `htb-${e.id}`,
            title: String(e.name ?? 'HTB CTF'),
            url: `https://ctf.hackthebox.com/event/${e.id}`,
            start: String(e.starts_at ?? ''),
            finish: String(e.ends_at ?? ''),
            format: 'HTB CTF',
            weight: 0,
            source: 'HTB',
            status: e.status === 'Ongoing' ? 'Ongoing' : 'Upcoming',
          }));
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        const res = await fetch('https://dreamhack.io/api/v1/ctf/ctfs/?limit=10&ordering=-start_date', {
          headers: { 'User-Agent': 'SuiiKawaiiBlog/2.3' },
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) return [];
        const data = await res.json();
        const rows = Array.isArray(data?.results) ? data.results : [];
        return rows.slice(0, 6).map((e) => {
          const st = e.start_date || e.created_at || '';
          const en = e.end_date || '';
          const stMs = st ? new Date(st).getTime() : 0;
          const enMs = en ? new Date(en).getTime() : 0;
          const status = enMs && enMs < nowMs ? 'Ended' : stMs && stMs <= nowMs ? 'Ongoing' : 'Upcoming';
          return {
            id: `dreamhack-${e.id}`,
            title: String(e.title ?? 'Dreamhack CTF'),
            url: `https://dreamhack.io/ctf/${e.id}`,
            start: String(st),
            finish: String(en),
            format: 'Dreamhack CTF',
            weight: 0,
            source: 'Dreamhack',
            status,
          };
        });
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        const res = await fetch('https://portswigger.net/research/rss', {
          headers: { 'User-Agent': 'SuiiKawaiiBlog/2.3' },
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) return [];
        const xml = await res.text();
        return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
          .slice(0, 5)
          .map((m, i) => {
            const b = m[1];
            const title = decodeXml(b.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').trim() || '');
            const url = b.match(/<link>([^<]+)<\/link>/)?.[1]?.trim() || 'https://portswigger.net/research';
            const pub = b.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]?.trim() || '';
            const iso = pub ? new Date(pub).toISOString() : new Date().toISOString();
            return title
              ? {
                  id: `ps-${i}-${iso.slice(0, 10)}`,
                  title,
                  url,
                  start: iso,
                  finish: iso,
                  format: 'Web Research',
                  weight: 0,
                  source: 'PortSwigger',
                  status: 'Research',
                }
              : null;
          })
          .filter(Boolean);
      } catch {
        return [];
      }
    })(),
  ]);

  const rank = { Ongoing: 0, Upcoming: 1, Research: 2, Ended: 3 };
  return [...htb, ...ctftime, ...dreamhack, ...portswigger]
    .sort((a, b) => {
      const ra = rank[a.status] ?? 2;
      const rb = rank[b.status] ?? 2;
      if (ra !== rb) return ra - rb;
      return ra === 1
        ? new Date(a.start).getTime() - new Date(b.start).getTime()
        : new Date(b.start).getTime() - new Date(a.start).getTime();
    })
    .slice(0, 34);
}

async function fetchPlaylistTracks(playlistId) {
  try {
    const res = await fetch(`https://www.youtube.com/playlist?list=${playlistId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
      if (m) {
        const data = JSON.parse(m[1]);
        const tracks = [];
        const seen = new Set();
        const walk = (node) => {
          if (!node || typeof node !== 'object') return;
          if (node.lockupViewModel && node.lockupViewModel.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
            const lm = node.lockupViewModel;
            const id = lm.contentId;
            const title = lm.metadata?.lockupMetadataViewModel?.title?.content;
            const dur =
              lm.contentImage?.thumbnailViewModel?.overlays?.[0]?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]
                ?.thumbnailBadgeViewModel?.text || '';
            if (id && id.length === 11 && title && !seen.has(id)) {
              seen.add(id);
              tracks.push({ id, title, duration: dur, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` });
            }
          }
          if (node.playlistVideoRenderer?.videoId) {
            const v = node.playlistVideoRenderer;
            const id = v.videoId;
            const title = v.title?.runs?.[0]?.text || v.title?.simpleText;
            const dur = v.lengthText?.simpleText || '';
            if (id && title && !seen.has(id) && v.isPlayable !== false) {
              seen.add(id);
              tracks.push({ id, title, duration: dur, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` });
            }
          }
          if (Array.isArray(node)) node.forEach(walk);
          else Object.values(node).forEach(walk);
        };
        walk(data);
        if (tracks.length > 0) return tracks;
      }
    }
  } catch {}

  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
      .map((m) => {
        const block = m[1];
        const id = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1] ?? '';
        const title = decodeXml(block.match(/<title>([^<]+)<\/title>/)?.[1] ?? '');
        return id && title
          ? { id, title, duration: '', thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }
          : null;
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchAllOfficialAlbumsAndSingles() {
  const tracks = [];
  const seenIds = new Set();
  const seenTitles = new Set();
  try {
    const res = await fetch(`https://www.youtube.com/channel/${SUISEI_CHANNEL_ID}/releases`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return tracks;
    const html = await res.text();
    const releaseIds = [...new Set([...html.matchAll(/OLAK5uy_[A-Za-z0-9_-]+/g)].map((m) => m[0]))].slice(0, 32);

    // Fetch in gentle batches of 6 so we get EVERY official studio album & single cleanly!
    for (let i = 0; i < releaseIds.length; i += 6) {
      const batch = releaseIds.slice(i, i + 6);
      const lists = await Promise.all(batch.map((id) => fetchPlaylistTracks(id)));
      for (const list of lists) {
        for (const tr of list) {
          const normTitle = tr.title.toLowerCase().replace(/\s+/g, ' ').trim();
          if (seenIds.has(tr.id) || seenTitles.has(normTitle)) continue;
          // Skip pure instrumental duplicates when vocal track exists (ASCII & JP full-width parens)
          if (/[(（]\s*instrumental\s*[)）]/i.test(tr.title)) continue;
          seenIds.add(tr.id);
          seenTitles.add(normTitle);
          tracks.push(tr);
        }
      }
    }
  } catch (e) {
    console.warn('Suisei releases fetch failed:', e.message);
  }
  return tracks;
}

async function main() {
  const onlyFeeds = process.argv.includes('--feeds-only');
  const [suiseiRss, suiseiTabStreams, suiseiVideos, suiseiShorts, suiseiPosts, realtimeProbe, ctfs, merch] = await Promise.all([
    fetchSuiseiRssMap(),
    fetchSuiseiStreamsTab(),
    fetchSuiseiVideosTab(),
    fetchSuiseiShortsTab(),
    fetchSuiseiCommunityPosts(),
    probeSuiseiLiveRealtime(),
    fetchCtfs(),
    fetchSuiseiMerch(),
  ]);

  const { suiseiStreams, freeChatUrl, hololiveStreams } = await fetchHoloduleAllGirls(
    suiseiRss.map,
    realtimeProbe
  );

  // Merge Holodule + YouTube /streams tab (up to 24 real streams!) + recent RSS fallback
  const suiseiSeen = new Set(suiseiStreams.map((s) => s.vid));
  const suiseiRecent = [...suiseiStreams];

  for (const item of suiseiTabStreams) {
    if (suiseiSeen.has(item.vid)) {
      const hit = suiseiRecent.find((s) => s.vid === item.vid);
      if (hit) {
        if (!hit.relLabel && item.relLabel) hit.relLabel = item.relLabel;
        if (item.title && hit.title === '星街すいせい Stream / Live') hit.title = item.title;
        if (item.isMember) hit.isMember = true;
      }
      continue;
    }
    const rssHit = suiseiRss.map.get(item.vid);
    suiseiSeen.add(item.vid);
    suiseiRecent.push({
      ...item,
      start: rssHit?.published || item.start || '',
    });
    if (suiseiRecent.length >= 24) break;
  }

  for (const item of suiseiRss.list) {
    if (suiseiRecent.length >= 24) break;
    if (suiseiSeen.has(item.vid) || item.isShort || item.isFreeChat) continue;
    suiseiSeen.add(item.vid);
    suiseiRecent.push({
      vid: item.vid,
      title: item.title,
      url: item.url,
      start: item.published,
      thumb: `https://i.ytimg.com/vi/${item.vid}/hqdefault.jpg`,
      isLive: false,
      status: 'ended',
    });
  }

  const streamVidSet = new Set([
    ...suiseiRecent.map((s) => s.vid),
    ...hololiveStreams.map((s) => s.vid),
  ]);
  const [videos, news] = await Promise.all([
    fetchHololiveVideos(streamVidSet),
    fetchSuiseiNews(suiseiRss.list),
    enrichStreamsWithOembed(suiseiRecent),
    enrichStreamsWithOembed(hololiveStreams),
  ]);

  const memberCount = hololiveStreams.filter((s) => s.isMember).length + suiseiRecent.filter((s) => s.isMember).length;

  fs.mkdirSync('public', { recursive: true });
  let prevFeeds = {};
  try {
    prevFeeds = JSON.parse(fs.readFileSync('public/feeds.json', 'utf8'));
  } catch {}

  const finalMerch = merch.length > 0 ? merch : (Array.isArray(prevFeeds.merch) ? prevFeeds.merch : []);
  const finalNews = news.length > 0 ? news : (Array.isArray(prevFeeds.news) ? prevFeeds.news : []);
  const finalCtfs = ctfs.length > 0 ? ctfs : (Array.isArray(prevFeeds.ctfs) ? prevFeeds.ctfs : []);

  const safeHttps = (u, fb = '') => {
    try {
      const parsed = new URL(String(u || '').trim());
      return parsed.protocol === 'https:' ? parsed.href : fb;
    } catch {
      return fb;
    }
  };
  const safeVid = (v) => (/^[A-Za-z0-9_-]{11}$/.test(String(v || '').trim()) ? String(v).trim() : '');
  const scrubStream = (s) => {
    const vid = safeVid(s.vid);
    if (!vid) return null;
    return {
      ...s,
      vid,
      url: safeHttps(s.url, `https://www.youtube.com/watch?v=${vid}`),
      thumb: safeHttps(s.thumb, `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`),
    };
  };

  const feedsPayload = {
    updatedAt: new Date().toISOString(),
    suisei: {
      freeChatUrl: safeHttps(freeChatUrl, 'https://www.youtube.com/@HoshimachiSuisei'),
      streams: suiseiRecent.map(scrubStream).filter(Boolean),
      videos: suiseiVideos.map(scrubStream).filter(Boolean),
      shorts: suiseiShorts.map(scrubStream).filter(Boolean),
      posts: (suiseiPosts.length > 0 ? suiseiPosts : (prevFeeds.suisei?.posts || []))
        .map((p) => ({
          ...p,
          url: safeHttps(p.url, 'https://www.youtube.com/@HoshimachiSuisei/posts'),
          image: p.image ? safeHttps(p.image, '') : '',
          attachedVid: safeVid(p.attachedVid),
        })),
    },
    hololive: hololiveStreams.map(scrubStream).filter(Boolean),
    videos: videos.map(scrubStream).filter(Boolean),
    ctfs: finalCtfs
      .map((e) => ({ ...e, url: safeHttps(e.url, 'https://ctftime.org/') }))
      .filter((e) => e.url),
    merch: finalMerch
      .map((m) => ({ ...m, url: safeHttps(m.url, ''), image: safeHttps(m.image, '') }))
      .filter((m) => m.url && m.image),
    news: finalNews
      .map((n) => ({ ...n, url: safeHttps(n.url, '') }))
      .filter((n) => n.url),
  };
  fs.writeFileSync('public/feeds.json', JSON.stringify(feedsPayload, null, 2), 'utf8');

  const branchCounts = hololiveStreams.reduce((acc, s) => {
    acc[s.branch] = (acc[s.branch] || 0) + 1;
    return acc;
  }, {});
  console.log(
    `✅ public/feeds.json updated:\n` +
      `   ☄️ Suisei Room: ${suiseiRecent.length} streams (${suiseiRecent.filter((s) => s.status === 'live').length} live, ${suiseiRecent.filter((s) => s.status === 'upcoming').length} upcoming) | ${suiseiVideos.length} videos | ${suiseiShorts.length} shorts | ${suiseiPosts.length} community posts\n` +
      `   📺 Hololive Girls (FULL): ${hololiveStreams.length} streams ${JSON.stringify(branchCounts)} | 👑 Members-Only detected: ${memberCount}\n` +
      `   🎬 Hololive Videos: ${videos.length} (${videos.filter((v) => v.kind === 'MV').length} MVs, ${videos.filter((v) => v.kind === 'Short').length} Shorts) | 🚩 CTFs: ${ctfs.length} | 🛍️ Merch: ${merch.length}`
  );

  if (!onlyFeeds) {
    console.log('🎵 Syncing FULL Hoshimachi Suisei official discography (Albums + MV + Covers + 3D Live + Karaoke + MGO + Collabs)...');
    const albumTracks = await fetchAllOfficialAlbumsAndSingles();
    const playlists = [];
    if (albumTracks.length > 0) {
      playlists.push({
        key: 'albums',
        label: 'Albums',
        name: 'Official Albums & Singles (Shinsei Mokuroku · Specter · Still Still Stellar)',
        id: 'OLAK5uy_m_HKwfV_mmQoIg6uF2i3VvQ8ARmO0HgWw',
        tracks: albumTracks,
      });
      console.log(`   💿 Albums & Singles: ${albumTracks.length} tracks`);
    }
    for (const pl of SUISEI_PLAYLISTS) {
      const tracks = await fetchPlaylistTracks(pl.id);
      playlists.push({ ...pl, tracks });
      console.log(`   🎵 ${pl.label}: ${tracks.length} tracks`);
    }
    fs.mkdirSync(path.join('src', 'data'), { recursive: true });
    fs.writeFileSync(
      path.join('src', 'data', 'suisei-music.json'),
      JSON.stringify({ updatedAt: new Date().toISOString(), playlists }, null, 2),
      'utf8'
    );
    const total = playlists.reduce((s, p) => s + p.tracks.length, 0);
    console.log(`✅ src/data/suisei-music.json updated: ${total} total official Hoshimachi Suisei tracks!`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
