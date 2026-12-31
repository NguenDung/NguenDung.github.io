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
  id: string;
  year: string;
  exactDate: string;
  title: string;
  detail: string;
  tag: string;
  accent: string;
  story: string;
  highlights: string[];
  trivia: string;
  quote: string;
  songTitle: string;
  vid: string;
  outfitIdx: number;
}

export interface SuiseiConcert {
  id: string;
  year: string;
  name: string;
  venue: string;
  note: string;
  accent: string;
  exactDate: string;
  story: string;
  highlights: string[];
  trivia: string;
  songTitle: string;
  vid: string;
  outfitIdx: number;
}

export interface StellarFortune {
  rarity: 'SSR' | 'SR' | 'R' | 'CURSE';
  kanji: string;
  tierLabel: string;
  luckyDomain: string;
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
    album: 'Because I Am...',
    era: 'Major Debut Single · 2026',
    track: 'Because I Am...',
    vid: 'vPuFd6XJcM4',
    accent: '#22d3ee',
  },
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
  {
    album: 'THE FIRST TAKE',
    era: 'Historic VTuber First · 2023',
    track: 'Stellar Stellar (TFT)',
    vid: 'AAsRtnbDs-0',
    accent: '#34d399',
  },
];

export const SUISEI_MILESTONES: SuiseiMilestone[] = [
  {
    id: 'ms-2018-debut',
    year: '2018.03',
    exactDate: 'March 22, 2018',
    title: 'Independent Comet Debut',
    detail: 'Self-designed avatar, self-rigged Live2D, and pure determination to sing on the biggest stage.',
    tag: 'ORIGIN',
    accent: '#38bdf8',
    story: 'Before joining any agency, Hoshimachi Suisei built her entire identity by hand — illustrating her own character design, rigging her own Live2D model, editing her own videos, and releasing her 1st original song “comet” completely independently. Even after early agency rejections, she refused to give up on her dream of performing at Nippon Budokan.',
    highlights: [
      'Illustrated and rigged her original indie VTuber model herself.',
      'Released her 1st original song “comet” (Nov 2018) and 2nd original “Tenkyuu, Suisei wa Yoru wo Mataide” (Mar 2019).',
      'Declared her dream of one day headlining Nippon Budokan from the very start of her journey.',
    ],
    trivia: 'Her sister “Anemachi” famously helped support her early streams and household life — becoming a beloved recurring presence in Hoshiyomi lore.',
    quote: '“One day, I will stand on the stage of Nippon Budokan as a shooting star!”',
    songTitle: 'comet',
    vid: '3cqV5BKJHyk',
    outfitIdx: 0,
  },
  {
    id: 'ms-2019-gen0',
    year: '2019.12',
    exactDate: 'December 1, 2019',
    title: 'Joined hololive 0th Gen',
    detail: 'Transferred from INNK Music to hololive main branch; "Next Color Planet" & 3D Debut took off.',
    tag: 'GEN 0',
    accent: '#60a5fa',
    story: 'After initially entering Cover Corp’s music label INNK Music in May 2019, Suisei fought hard to transfer into the main hololive branch as part of Generation 0 alongside Tokino Sora, Roboco, Sakura Miko, and AZKi. Within months, her 3D debut, viral Tetris 99 dominance, and “NEXT COLOR PLANET” catapulted her into the spotlight.',
    highlights: [
      'Transferred from INNK Music into hololive Gen 0 on December 1, 2019.',
      '3D Debut Concert (March 1, 2020) shattered concurrent viewer records with live vocals & choreography.',
      'Released “NEXT COLOR PLANET” (March 22, 2020), establishing her signature bright idol-pop & starlight sound.',
    ],
    trivia: 'Her legendary Tetris 99 skill earned her the nickname “Tetris Queen” — regularly destroying viewers and pros while chatting effortlessly.',
    quote: '“Sui-chan wa~ kyou mo kawaii!!”',
    songTitle: 'NEXT COLOR PLANET',
    vid: 'vQHVGXdcqEQ',
    outfitIdx: 1,
  },
  {
    id: 'ms-2021-sss',
    year: '2021.09',
    exactDate: 'September 29, 2021',
    title: '1st Album "Still Still Stellar" & 1M Subs',
    detail: 'Chart-topping debut album and iconic 1st Solo Live "STELLAR into the GALAXY".',
    tag: '1ST ALBUM',
    accent: '#fde047',
    story: '2021 marked Suisei’s true breakout as a mainstream vocalist. Surpassing 1 million YouTube subscribers in June 2021, she dropped her 12-track debut studio album “Still Still Stellar” — debuting #1 on Oricon Daily Digital Albums — anchored by the timeless anthem “Stellar Stellar” composed with TAKU INOUE.',
    highlights: [
      'Surpassed 1,000,000 YouTube subscribers (June 2021) and released emotional anthem “GHOST”.',
      '1st Album “Still Still Stellar” topped Oricon Digital & Billboard Japan Download Albums charts.',
      'Headlined 1st Solo Live “STELLAR into the GALAXY” at Toyosu PIT with a full live band.',
    ],
    trivia: 'Suisei wrote the lyrics to “Stellar Stellar” herself, flipping the classic Cinderella story into someone who chooses to shine and reach out on her own.',
    quote: '“Datte boku wa hoshi dakara — Stellar Stellar!”',
    songTitle: 'Stellar Stellar',
    vid: 'a51VH9BYzZA',
    outfitIdx: 4,
  },
  {
    id: 'ms-2022-mgo',
    year: '2022.07',
    exactDate: 'July 27, 2022',
    title: 'Midnight Grand Orchestra',
    detail: 'Major label unit with TAKU INOUE under Toy’s Factory — cinematic sci-fi synth-pop era.',
    tag: 'MGO',
    accent: '#a78bfa',
    story: 'Teaming up permanently with renowned composer/producer TAKU INOUE, Suisei launched Midnight Grand Orchestra under major record label TOY’S FACTORY. The project blended grand orchestral arrangements, cyberpunk synth-pop, and dramatic storytelling across “Overture” and “Starpeggio”.',
    highlights: [
      'Major label debut under TOY’S FACTORY with mini-album “Overture” (July 2022).',
      'Released cinematic tracks “SOS”, “Allegro”, “Moonlightspeed”, and “Midnight Mission”.',
      'Staged the cosmic live concert “Overture” and later “Midnight Mission” at Toyosu PIT.',
    ],
    trivia: 'TAKU INOUE first collaborated with Suisei on “3:12” and “Stellar Stellar” — their creative chemistry sparked MGO immediately.',
    quote: '“Sending an SOS across an infinite sea of midnight neon.”',
    songTitle: 'SOS (Midnight Grand Orchestra)',
    vid: 'gjQugctqXt0',
    outfitIdx: 5,
  },
  {
    id: 'ms-2023-tft',
    year: '2023.01',
    exactDate: 'January 20, 2023',
    title: 'THE FIRST TAKE & 2nd Album "Specter"',
    detail: 'First VTuber ever on THE FIRST TAKE ("Stellar Stellar") + 2nd Solo Live "Shout in Crisis".',
    tag: 'HISTORIC',
    accent: '#f472b6',
    story: 'On January 20, 2023, Suisei made VTuber history as the very first virtual artist invited onto Japan’s iconic one-shot vocal channel THE FIRST TAKE. Over 160,000 live viewers watched her acoustic “Stellar Stellar” premiere, followed days later by her edgy rock-infused 2nd album “Specter” and “Shout in Crisis” solo live.',
    highlights: [
      'First VTuber ever on THE FIRST TAKE — “Stellar Stellar” hit #1 trending worldwide, followed by “Michizure”.',
      '2nd Album “Specter” featured collaborations with Ayase (YOASOBI), Tatsuya Kitani, and Taku Inoue.',
      'Sold out Tokyo Garden Theater for 2nd Solo Live “Shout in Crisis” (January 28, 2023).',
    ],
    trivia: 'Her THE FIRST TAKE thumbnail and opening acoustic breath instantly became one of the most iconic moments in VTuber music history.',
    quote: '“Don’t fit inside someone else’s template — shout through the crisis!”',
    songTitle: 'TEMPLATE',
    vid: 'mBuHQeL-OO8',
    outfitIdx: 5,
  },
  {
    id: 'ms-2024-bibbidiba',
    year: '2024.03',
    exactDate: 'March 22, 2024',
    title: '"Bibbidiba" 100M+ Viral Phenomenon',
    detail: 'Fastest VTuber original MV to smash 100M views alongside the nationwide "Spectra of Nova" live tour.',
    tag: '100M+ MV',
    accent: '#fb7185',
    story: 'Released on her 6th anniversary (March 22, 2024) and produced by Tsumiki, “Bibbidiba” took over charts, TikTok dance challenges, and mainstream Japanese TV. Its innovative blend of live-action Tokyo streets and 3D animation propelled it past 100 million YouTube views faster than any VTuber original in history.',
    highlights: [
      'Smashed 100,000,000+ views on YouTube in record-breaking time for a VTuber original MV.',
      'Embarked on her 1st nationwide arena tour “Spectra of Nova” across Saitama, Osaka, and Fukuoka.',
      'Performed at major mainstream festivals including ROCK IN JAPAN and COUNTDOWN JAPAN.',
    ],
    trivia: 'The Cinderella glass-slipper dance hook in “Bibbidiba” nods playfully back to the Cinderella motif from “Stellar Stellar”.',
    quote: '“Bibbidiba-bidiba-buwa~ Tonight the magic is all ours!”',
    songTitle: 'Bibbidiba',
    vid: '8ZP5eqm4JqM',
    outfitIdx: 6,
  },
  {
    id: 'ms-2025-budokan',
    year: '2025.02',
    exactDate: 'February 1, 2025',
    title: 'Nippon Budokan "SuperNova" & "SHINSEI MOKUROKU"',
    detail: 'Fulfilled the lifelong dream of headlining Nippon Budokan with 3rd Album "SHINSEI MOKUROKU".',
    tag: 'BUDOKAN',
    accent: '#fde047',
    story: 'Nearly seven years after debuting as a solo indie VTuber who promised to sing at Nippon Budokan, Hoshimachi Suisei stood center stage at Japan’s most hallowed music venue for “SuperNova”. Paired with her 3rd studio album “SHINSEI MOKUROKU” (“AWAKE”, “Moonlight”, “Caramel Pain”, “Kireigoto”), it cemented one of the greatest underdog stories in modern music.',
    highlights: [
      'Headlined a sold-out Nippon Budokan solo concert “SuperNova” on February 1, 2025.',
      '3rd Studio Album “SHINSEI MOKUROKU” (Jan 22, 2025) explored revolution, rebirth, and new frontiers.',
      'Celebrated by tens of thousands of Hoshiyomi waving blue & gold penlights inside Budokan and worldwide.',
    ],
    trivia: 'When she stepped onto the Budokan floor and looked up at the iconic octagonal ceiling, fans across the arena echoed her 2018 dream back to her in tears.',
    quote: '“A dream doesn’t end when you reach it — a SuperNova illuminates what comes next!”',
    songTitle: 'AWAKE',
    vid: 'UYEZL13MUFk',
    outfitIdx: 7,
  },
  {
    id: 'ms-2026-beyond',
    year: '2025–2026',
    exactDate: '2025 → 2026 Era',
    title: 'Post-Budokan Horizon & Global Starlight',
    detail: 'Continuing beyond Budokan with anime themes, global collaborations, and endless new stages.',
    tag: 'NEW ERA',
    accent: '#22d3ee',
    story: 'Having conquered Nippon Budokan, Suisei entered a new chapter — pushing virtual artistry further into mainstream anime themes, global stages, collaborations with top Japanese composers, and unforgettable late-night zatsudan, Mario Kart cups, and Tetris battles with Hololive friends.',
    highlights: [
      'Expanded mainstream music presence across major anime tie-ins, singles, and festival headlining sets.',
      'Continued iconic collaborations across miComet, hololive Gen 0, and cross-branch Hololive events.',
      'Over 3,200+ days shining continuously since March 22, 2018 — still shining brighter every year.',
    ],
    trivia: 'Even after Budokan, she still loves casual late-night ramen sim streams, chaotic Mario Kart tournaments, and flexing her Tetris skills.',
    quote: '“Still Still Stellar — the comet never stops flying!”',
    songTitle: 'Caramel Pain',
    vid: 'UpEPkPg8YP4',
    outfitIdx: 7,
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

export const SUISEI_CONCERTS: SuiseiConcert[] = [
  {
    id: 'cc-supernova',
    year: '2025.02',
    exactDate: 'February 1, 2025',
    name: 'SuperNova',
    venue: 'Nippon Budokan (Tokyo)',
    note: 'Lifelong dream solo live headlining Nippon Budokan alongside 3rd Album “SHINSEI MOKUROKU”.',
    accent: '#fde047',
    story: 'The culmination of a 7-year journey from indie creator to Nippon Budokan headliner. “SuperNova” fused full live band power, towering LED prism staging, heartfelt MC speeches, and debut performances from “SHINSEI MOKUROKU”.',
    highlights: [
      'Sold-out Nippon Budokan arena glowing with a sea of blue and gold penlights.',
      'Featured signature tracks “AWAKE”, “Bibbidiba”, “Stellar Stellar”, “comet”, and “Caramel Pain”.',
      'Marked one of the highest-attended solo VTuber live concert broadcasts worldwide.',
    ],
    trivia: 'Her Budokan stage silhouette inspired the starry blue-and-gold Prism palette of this very blog!',
    songTitle: 'AWAKE',
    vid: 'UYEZL13MUFk',
    outfitIdx: 7,
  },
  {
    id: 'cc-spectra',
    year: '2024.11–12',
    exactDate: 'Nov 14 – Dec 28, 2024',
    name: 'Spectra of Nova',
    venue: 'Saitama · Osaka · Fukuoka Arena Tour',
    note: 'First nationwide solo live arena tour across Japan with live band arrangements.',
    accent: '#38bdf8',
    story: 'Suisei’s first multi-city live tour spanning Saitama Super Arena, Osaka-jo Hall, and Fukuoka Sunpalace — building huge momentum straight into the Nippon Budokan finale.',
    highlights: [
      'Three major Japanese arenas with distinct guest moments and rearranged rock/electronic sets.',
      'Debuted live renditions of “Bibbidiba”, “Moonlight”, and “AWAKE” on tour.',
      'Announced the historic Nippon Budokan “SuperNova” solo live during the Saitama stop.',
    ],
    trivia: 'Every tour stop featured custom local MC banter and blazing encore chants from packed arenas.',
    songTitle: 'Bibbidiba',
    vid: '8ZP5eqm4JqM',
    outfitIdx: 6,
  },
  {
    id: 'cc-shout',
    year: '2023.01',
    exactDate: 'January 28, 2023',
    name: 'Shout in Crisis',
    venue: 'Tokyo Garden Theater',
    note: '2nd Solo Live showcasing “Specter” with full rock band & emotional acoustic sets.',
    accent: '#f472b6',
    story: 'Held just days after her historic THE FIRST TAKE appearance and 2nd Album “Specter”, “Shout in Crisis” leaned boldly into raw alternative rock energy and soaring vocal power.',
    highlights: [
      'Unleashed live rock performances of “TEMPLATE”, “Shakunetsu nite Junjou (wii-wii-woo)”, and “Michizure”.',
      'Emotional stripped-back acoustic rendition showcasing her pure vocal control.',
      'Sold out Tokyo Garden Theater with huge global streaming viewership.',
    ],
    trivia: 'Marked the first major solo concert after vocal-cord recovery, making every high note doubly emotional for Hoshiyomi.',
    songTitle: 'TEMPLATE',
    vid: 'mBuHQeL-OO8',
    outfitIdx: 5,
  },
  {
    id: 'cc-galaxy',
    year: '2021.10',
    exactDate: 'October 21, 2021',
    name: 'STELLAR into the GALAXY',
    venue: 'Toyosu PIT (Tokyo)',
    note: '1st Solo Live celebrating “Still Still Stellar” — iconic live debut of “Stellar Stellar”.',
    accent: '#a78bfa',
    story: 'Suisei’s very first solo live concert, celebrating her debut studio album “Still Still Stellar” with guests Inui Toko and AZKi and a roaring live backing band.',
    highlights: [
      'Unforgettable live concert debut of “Stellar Stellar” and “GHOST”.',
      'Special duet appearances with Inui Toko and AZKi.',
      'Set the gold standard for live-band hololive solo concerts.',
    ],
    trivia: 'The blue starry Stellar Dress unveiled for this concert remains one of her most beloved outfits.',
    songTitle: 'Stellar Stellar',
    vid: 'a51VH9BYzZA',
    outfitIdx: 4,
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
    kanji: '大吉',
    tierLabel: 'Dai-kichi · Great Blessing',
    luckyDomain: 'Pwn',
    title: 'SUPER NOVA BLESSING ☄️',
    lyric: '“Datte boku wa hoshi dakara — Stellar Stellar!”',
    song: 'Stellar Stellar',
    vid: 'a51VH9BYzZA',
    ctfBuff: '+99% First-Blood Luck · Your next exploit lands on the very first run.',
  },
  {
    rarity: 'SSR',
    kanji: '大吉',
    tierLabel: 'Dai-kichi · Budokan Miracle',
    luckyDomain: 'Web',
    title: 'BUDOKAN ENCORE 🎤',
    lyric: '“Bibbidiba-bidiba-buwa~ Watch the magic ignite tonight!”',
    song: 'Bibbidiba',
    vid: '8ZP5eqm4JqM',
    ctfBuff: 'Zero Segfault Aura · Payloads & offsets align cleanly without brute-forcing.',
  },
  {
    rarity: 'SSR',
    kanji: '大吉',
    tierLabel: 'Dai-kichi · Shinsei Awakening',
    luckyDomain: 'Reverse Engineering',
    title: 'SHINSEI AWAKENING ✨',
    lyric: '“Tear through the midnight veil — AWAKE the sleeping comet.”',
    song: 'AWAKE',
    vid: 'UYEZL13MUFk',
    ctfBuff: 'Reverse Engineering Clarity · You spot the hidden validation check in 30 seconds.',
  },
  {
    rarity: 'SR',
    kanji: '中吉',
    tierLabel: 'Chu-kichi · Middle Blessing',
    luckyDomain: 'Crypto',
    title: 'MIDNIGHT ORBIT 🌌',
    lyric: '“Sending an SOS across a sea of blue neon starlight.”',
    song: 'SOS (Midnight Grand Orchestra)',
    vid: 'gjQugctqXt0',
    ctfBuff: 'Math Clarity +50% · Modular arithmetic & lattice scripts converge first try.',
  },
  {
    rarity: 'SR',
    kanji: '中吉',
    tierLabel: 'Chu-kichi · Prism Flow',
    luckyDomain: 'Web',
    title: 'SHATTER THE TEMPLATE 💎',
    lyric: '“Don’t fit inside someone else’s template — carve your own path.”',
    song: 'TEMPLATE',
    vid: 'mBuHQeL-OO8',
    ctfBuff: 'Parser Insight · Non-standard edge cases reveal the root cause immediately.',
  },
  {
    rarity: 'SR',
    kanji: '吉',
    tierLabel: 'Kichi · Starlight Blessing',
    luckyDomain: 'Forensics',
    title: 'GHOST IN THE SHELL 👻',
    lyric: '“Even if nobody notices in the dark, keep shining until they do.”',
    song: 'GHOST',
    vid: 'IKKar5SS29E',
    ctfBuff: 'Hidden Artifact Intuition · You spot the forgotten timeline clue instantly.',
  },
  {
    rarity: 'R',
    kanji: '小吉',
    tierLabel: 'Sho-kichi · Small Blessing',
    luckyDomain: 'Linux',
    title: 'NEXT COLOR PLANET 🌠',
    lyric: '“Step onto the stage — tonight belongs to blue and gold.”',
    song: 'NEXT COLOR PLANET',
    vid: 'vQHVGXdcqEQ',
    ctfBuff: 'Steady Focus · Clean notes, clean terminal, zero typo flags.',
  },
  {
    rarity: 'R',
    kanji: '末吉',
    tierLabel: 'Sue-kichi · Future Blessing',
    luckyDomain: 'Playbooks',
    title: 'SOIRÉE STARLIGHT 💙',
    lyric: '“Spin around the ballroom of comets until morning comes.”',
    song: 'Soirée',
    vid: 'mRgslQ5Z-kU',
    ctfBuff: 'Calm Debugging · Slow down, check the docs, and the solution clicks.',
  },
  {
    rarity: 'CURSE',
    kanji: '小凶',
    tierLabel: 'Sho-kyo · Suicopath Warning!',
    luckyDomain: 'Pwn',
    title: 'GOLDEN AXE CHECK 🪓',
    lyric: '“Hi Honey~ Did you forget to check your line endings & permissions again?”',
    song: 'Caramel Pain',
    vid: 'UpEPkPg8YP4',
    ctfBuff: 'Beware off-by-one bugs & stale caches! Drink apple juice 🍎 and re-check logs.',
  },
];


export interface AlbumTrack {
  no: number;
  title: string;
  credit: string;
  vid: string;
}

export interface AlbumVaultEntry {
  id: string;
  album: string;
  era: string;
  releaseDate: string;
  label: string;
  accent: string;
  coverVid: string;
  summary: string;
  tracks: AlbumTrack[];
}

export interface SuiseiUnit {
  id: string;
  name: string;
  jp: string;
  members: string;
  tag: string;
  accent: string;
  desc: string;
  songTitle: string;
  vid: string;
}

export interface SuiseiRecord {
  year: string;
  badge: string;
  title: string;
  detail: string;
  accent: string;
}

export interface HoshiyomiTerm {
  term: string;
  jp?: string;
  meaning: string;
  category: 'Catchphrase' | 'Lore' | 'Meme' | 'Unit';
}

export interface SuiseiQuizQuestion {
  q: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface SuiseiLegendaryStream {
  id: string;
  title: string;
  era: string;
  category: '3D Live' | 'THE FIRST TAKE' | 'Karaoke' | 'MGO Live';
  vid: string;
  accent: string;
  note: string;
}

export const SUISEI_LEGENDARY_STREAMS: SuiseiLegendaryStream[] = [
  {
    id: 'ls-3d-debut',
    title: '3D Debut Live — Full Concert Performance',
    era: '2020.03 · Milestone',
    category: '3D Live',
    vid: 'FZnG1t34wCs',
    accent: '#38bdf8',
    note: 'The breakout 3D debut live that stunned viewers worldwide with live choreography & powerhouse vocals.',
  },
  {
    id: 'ls-tft-stellar',
    title: 'Stellar Stellar — THE FIRST TAKE (1st VTuber Ever)',
    era: '2023.01 · Historic',
    category: 'THE FIRST TAKE',
    vid: 'AAsRtnbDs-0',
    accent: '#fde047',
    note: '160,000+ concurrent viewers at premiere — one-shot acoustic perfection that made VTuber history.',
  },
  {
    id: 'ls-tft-michizure',
    title: 'Michizure — THE FIRST TAKE',
    era: '2023.02 · Historic',
    category: 'THE FIRST TAKE',
    vid: 'ee1-BvdeyY4',
    accent: '#f472b6',
    note: 'Explosive one-take performance of Ayase’s “Michizure” from 2nd Album “Specter”.',
  },
  {
    id: 'ls-500k',
    title: 'STARt IN THE SCREEEN! (500K Subs 3D Live)',
    era: '2020.10 · 3D Live',
    category: '3D Live',
    vid: 'JNmmnB4bP0M',
    accent: '#60a5fa',
    note: 'Celebratory 500K subscriber concert packed with fan favorites & heartfelt MCs.',
  },
  {
    id: 'ls-3rd-anniv',
    title: 'SPACE for Virtual GHOST (3rd Anniversary 3D Live)',
    era: '2021.04 · 3D Live',
    category: '3D Live',
    vid: 'Ajwv4ANSSg0',
    accent: '#a78bfa',
    note: 'Unveiled the emotional anthem “GHOST” in a stunning cosmic virtual stage.',
  },
  {
    id: 'ls-4th-anniv',
    title: 'Selfish of a Rough Stone (4th Anniversary 3D Live)',
    era: '2022.03 · 3D Live',
    category: '3D Live',
    vid: 'RDHf9Tmdvpk',
    accent: '#f472b6',
    note: 'High-octane rock & idol setlist featuring guest duets and major album teasers.',
  },
  {
    id: 'ls-5th-anniv',
    title: 'Shining Memory (5th Anniversary 3D Live)',
    era: '2023.03 · 3D Live',
    category: '3D Live',
    vid: 'GbIIr3waYzI',
    accent: '#fde047',
    note: 'Celebrated 5 years since her 2018 indie debut with full band energy and surprise announcements.',
  },
  {
    id: 'ls-mgo-overture',
    title: 'Midnight Grand Orchestra — 1st Virtual Live “Overture”',
    era: '2022 · MGO Live',
    category: 'MGO Live',
    vid: '4gg6su4afSY',
    accent: '#818cf8',
    note: 'Cinematic cyberpunk virtual live with TAKU INOUE on YouTube Music Weekend 7.0.',
  },
  {
    id: 'ls-karaoke-acapella',
    title: 'Pure A Capella Singing Stream (アカペラ歌枠)',
    era: 'Singing Stream',
    category: 'Karaoke',
    vid: 'n0ieG2D_qaU',
    accent: '#22d3ee',
    note: 'Raw, zero-backing-track a capella session showcasing her insane vocal control and pitch.',
  },
  {
    id: 'ls-karaoke-ringo',
    title: 'Shiina Ringo Tribute Singing Stream (椎名林檎縛り)',
    era: 'Singing Stream',
    category: 'Karaoke',
    vid: 'OsocHv-2IJc',
    accent: '#fb7185',
    note: 'Beloved jazz-rock themed karaoke stream proving her range beyond pop & idol music.',
  },
];

export const SUISEI_BIO_DEEP = [
  { k: 'Full Name', v: '星街すいせい (Hoshimachi Suisei)' },
  { k: 'Agency / Gen', v: 'hololive production · Generation 0 (Indie → INNK → Main Branch)' },
  { k: 'Debut / Birthday', v: 'March 22, 2018 · Birthday March 22 · Height 160 cm' },
  { k: 'Design & Rigging', v: 'Original avatar self-designed & self-rigged; refined by Teshima Nari (手島nari) & Live2D by rariemonn' },
  { k: 'Fan Name / Mark', v: '星詠み (Hoshiyomi / Stargazers) · Oshi Mark ☄️' },
  { k: 'Family & Allies', v: 'Older sister “Anemachi” (co-hosts stories & early supporter) · Gen 0 (Sora, Roboco, Miko, AZKi)' },
  { k: 'Favorites', v: 'Singing, Apple Juice (Ringo juice 🍎), Tetris 99 / TETR.IO, Mario Kart, salty snacks & horror games' },
  { k: 'Iconic Greeting', v: '“Suisei no gotoku arawareta star no genseki! Idol VTuber no Hoshimachi Suisei desu! Sui-chan wa~ kyou mo kawaii!!”' },
  { k: 'Lifelong Dream', v: 'Headlining Nippon Budokan — declared in 2018 as an indie VTuber and fulfilled on Feb 1, 2025 (“SuperNova”)' },
  { k: '2026 Milestone', v: 'Major Debut Single “Because I Am... (だって僕は)” — spiritual sequel to “Stellar Stellar” launching her new chapter' },
  { k: 'Record Labels', v: 'Major Solo / hololive RECORDS · TOY’S FACTORY (Midnight Grand Orchestra)' },
];

export const SUISEI_UNITS: SuiseiUnit[] = [
  {
    id: 'unit-micomet',
    name: 'miComet',
    jp: 'みこめっと',
    members: 'Hoshimachi Suisei × Sakura Miko',
    tag: 'BUSINESS PARTNERS',
    accent: '#f472b6',
    desc: 'Hololive’s most chaotic Gen 0 duo — famously insisting they are strictly “business partners” while constantly dominating collabs, GTA/Minecraft chaos, radio shows, and viral duets.',
    songTitle: 'Sugar Rush / miComet',
    vid: 'gtgME6MJpk4',
  },
  {
    id: 'unit-mgo',
    name: 'Midnight Grand Orchestra',
    jp: 'ミドグラ',
    members: 'Hoshimachi Suisei × TAKU INOUE',
    tag: 'MAJOR LABEL · TOY’S FACTORY',
    accent: '#a78bfa',
    desc: 'Major-label sci-fi synth-pop & orchestral unit formed after “3:12” and “Stellar Stellar”. Released acclaimed mini-albums “Overture” and “Starpeggio” with cinematic virtual concerts.',
    songTitle: 'SOS / Midnight Grand Orchestra',
    vid: 'gjQugctqXt0',
  },
  {
    id: 'unit-startend',
    name: 'Startend',
    jp: 'スタテン',
    members: 'Hoshimachi Suisei × Minato Aqua × Tokoyami Towa',
    tag: 'LEGENDARY TRIO',
    accent: '#38bdf8',
    desc: 'Born from the 2022 Apex Legends VSaikyou tournament, their intense training arc and heartfelt teamwork forged one of the most beloved trios in VTuber history, immortalized in emotional group covers.',
    songTitle: 'Kaisei / Startend (Cover)',
    vid: '_T-1Vvm1fPA',
  },
  {
    id: 'unit-shiraken',
    name: 'Shiranui Construction (Shiraken)',
    jp: '不知火建設',
    members: 'Flare · Polka · Miko · Suisei · Noel',
    tag: 'HOLOLIVE COMPANY',
    accent: '#fb923c',
    desc: 'Started as a Minecraft building company led by Shiranui Flare and evolved into a full-fledged comedy/music ensemble with official manga, pop-up cafés, and energetic original MVs.',
    songTitle: 'Scrap & Build! / Shiraken',
    vid: 'hABJ6skZeMI',
  },
  {
    id: 'unit-hoshimatic',
    name: 'Hoshimatic Project',
    jp: '星マティック',
    members: 'Suisei + 9 hololive Dance Members',
    tag: '3D DANCE UNIT',
    accent: '#22d3ee',
    desc: 'High-precision 3D idol dance & vocal showcase initiated by Suisei, bringing together cross-gen hololive talents for synchronized choreography and original dance anthem “BEEP BEEP”.',
    songTitle: 'BEEP BEEP / Hoshimatic Project',
    vid: 'kPqmld3_lSs',
  },
  {
    id: 'unit-azki',
    name: 'AS_tar (INNK Roots)',
    jp: 'イノナカ組',
    members: 'Hoshimachi Suisei × AZKi',
    tag: 'GEN 0 DUO',
    accent: '#fde047',
    desc: 'The two former INNK Music vocal powerhouses whose shared early struggles culminated in the tear-jerking duet “The Last Frontier” and “Going My Way”.',
    songTitle: 'The Last Frontier / AZKi × Suisei',
    vid: '-9wUbw5qevU',
  },
];

export const SUISEI_RECORDS: SuiseiRecord[] = [
  {
    year: '2026',
    badge: 'MAJOR DEBUT',
    title: 'Major Debut Single “Because I Am... (だって僕は)”',
    detail: 'Released her landmark major-label solo single answering the iconic “Stellar Stellar” motif alongside a wave of 2025–2026 hits.',
    accent: '#22d3ee',
  },
  {
    year: '2025.02',
    badge: 'BUDOKAN',
    title: 'Headlined Nippon Budokan Solo Live “SuperNova”',
    detail: 'Fulfilled her 2018 indie debut dream by selling out Japan’s iconic Nippon Budokan alongside 3rd Album “SHINSEI MOKUROKU”.',
    accent: '#fde047',
  },
  {
    year: '2024.11',
    badge: '100M+ MV',
    title: '“Bibbidiba” Fastest VTuber Original to 100M+ Views',
    detail: 'Shattered VTuber music records on YouTube, swept Billboard Japan Hot 100, and sparked a nationwide dance craze.',
    accent: '#f472b6',
  },
  {
    year: '2023.01',
    badge: 'FIRST EVER',
    title: 'First VTuber Ever on THE FIRST TAKE',
    detail: 'Premiered acoustic “Stellar Stellar” to 160,000+ live viewers (#1 trending worldwide), followed by “Michizure”.',
    accent: '#38bdf8',
  },
  {
    year: '2025',
    badge: 'ANIME TIE-IN',
    title: 'Gundam GQuuuuuuX & Mainstream Anime Themes',
    detail: 'Performed “Mou Dou Natte mo Ii ya” and “Orbital Period”, cementing virtual vocalists in top-tier anime OSTs.',
    accent: '#a78bfa',
  },
  {
    year: '2021–2025',
    badge: 'TRIPLE #1',
    title: 'Triple #1 Oricon / Billboard Japan Digital Albums',
    detail: '“Still Still Stellar” (2021), “Specter” (2023), and “SHINSEI MOKUROKU” (2025) all debuted at #1 on Japanese charts.',
    accent: '#34d399',
  },
];

export const HOSHIYOMI_DICTIONARY: HoshiyomiTerm[] = [
  { term: 'Sui-chan wa~ kyou mo kawaii!!', jp: 'すいちゃんはー？今日もかわいいー！', meaning: 'Her iconic call-and-response intro — fans shout “Kyou mo kawaii!” (Cute today too!). Calling her “kyou mo chiisai” summons the golden axe.', category: 'Catchphrase' },
  { term: 'Otsumachi!', jp: 'おつまち！', meaning: 'Signature sign-off at the end of streams (and at the end of every write-up on this blog!).', category: 'Catchphrase' },
  { term: 'Hoshiyomi', jp: '星詠み', meaning: 'Official fandom name (“Stargazers”), originally called Comet-tomo before evolving into Hoshiyomi.', category: 'Lore' },
  { term: 'Suicopath', jp: 'サイコパスいせい', meaning: 'Playful nickname born from Project Winter, Hitman, and GTA streams where she eliminates targets with a cheerful idol smile and a golden axe 🪓.', category: 'Meme' },
  { term: 'Tetris Queen', jp: 'テトリス女王', meaning: 'Notorious Tetris 99 / TETR.IO monster who casually T-Spin Doubles opponents while holding a full karaoke or zatsudan stream.', category: 'Lore' },
  { term: 'Ringo Juice', jp: 'りんごジュース', meaning: 'Her legendary love for apple juice — famously stocked by the crate and celebrated in fan art & merch.', category: 'Lore' },
  { term: 'Anemachi', jp: '姉街', meaning: 'Suisei’s real-life older sister who lived with her, supported her indie days, and occasionally hijacks stream mics with hilarious banter.', category: 'Lore' },
  { term: 'Business Teetee', jp: 'ビジネスてぇてぇ', meaning: 'The eternal miComet running gag — insisting their bond with Sakura Miko is strictly professional while being inseparable.', category: 'Unit' },
  { term: 'Kyou mo Chiisai 🪓', jp: '今日も小さい', meaning: 'Forbidden joke about her chest size — guaranteed to get your comment bonked with an axe.', category: 'Meme' },
  { term: 'Kon-sui~!', jp: 'こんすいー！', meaning: 'Warm comet-themed greeting used by Hoshiyomi when entering chat.', category: 'Catchphrase' },
  { term: 'Datte Boku wa...', jp: 'だって僕は…', meaning: 'Iconic motif connecting “Stellar Stellar” (“Datte boku wa hoshi dakara”) directly to her 2026 Major Debut Single “Because I Am...”.', category: 'Lore' },
  { term: 'Hi Honey~!', jp: 'ハイハニー！', meaning: 'Legendary cute voice clip that instantly melts chat and triggers instant TSKR spam.', category: 'Catchphrase' },
  { term: 'INNK (Inonaka Music)', jp: 'イノナカミュージック', meaning: 'Cover Corp’s original music label where Suisei and AZKi fought together in 2019 before Suisei transferred to hololive Gen 0.', category: 'Lore' },
  { term: 'Starpeggio / MGO', jp: 'ミドグラ', meaning: 'Short for Midnight Grand Orchestra — her TOY’S FACTORY sci-fi unit with TAKU INOUE.', category: 'Unit' },
];

export const ALBUM_VAULT: AlbumVaultEntry[] = [
  {
    id: 'vault-2026-era',
    album: 'Major Era & 2025–2026 Singles',
    era: 'Singles & Tie-Ins · 2025–2026',
    releaseDate: '2025 – 2026',
    label: 'Major Solo / hololive RECORDS',
    accent: '#22d3ee',
    coverVid: 'vPuFd6XJcM4',
    summary: 'Post-Budokan breakout era crowned by her Major Debut Single “Because I Am... (だって僕は)”, Gundam GQuuuuuuX themes, and brand-new solo & duet MVs.',
    tracks: [
      { no: 1, title: 'Because I Am... (だって僕は)', credit: 'Major Debut Single · 2026', vid: 'vPuFd6XJcM4' },
      { no: 2, title: 'Zombie Zombie Zombie', credit: 'Official MV · 2026', vid: 'jSNmQt7QNBc' },
      { no: 3, title: 'GUM&DROP', credit: 'Official MV · 2026', vid: 'uSDtkV3PXSA' },
      { no: 4, title: 'Hoshi wo Miru Shoujo (星をみる少女)', credit: 'Official MV', vid: '9ijHd0knEww' },
      { no: 5, title: 'Going My Way', credit: 'AZKi × Hoshimachi Suisei', vid: '2Z6f4XNNOls' },
      { no: 6, title: 'Prima Donna (プリマドンナ)', credit: 'Official MV', vid: 'M1GYqy0tHV0' },
      { no: 7, title: 'Tsuki ni Mukatte Ute (月に向かって撃て)', credit: 'Official MV', vid: 'DeAD2b1x3tQ' },
      { no: 8, title: 'Suisei (彗星)', credit: 'Official MV', vid: '1YrG2WGeIJo' },
      { no: 9, title: 'Mou Dou Natte mo Ii ya (もうどうなってもいいや)', credit: 'Gundam GQuuuuuuX Theme', vid: 'ojZaWERcbaI' },
      { no: 10, title: 'Orbital Period', credit: 'Official Single', vid: 'jMSXPPSmsVo' },
      { no: 11, title: 'Bloom in the night', credit: 'Official Single', vid: 'ZVza4omGfTk' },
      { no: 12, title: 'BEEP BEEP', credit: 'Hoshimatic Project', vid: 'kPqmld3_lSs' },
    ],
  },
  {
    id: 'vault-shinsei',
    album: 'SHINSEI MOKUROKU',
    era: '3rd Album · 2025',
    releaseDate: 'January 22, 2025',
    label: 'hololive RECORDS',
    accent: '#38bdf8',
    coverVid: 'UYEZL13MUFk',
    summary: 'Revolutionary 3rd studio album paired with her Nippon Budokan solo live “SuperNova” — uniting Giga, TeddyLoid, Tsumiki, Natori, Enon Kawatani, TAKU INOUE, and Suisei’s own songwriting.',
    tracks: [
      { no: 1, title: 'Senkusha (先駆者)', credit: 'Atsushi Horie', vid: 'RpvCh0EhAZM' },
      { no: 2, title: 'BIBBIDIBA', credit: 'Tsumiki', vid: '8ZP5eqm4JqM' },
      { no: 3, title: 'AWAKE', credit: 'Giga & TeddyLoid', vid: 'UYEZL13MUFk' },
      { no: 4, title: 'Venus Bug (ビーナスバグ)', credit: 'Enon Kawatani', vid: 'JXvOlJOGU5Y' },
      { no: 5, title: 'Caramel Pain', credit: 'Deu (PEOPLE 1)', vid: 'UpEPkPg8YP4' },
      { no: 6, title: 'Moonlight (ムーンライト)', credit: 'Natori', vid: 'UmN7Fr_Kf-8' },
      { no: 7, title: 'DEADPOOL', credit: 'TAKU INOUE', vid: 'Fg5-55vZwp0' },
      { no: 8, title: 'Requiem (Suisei ver.)', credit: 'Kanaria', vid: '-7zY0TkIFG4' },
      { no: 9, title: 'XION (ザイオン)', credit: 'Kairiki Bear', vid: 'liCsjACEeJA' },
      { no: 10, title: 'Mayu to Kokoro (繭と心)', credit: 'Tatsuya Kitani', vid: '3cQakZcvBBg' },
      { no: 11, title: 'Kireigoto (綺麗事)', credit: 'Hoshimachi Suisei', vid: 'VPhLXeU25KA' },
    ],
  },
  {
    id: 'vault-specter',
    album: 'Specter',
    era: '2nd Album · 2023',
    releaseDate: 'January 25, 2023',
    label: 'hololive RECORDS',
    accent: '#f472b6',
    coverVid: 'mBuHQeL-OO8',
    summary: 'Raw alternative-rock & dark pop masterpiece featuring Ayase (YOASOBI), Tatsuya Kitani, Tomoya Tabuchi, Jin, and Syudou — performed live at Tokyo Garden Theater (“Shout in Crisis”).',
    tracks: [
      { no: 1, title: 'Shakunetsu nite Junjou (wii-wii-woo)', credit: 'Tomoya Tabuchi', vid: 'r1ZVPTCOCSQ' },
      { no: 2, title: 'Housoushitsu (放送室)', credit: 'MI8k', vid: 'BP59Bm6T3_I' },
      { no: 3, title: 'Aseta Hanamidori', credit: 'Miyata “Lefty” Ryo', vid: 'Y6Ybz_yjQ6U' },
      { no: 4, title: 'Michizure (みちづれ)', credit: 'Ayase (YOASOBI)', vid: '4uqONJT6G-M' },
      { no: 5, title: 'Debutante Ball', credit: 'Sakurai Hidero', vid: 'lBM2j13sdOs' },
      { no: 6, title: '7days', credit: 'Syudou', vid: 'PcH8jff5kO0' },
      { no: 7, title: 'Damn Good Day', credit: 'Police Piccadilly', vid: 'PUJ9qXbLyfE' },
      { no: 8, title: 'Soirée (ソワレ)', credit: 'Nanahoshi Orchestra', vid: 'mRgslQ5Z-kU' },
      { no: 9, title: 'Newton', credit: 'Jin', vid: 'oE6NCqdebn4' },
      { no: 10, title: 'TEMPLATE', credit: 'Tatsuya Kitani', vid: 'mBuHQeL-OO8' },
      { no: 11, title: 'TRUE GIRL SHOW', credit: 'Ino / Kitani', vid: 'hD0TxCx5Ew0' },
    ],
  },
  {
    id: 'vault-sss',
    album: 'Still Still Stellar',
    era: '1st Album · 2021',
    releaseDate: 'September 29, 2021',
    label: 'hololive RECORDS',
    accent: '#fde047',
    coverVid: 'a51VH9BYzZA',
    summary: 'The timeless debut album that defined Hoshimachi Suisei’s cosmic identity — anchored by “Stellar Stellar”, “GHOST”, “NEXT COLOR PLANET”, and her indie origin track “comet”.',
    tracks: [
      { no: 1, title: 'Stellar Stellar', credit: 'TAKU INOUE · Lyrics: Suisei', vid: 'a51VH9BYzZA' },
      { no: 2, title: 'NEXT COLOR PLANET', credit: 'Takuya Sakai · Lyrics: Suisei', vid: 'vQHVGXdcqEQ' },
      { no: 3, title: 'Tenkyuu, Suisei wa Yoru wo Mataide', credit: 'Tatsuya Kitani', vid: 'zLak0dxBKpM' },
      { no: 4, title: 'GHOST', credit: 'Junichi Sato (fhána)', vid: 'IKKar5SS29E' },
      { no: 5, title: 'Bye Bye Rainy', credit: 'Shota Horie', vid: '3DrYQMK4hJE' },
      { no: 6, title: 'Jibunkatte Dazzling', credit: 'R Sound Design', vid: 'Mm87JgTx2Ao' },
      { no: 7, title: 'Bluerose', credit: 'Natsushiro Takaaki', vid: 'ZfDYRy17CBY' },
      { no: 8, title: 'comet', credit: '*Luna (1st Original)', vid: '3cqV5BKJHyk' },
      { no: 9, title: 'Andromeda', credit: 'Nanahoshi Orchestra', vid: 'tQRk5OFsGXo' },
      { no: 10, title: 'Je t’aime。', credit: 'Takuya Sakai', vid: 'X9sc0kxuo6I' },
      { no: 11, title: 'Starry Jet', credit: 'Hiroki Saito', vid: 'rth4htqJ1ZQ' },
      { no: 12, title: 'Kakero (駆けろ)', credit: 'Mikito-P', vid: 'IqT6cHCT1TE' },
    ],
  },
  {
    id: 'vault-mgo-starpeggio',
    album: 'MGO: Starpeggio & Overture',
    era: 'Midnight Grand Orchestra · 2022–2024',
    releaseDate: '2022 – 2024',
    label: 'TOY’S FACTORY',
    accent: '#a78bfa',
    coverVid: 'gjQugctqXt0',
    summary: 'Complete Midnight Grand Orchestra discography with TAKU INOUE spanning 1st mini-album “Overture” (2022), 2nd mini-album “Starpeggio” (2023), and live performance MVs.',
    tracks: [
      { no: 1, title: 'Midnight Mission', credit: 'Starpeggio · TAKU INOUE', vid: 'h0JrFYBqgEU' },
      { no: 2, title: 'Allegro', credit: 'Starpeggio · TAKU INOUE', vid: '1ltwIC3oTBg' },
      { no: 3, title: 'Yoru wo Matsu yo (夜を待つよ)', credit: 'Starpeggio · TAKU INOUE', vid: 'kX7ldIKFD60' },
      { no: 4, title: 'Igniter', credit: 'Starpeggio · TAKU INOUE', vid: 'p_jdrqhPSV4' },
      { no: 5, title: 'Soliloquy (ソリロキー)', credit: 'Starpeggio · TAKU INOUE', vid: 'Ap9ymdj1QXE' },
      { no: 6, title: 'Hyper Vip', credit: 'MGO · TAKU INOUE', vid: 'FcNJfwfW52A' },
      { no: 7, title: 'SOS', credit: 'Overture · TAKU INOUE', vid: 'gjQugctqXt0' },
      { no: 8, title: 'Highway', credit: 'Overture · TAKU INOUE', vid: '5qwPLurdPsk' },
      { no: 9, title: 'Moonlightspeed', credit: 'Overture · TAKU INOUE', vid: 'NI8KqzCvFsc' },
      { no: 10, title: 'Rat A Tat (Live)', credit: 'Overture Live · TAKU INOUE', vid: 'bb2TnCOWXrE' },
    ],
  },
  {
    id: 'vault-collabs-tft',
    album: 'THE FIRST TAKE & Iconic Collabs',
    era: 'Special Editions & Duets',
    releaseDate: '2021 – 2026',
    label: 'Special / Cross-Label',
    accent: '#fb923c',
    coverVid: 'AAsRtnbDs-0',
    summary: 'Essential anthology of THE FIRST TAKE one-shot recordings, miComet hits, Marine / KAF / Kanaria / WurtS / MAISONdes collaborations, and fan-favorite specials.',
    tracks: [
      { no: 1, title: 'Stellar Stellar — THE FIRST TAKE', credit: 'Acoustic One-Shot · 2023', vid: 'AAsRtnbDs-0' },
      { no: 2, title: 'Michizure — THE FIRST TAKE', credit: 'Acoustic One-Shot · 2023', vid: 'ee1-BvdeyY4' },
      { no: 3, title: 'Chatter Chatter', credit: 'Hoshimachi Suisei × Houshou Marine', vid: 'di9NZ6ja_mE' },
      { no: 4, title: 'Lollipop', credit: 'miComet (Suisei × Miko)', vid: 'Jz2SeJDfml8' },
      { no: 5, title: 'Sugar Rush (シュガーラッシュ)', credit: 'miComet (Suisei × Miko)', vid: 'gtgME6MJpk4' },
      { no: 6, title: 'Digital Love (デジタルラブ)', credit: 'WurtS feat. Hoshimachi Suisei', vid: 'mVN8udI0rjM' },
      { no: 7, title: 'SWAY', credit: 'KAF × Hoshimachi Suisei', vid: 'vtEfALKX40E' },
      { no: 8, title: 'NeverFiction', credit: 'Kanaria × Hoshimachi Suisei', vid: 'BuDK3aiMmIs' },
      { no: 9, title: 'Wannabe', credit: 'MAISONdes feat. Suisei & sakuma.', vid: 'HpZUkwUvv30' },
      { no: 10, title: 'Planetarium (プラネタリウム)', credit: 'holo*27 (DECO*27)', vid: 'hAI-qjw6J-A' },
      { no: 11, title: 'Wicked', credit: 'Mori Calliope × Hoshimachi Suisei', vid: '88QKF3yuiyI' },
      { no: 12, title: 'Sui-chan no Maintenance Song', credit: 'Fan Classic', vid: 'KshZpLMCG9o' },
    ],
  },
];

export const SUISEI_QUIZ_QUESTIONS: SuiseiQuizQuestion[] = [
  {
    q: 'On what exact date did Hoshimachi Suisei debut as an independent VTuber (also her birthday)?',
    options: ['March 22, 2018', 'December 1, 2019', 'May 19, 2019', 'September 29, 2021'],
    answer: 0,
    explain: 'She debuted completely independently on March 22, 2018 with a self-illustrated & self-rigged Live2D avatar!',
  },
  {
    q: 'What was Hoshimachi Suisei’s very first original song?',
    options: ['NEXT COLOR PLANET', 'comet', 'Stellar Stellar', 'GHOST'],
    answer: 1,
    explain: '“comet” (composed by *Luna) premiered in November 2018 while she was still an indie VTuber.',
  },
  {
    q: 'Which iconic song did Suisei perform as the VERY FIRST VTuber on THE FIRST TAKE?',
    options: ['Bibbidiba', 'TEMPLATE', 'Stellar Stellar', 'AWAKE'],
    answer: 2,
    explain: 'Her acoustic “Stellar Stellar” on January 20, 2023 drew over 160,000 live viewers and trended #1 worldwide!',
  },
  {
    q: 'Which producer partnered with Suisei to form Midnight Grand Orchestra under TOY’S FACTORY?',
    options: ['Ayase', 'Tsumiki', 'Tatsuya Kitani', 'TAKU INOUE'],
    answer: 3,
    explain: 'TAKU INOUE teamed up with Suisei after “3:12” and “Stellar Stellar” to launch Midnight Grand Orchestra in 2022.',
  },
  {
    q: 'What is the title of Suisei’s historic Nippon Budokan solo concert on February 1, 2025?',
    options: ['Shout in Crisis', 'SuperNova', 'STELLAR into the GALAXY', 'Spectra of Nova'],
    answer: 1,
    explain: '“SuperNova” at Nippon Budokan fulfilled the dream she had carried since her 2018 indie debut!',
  },
  {
    q: 'Which song became the fastest VTuber original MV in history to surpass 100 million views?',
    options: ['Bibbidiba', 'Michizure', 'Soirée', 'Caramel Pain'],
    answer: 0,
    explain: 'Produced by Tsumiki and released on her 6th anniversary (March 22, 2024), “Bibbidiba” went mega-viral!',
  },
  {
    q: 'Who are Suisei’s teammates in the legendary Apex trio “Startend”?',
    options: ['Sakura Miko & Shirakami Fubuki', 'Minato Aqua & Tokoyami Towa', 'Shiranui Flare & Omaru Polka', 'AZKi & Tokino Sora'],
    answer: 1,
    explain: 'Suisei, Minato Aqua, and Tokoyami Towa formed Startend for the 2022 Apex VSaikyou tournament.',
  },
  {
    q: 'What is the famous “forbidden” response to “Sui-chan wa~” that summons the golden axe?',
    options: ['Kyou mo kawaii!', 'Kyou mo chiisai!', 'Otsumachi!', 'Kon-sui!'],
    answer: 1,
    explain: 'Always answer “Kyou mo kawaii!!” — joking “kyou mo chiisai” activates Suicopath mode 🪓.',
  },
  {
    q: 'Who composed “Michizure” (みちづれ) on her 2nd studio album “Specter”?',
    options: ['Ayase (YOASOBI)', 'Natori', 'Giga & TeddyLoid', 'Kanaria'],
    answer: 0,
    explain: 'Ayase of YOASOBI wrote & produced “Michizure”, which Suisei also sang on her second THE FIRST TAKE!',
  },
  {
    q: 'Which drink is universally associated with Hoshimachi Suisei?',
    options: ['Matcha Latte', 'Apple Juice (Ringo Juice)', 'Orange Soda', 'Black Coffee'],
    answer: 1,
    explain: 'Ringo juice (apple juice 🍎) is Suisei’s all-time signature favorite drink!',
  },
  {
    q: 'What was the name of the Cover Corp music label Suisei joined before transferring to hololive Gen 0?',
    options: ['DEV_IS', 'INNK Music', 'holo*27', 'Blue Journey'],
    answer: 1,
    explain: 'She joined INNK Music in May 2019 alongside AZKi before transferring into main hololive Gen 0 on Dec 1, 2019.',
  },
  {
    q: 'Which track on her 3rd album “SHINSEI MOKUROKU” was written & composed by Suisei herself?',
    options: ['AWAKE', 'Kireigoto (綺麗事)', 'Venus Bug', 'DEADPOOL'],
    answer: 1,
    explain: '“Kireigoto” (綺麗事) showcases Suisei’s own lyrics and composition on her 3rd studio album!',
  },
];

export const INTRO_QUIZ_POOL = [
  { title: 'Stellar Stellar', vid: 'a51VH9BYzZA', album: 'Still Still Stellar' },
  { title: 'BIBBIDIBA', vid: '8ZP5eqm4JqM', album: 'SHINSEI MOKUROKU' },
  { title: 'AWAKE', vid: 'UYEZL13MUFk', album: 'SHINSEI MOKUROKU' },
  { title: 'TEMPLATE', vid: 'mBuHQeL-OO8', album: 'Specter' },
  { title: 'NEXT COLOR PLANET', vid: 'vQHVGXdcqEQ', album: 'Still Still Stellar' },
  { title: 'GHOST', vid: 'IKKar5SS29E', album: 'Still Still Stellar' },
  { title: 'Soirée (ソワレ)', vid: 'mRgslQ5Z-kU', album: 'Specter' },
  { title: 'Michizure (みちづれ)', vid: '4uqONJT6G-M', album: 'Specter' },
  { title: 'SOS (Midnight Grand Orchestra)', vid: 'gjQugctqXt0', album: 'Overture' },
  { title: 'Caramel Pain', vid: 'UpEPkPg8YP4', album: 'SHINSEI MOKUROKU' },
  { title: 'Moonlight (ムーンライト)', vid: 'UmN7Fr_Kf-8', album: 'SHINSEI MOKUROKU' },
  { title: 'comet', vid: '3cqV5BKJHyk', album: 'Still Still Stellar' },
  { title: 'Tenkyuu, Suisei wa Yoru wo Mataide', vid: 'zLak0dxBKpM', album: 'Still Still Stellar' },
  { title: 'Shakunetsu nite Junjou (wii-wii-woo)', vid: 'r1ZVPTCOCSQ', album: 'Specter' },
  { title: 'Midnight Mission (MGO)', vid: 'h0JrFYBqgEU', album: 'Starpeggio' },
  { title: 'Bluerose', vid: 'ZfDYRy17CBY', album: 'Still Still Stellar' },
];
