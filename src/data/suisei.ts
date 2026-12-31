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
