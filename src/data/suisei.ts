export interface SuiseiOutfit {
  name: string;
  era: string;
  url: string;
}

export interface VinylAlbum {
  album: string;
  era: string;
  track: string;
  vid: string;
  accent: string;
}

export interface SuiseiMilestone {
  year: string;
  title: string;
  detail: string;
  tag: string;
  accent: string;
}

export interface StellarFortune {
  rarity: 'SSR' | 'SR' | 'R';
  title: string;
  lyric: string;
  song: string;
  vid: string;
  ctfBuff: string;
}

export const SUISEI_OUTFITS: SuiseiOutfit[] = [
  { name: 'Idol Original', era: 'Classic Blue Check · 2019', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_01.png' },
  { name: 'Stage Live', era: '3D Concert · 2020', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_02.png' },
  { name: 'New Year Kimono', era: 'Festive Furisode · 2021', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_03.png' },
  { name: 'Casual Street', era: 'Off-Stage Style · 2021', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_04.png' },
  { name: 'Stellar Dress', era: '1st Solo Live · 2021', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_05.png' },
  { name: 'Midnight Star', era: 'Specter Era · 2023', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_06.png' },
  { name: 'Crimson Coat', era: 'Winter Special · 2023', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_07.png' },
  { name: 'Comet Special', era: 'Budokan SuperNova · 2025', url: 'https://hololive.hololivepro.com/wp-content/uploads/2020/06/Hoshimachi-Suisei_pr-img_08.png' },
];

export const VINYL_ALBUMS: VinylAlbum[] = [
  {
    album: 'SHINSEI MOKUROKU',
    era: '3rd Album · 2025',
    track: 'AWAKE',
    vid: 'UYEZL13MUFk',
    accent: '#38bdf8',
  },
  {
    album: 'Specter',
    era: '2nd Album · 2023',
    track: 'TEMPLATE',
    vid: 'mBuHQeL-OO8',
    accent: '#f472b6',
  },
  {
    album: 'Still Still Stellar',
    era: '1st Album · 2021',
    track: 'Stellar Stellar',
    vid: 'a51VH9BYzZA',
    accent: '#fde047',
  },
  {
    album: 'Midnight Grand Orchestra',
    era: 'Suisei × TAKU INOUE',
    track: 'SOS',
    vid: 'gjQugctqXt0',
    accent: '#a78bfa',
  },
];

export const SUISEI_MILESTONES: SuiseiMilestone[] = [
  {
    year: '2018.03',
    title: 'Independent Comet Debut',
    detail: 'Self-designed avatar, self-rigged Live2D, and pure determination to sing on the biggest stage.',
    tag: 'ORIGIN',
    accent: '#38bdf8',
  },
  {
    year: '2019.12',
    title: 'Joined hololive 0th Gen',
    detail: 'Transferred from INNK Music to hololive main branch; "Next Color Planet" & 3D Debut took off.',
    tag: 'GEN 0',
    accent: '#60a5fa',
  },
  {
    year: '2021.09',
    title: '1st Album "Still Still Stellar" & 1M Subs',
    detail: 'Chart-topping debut album and iconic 1st Solo Live "STELLAR into the GALAXY".',
    tag: '1ST ALBUM',
    accent: '#fde047',
  },
  {
    year: '2022.07',
    title: 'Midnight Grand Orchestra',
    detail: 'Major label unit with TAKU INOUE under Toy’s Factory — cinematic sci-fi synth-pop era.',
    tag: 'MGO',
    accent: '#a78bfa',
  },
  {
    year: '2023.01',
    title: 'THE FIRST TAKE & 2nd Album "Specter"',
    detail: 'First VTuber ever on THE FIRST TAKE ("Stellar Stellar") + 2nd Solo Live "Shout in Crisis".',
    tag: 'HISTORIC',
    accent: '#f472b6',
  },
  {
    year: '2024.03',
    title: '"Bibbidiba" 100M+ Viral Phenomenon',
    detail: 'Fastest VTuber original MV to smash 100M views alongside the nationwide "Spectra of Nova" live tour.',
    tag: '100M+ MV',
    accent: '#fb7185',
  },
  {
    year: '2025.02',
    title: 'Nippon Budokan "SuperNova" & "SHINSEI MOKUROKU"',
    detail: 'Fulfilled the lifelong dream of headlining Nippon Budokan with 3rd Album "SHINSEI MOKUROKU".',
    tag: 'BUDOKAN',
    accent: '#fde047',
  },
];

export const SUISEI_PROFILE = [
  { k: 'Japanese Name', v: '星街すいせい (Hoshimachi Suisei)' },
  { k: 'Agency / Gen', v: 'hololive production · Generation 0' },
  { k: 'Debut Date', v: 'March 22, 2018 (Independent → INNK → hololive)' },
  { k: 'Birthday / Height', v: 'March 22 · 160 cm' },
  { k: 'Fan Name / Mark', v: '星詠み (Hoshiyomi / Stargazers) · ☄️' },
  { k: 'Catchphrase', v: '“Sui-chan wa~ kyou mo kawaii!!” (すいちゃんはー？今日もかわいいー！)' },
  { k: 'Major Units', v: 'Midnight Grand Orchestra · miComet · Startend · Shiraken' },
  { k: 'Signature Milestones', v: 'First VTuber on THE FIRST TAKE · 100M+ MV (“Bibbidiba”) · Nippon Budokan Solo Live' },
];

export const SUISEI_CONCERTS = [
  {
    year: '2025.02',
    name: 'SuperNova',
    venue: 'Nippon Budokan (Tokyo)',
    note: 'Lifelong dream solo live headlining Nippon Budokan alongside 3rd Album “SHINSEI MOKUROKU”.',
    accent: '#fde047',
  },
  {
    year: '2024.11–12',
    name: 'Spectra of Nova',
    venue: 'Saitama · Osaka · Fukuoka Arena Tour',
    note: 'First nationwide solo live arena tour across Japan with live band arrangements.',
    accent: '#38bdf8',
  },
  {
    year: '2023.01',
    name: 'Shout in Crisis',
    venue: 'Tokyo Garden Theater',
    note: '2nd Solo Live showcasing “Specter” with full rock band & emotional acoustic sets.',
    accent: '#f472b6',
  },
  {
    year: '2021.10',
    name: 'STELLAR into the GALAXY',
    venue: 'Toyosu PIT (Tokyo)',
    note: '1st Solo Live celebrating “Still Still Stellar” — iconic live debut of “Stellar Stellar”.',
    accent: '#a78bfa',
  },
];

export const SUISEI_SOUNDBOARD = [
  { label: '🍯 Hi Honey~!', sfx: 'hiHoney', burst: true },
  { label: '💙 Ne~ne~', sfx: 'neNe', burst: true },
  { label: '☄️ Suisuisuisui~', sfx: 'suisui', burst: true },
  { label: '😂 Suisei Laugh', sfx: 'laugh', burst: true },
  { label: '🙏 TSKR', sfx: 'tskr', burst: true },
  { label: '✨ Star Intro', sfx: 'appearing', burst: true },
  { label: '🎆 Budokan Fireworks', sfx: 'celebrate', fireworks: true },
  { label: '🌠 Meteor Shower', sfx: 'meteor', meteor: true },
];

export const STELLAR_FORTUNES: StellarFortune[] = [
  {
    rarity: 'SSR',
    title: 'SUPER NOVA BLESSING ☄️',
    lyric: '“Datte boku wa hoshi dakara — Stellar Stellar!”',
    song: 'Stellar Stellar',
    vid: 'a51VH9BYzZA',
    ctfBuff: '+99% First-Blood Luck · Your next exploit lands on the very first run.',
  },
  {
    rarity: 'SSR',
    title: 'BUDOKAN ENCORE 🎤',
    lyric: '“Bibbidiba-bidiba-buwa~ Watch the magic ignite tonight!”',
    song: 'Bibbidiba',
    vid: '8ZP5eqm4JqM',
    ctfBuff: 'Zero Segfault Aura · Offsets align perfectly without brute-forcing.',
  },
  {
    rarity: 'SSR',
    title: 'SHINSEI AWAKENING ✨',
    lyric: '“Tear through the midnight veil — AWAKE the sleeping comet.”',
    song: 'AWAKE',
    vid: 'UYEZL13MUFk',
    ctfBuff: 'Reverse Engineering Clarity · You spot the hidden check in 30 seconds.',
  },
  {
    rarity: 'SR',
    title: 'MIDNIGHT ORBIT 🌌',
    lyric: '“Sending an SOS across a sea of blue neon starlight.”',
    song: 'SOS (Midnight Grand Orchestra)',
    vid: 'gjQugctqXt0',
    ctfBuff: 'Socket Stability +50% · Remote pwntools scripts never drop EOF.',
  },
  {
    rarity: 'SR',
    title: 'SHATTER THE TEMPLATE 💎',
    lyric: '“Don’t fit inside someone else’s template — carve your own path.”',
    song: 'TEMPLATE',
    vid: 'mBuHQeL-OO8',
    ctfBuff: 'WAF Bypass Inspiration · Non-standard payloads slip right past filters.',
  },
  {
    rarity: 'SR',
    title: 'GHOST IN THE SHELL 👻',
    lyric: '“Even if nobody notices in the dark, keep shining until they do.”',
    song: 'GHOST',
    vid: 'IKKar5SS29E',
    ctfBuff: 'Hidden File Intuition · You immediately find the forgotten `.bak` or SUID.',
  },
  {
    rarity: 'R',
    title: 'NEXT COLOR PLANET 🌠',
    lyric: '“Step onto the stage — tonight belongs to blue and gold.”',
    song: 'NEXT COLOR PLANET',
    vid: 'vQHVGXdcqEQ',
    ctfBuff: 'Steady Focus · Clean notes, clean terminal, zero typo flags.',
  },
  {
    rarity: 'R',
    title: 'SOIRÉE STARLIGHT 💙',
    lyric: '“Spin around the ballroom of comets until morning comes.”',
    song: 'Soirée',
    vid: 'mRgslQ5Z-kU',
    ctfBuff: 'Calm Debugging · GDB behaves nicely and prints exact symbols.',
  },
];
