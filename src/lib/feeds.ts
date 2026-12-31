import fs from 'node:fs';
import path from 'node:path';
import suiseiMusicData from '../data/suisei-music.json';

export type HoloBranch = 'JP' | 'EN' | 'ID' | 'ReGLOSS' | 'FLOW GLOW' | 'Asobi';

export interface CtfEvent {
  id: string;
  title: string;
  url: string;
  start: string;
  finish: string;
  format: string;
  weight: number;
  source: 'CTFtime' | 'HTB' | 'Dreamhack' | 'PortSwigger';
  status?: 'Ongoing' | 'Upcoming' | 'Research' | 'Ended';
}

export interface SuiseiVideoItem {
  vid: string;
  title: string;
  url: string;
  relLabel?: string;
  duration?: string;
  thumb: string;
  kind: 'MV' | 'Short' | 'Video';
  isMember?: boolean;
}

export interface SuiseiCommunityPost {
  id: string;
  text: string;
  time: string;
  likes?: string;
  image?: string;
  attachedVid?: string;
  url: string;
  source: string;
}

export interface SuiseiStream {
  vid: string;
  title: string;
  url: string;
  start: string;
  thumb: string;
  isLive: boolean;
  isMember?: boolean;
  status: 'live' | 'upcoming' | 'ended';
}

export interface HoloStream {
  vid: string;
  talent: string;
  title?: string;
  branch: HoloBranch;
  url: string;
  start: string;
  thumb: string;
  isLive: boolean;
  isMember?: boolean;
  status: 'live' | 'upcoming' | 'ended';
}

export interface HoloVideo {
  vid: string;
  title: string;
  channel: string;
  branch: HoloBranch;
  url: string;
  published: string;
  thumb: string;
  kind: 'MV' | 'Short' | 'Video';
  isMember?: boolean;
}

export interface SuiseiMerchItem {
  id: string;
  title: string;
  url: string;
  image: string;
  badge: string;
  price?: string;
  available?: boolean;
  isSolo: boolean;
}

export interface SuiseiNewsItem {
  title: string;
  url: string;
  date: string;
  source: string;
  kind: string;
}

export interface SuiseiTrack {
  id: string;
  title: string;
  duration: string;
  thumb: string;
}

export interface SuiseiPlaylist {
  key: string;
  label: string;
  name: string;
  id: string;
  tracks: SuiseiTrack[];
}

export interface LiveFeedsData {
  updatedAt: string;
  suisei: {
    freeChatUrl: string;
    streams: SuiseiStream[];
    videos?: SuiseiVideoItem[];
    shorts?: SuiseiVideoItem[];
    posts?: SuiseiCommunityPost[];
  };
  hololive: HoloStream[];
  videos: HoloVideo[];
  ctfs: CtfEvent[];
  merch: SuiseiMerchItem[];
  news: SuiseiNewsItem[];
}

let cachedFeeds: LiveFeedsData | null = null;

export function getInitialFeeds(): LiveFeedsData {
  if (cachedFeeds) return cachedFeeds;
  try {
    const p = path.join(process.cwd(), 'public', 'feeds.json');
    const raw = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) as Partial<LiveFeedsData>;
    cachedFeeds = {
      updatedAt: raw.updatedAt || new Date().toISOString(),
      suisei: raw.suisei || { freeChatUrl: 'https://www.youtube.com/watch?v=O9V_EFbgpKQ', streams: [] },
      hololive: raw.hololive || [],
      videos: raw.videos || [],
      ctfs: raw.ctfs || [],
      merch: raw.merch || [],
      news: raw.news || [],
    };
    return cachedFeeds;
  } catch {
    return {
      updatedAt: new Date().toISOString(),
      suisei: { freeChatUrl: 'https://www.youtube.com/watch?v=O9V_EFbgpKQ', streams: [] },
      hololive: [],
      videos: [],
      ctfs: [],
      merch: [],
      news: [],
    };
  }
}

export function getSuiseiMusic(): { updatedAt: string; playlists: SuiseiPlaylist[] } {
  return suiseiMusicData as { updatedAt: string; playlists: SuiseiPlaylist[] };
}

export function formatVnTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}
