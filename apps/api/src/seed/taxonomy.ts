/** Starter taxonomy (admins manage these in Phase 11). Names in English, Telugu and Hindi. */
export const INTERESTS: {
  slug: string;
  emoji: string;
  category: string;
  en: string;
  te: string;
  hi: string;
}[] = [
  {
    slug: 'chai',
    emoji: '☕',
    category: 'food',
    en: 'Chai runs',
    te: 'చాయ్ రన్స్',
    hi: 'चाय पे चर्चा',
  },
  {
    slug: 'biryani',
    emoji: '🍛',
    category: 'food',
    en: 'Biryani hunts',
    te: 'బిర్యానీ వేట',
    hi: 'बिरयानी की खोज',
  },
  {
    slug: 'cafes',
    emoji: '🥐',
    category: 'food',
    en: 'Café hopping',
    te: 'కేఫ్ హాపింగ్',
    hi: 'कैफ़े हॉपिंग',
  },
  {
    slug: 'street-food',
    emoji: '🌮',
    category: 'food',
    en: 'Street food',
    te: 'స్ట్రీట్ ఫుడ్',
    hi: 'स्ट्रीट फ़ूड',
  },
  { slug: 'cooking', emoji: '🍳', category: 'food', en: 'Cooking', te: 'వంట', hi: 'खाना बनाना' },
  { slug: 'running', emoji: '🏃', category: 'active', en: 'Running', te: 'రన్నింగ్', hi: 'दौड़ना' },
  {
    slug: 'cycling',
    emoji: '🚴',
    category: 'active',
    en: 'Cycling',
    te: 'సైక్లింగ్',
    hi: 'साइकिलिंग',
  },
  {
    slug: 'trekking',
    emoji: '🥾',
    category: 'active',
    en: 'Trekking',
    te: 'ట్రెక్కింగ్',
    hi: 'ट्रेकिंग',
  },
  {
    slug: 'badminton',
    emoji: '🏸',
    category: 'active',
    en: 'Badminton',
    te: 'బ్యాడ్మింటన్',
    hi: 'बैडमिंटन',
  },
  {
    slug: 'cricket',
    emoji: '🏏',
    category: 'active',
    en: 'Cricket',
    te: 'క్రికెట్',
    hi: 'क्रिकेट',
  },
  {
    slug: 'football',
    emoji: '⚽',
    category: 'active',
    en: 'Football',
    te: 'ఫుట్‌బాల్',
    hi: 'फ़ुटबॉल',
  },
  { slug: 'yoga', emoji: '🧘', category: 'active', en: 'Yoga', te: 'యోగా', hi: 'योग' },
  {
    slug: 'climbing',
    emoji: '🧗',
    category: 'active',
    en: 'Bouldering',
    te: 'బౌల్డరింగ్',
    hi: 'बोल्डरिंग',
  },
  {
    slug: 'board-games',
    emoji: '🎲',
    category: 'games',
    en: 'Board games',
    te: 'బోర్డ్ గేమ్స్',
    hi: 'बोर्ड गेम्स',
  },
  {
    slug: 'quiz',
    emoji: '🧠',
    category: 'games',
    en: 'Quiz nights',
    te: 'క్విజ్ నైట్స్',
    hi: 'क्विज़ नाइट्स',
  },
  { slug: 'gaming', emoji: '🎮', category: 'games', en: 'Gaming', te: 'గేమింగ్', hi: 'गेमिंग' },
  {
    slug: 'live-music',
    emoji: '🎸',
    category: 'culture',
    en: 'Live music',
    te: 'లైవ్ మ్యూజిక్',
    hi: 'लाइव म्यूज़िक',
  },
  {
    slug: 'standup',
    emoji: '🎤',
    category: 'culture',
    en: 'Stand-up comedy',
    te: 'స్టాండ్-అప్ కామెడీ',
    hi: 'स्टैंड-अप कॉमेडी',
  },
  {
    slug: 'movies',
    emoji: '🎬',
    category: 'culture',
    en: 'Movies',
    te: 'సినిమాలు',
    hi: 'फ़िल्में',
  },
  {
    slug: 'books',
    emoji: '📚',
    category: 'culture',
    en: 'Book clubs',
    te: 'బుక్ క్లబ్స్',
    hi: 'बुक क्लब',
  },
  { slug: 'theatre', emoji: '🎭', category: 'culture', en: 'Theatre', te: 'నాటకం', hi: 'थिएटर' },
  {
    slug: 'heritage-walks',
    emoji: '🕌',
    category: 'culture',
    en: 'Heritage walks',
    te: 'హెరిటేజ్ వాక్స్',
    hi: 'हेरिटेज वॉक',
  },
  {
    slug: 'photography',
    emoji: '📷',
    category: 'creative',
    en: 'Photography',
    te: 'ఫోటోగ్రఫీ',
    hi: 'फ़ोटोग्राफ़ी',
  },
  {
    slug: 'art',
    emoji: '🎨',
    category: 'creative',
    en: 'Art & sketching',
    te: 'ఆర్ట్ & స్కెచింగ్',
    hi: 'कला और स्केचिंग',
  },
  {
    slug: 'pottery',
    emoji: '🏺',
    category: 'creative',
    en: 'Pottery',
    te: 'కుండల తయారీ',
    hi: 'मिट्टी के बर्तन',
  },
  { slug: 'dance', emoji: '💃', category: 'creative', en: 'Dance', te: 'డాన్స్', hi: 'डांस' },
  {
    slug: 'music-jams',
    emoji: '🎶',
    category: 'creative',
    en: 'Music jams',
    te: 'మ్యూజిక్ జామ్స్',
    hi: 'म्यूज़िक जैम',
  },
  {
    slug: 'tech',
    emoji: '💻',
    category: 'learning',
    en: 'Tech meetups',
    te: 'టెక్ మీటప్స్',
    hi: 'टेक मीटअप',
  },
  {
    slug: 'startups',
    emoji: '🚀',
    category: 'learning',
    en: 'Startups',
    te: 'స్టార్టప్స్',
    hi: 'स्टार्टअप',
  },
  {
    slug: 'languages',
    emoji: '🗣️',
    category: 'learning',
    en: 'Language exchange',
    te: 'భాషల మార్పిడి',
    hi: 'भाषा अदला-बदली',
  },
  {
    slug: 'volunteering',
    emoji: '🤝',
    category: 'community',
    en: 'Volunteering',
    te: 'స్వచ్ఛంద సేవ',
    hi: 'स्वयंसेवा',
  },
  {
    slug: 'pets',
    emoji: '🐶',
    category: 'community',
    en: 'Pet meetups',
    te: 'పెట్ మీటప్స్',
    hi: 'पेट मीटअप',
  },
  {
    slug: 'plants',
    emoji: '🌱',
    category: 'community',
    en: 'Plants & gardening',
    te: 'మొక్కలు & తోటపని',
    hi: 'पौधे और बागवानी',
  },
];

/**
 * The id of a seeded interest by slug (`interestIds` is in `INTERESTS` order), so seeded plans, crews and votes
 * name their category instead of taking whichever interest an index lands on (D-232).
 */
export function seedInterestId(interestIds: readonly string[], slug: string): string {
  const id = interestIds[INTERESTS.findIndex((i) => i.slug === slug)];
  if (!id) throw new Error(`Seed interest ${slug} missing`);
  return id;
}

export const VIBE_TAGS: { slug: string; emoji: string; en: string; te: string; hi: string }[] = [
  { slug: 'chill', emoji: '😌', en: 'Chill', te: 'చిల్', hi: 'चिल' },
  { slug: 'loud', emoji: '🔊', en: 'Loud', te: 'హుషారు', hi: 'धमाकेदार' },
  { slug: 'active', emoji: '⚡', en: 'Active', te: 'యాక్టివ్', hi: 'एक्टिव' },
  { slug: 'deep-chats', emoji: '💬', en: 'Deep chats', te: 'లోతైన మాటలు', hi: 'गहरी बातें' },
  { slug: 'creative', emoji: '✨', en: 'Creative', te: 'క్రియేటివ్', hi: 'क्रिएटिव' },
  { slug: 'foodie', emoji: '😋', en: 'Foodie', te: 'ఫుడీ', hi: 'फ़ूडी' },
  { slug: 'outdoorsy', emoji: '🌳', en: 'Outdoorsy', te: 'బయట తిరిగే', hi: 'आउटडोर' },
  { slug: 'nerdy', emoji: '🤓', en: 'Nerdy', te: 'నెర్డీ', hi: 'नर्डी' },
  { slug: 'early-bird', emoji: '🌅', en: 'Early bird', te: 'పొద్దున్నే', hi: 'सुबह वाले' },
  { slug: 'night-owl', emoji: '🦉', en: 'Night owl', te: 'రాత్రి పక్షి', hi: 'रात वाले' },
  {
    slug: 'newbie-friendly',
    emoji: '👋',
    en: 'Newbie-friendly',
    te: 'కొత్తవారికి అనుకూలం',
    hi: 'नए लोगों के लिए',
  },
  { slug: 'competitive', emoji: '🏆', en: 'Competitive', te: 'పోటీతత్వం', hi: 'मुक़ाबला' },
];

const FIRST = [
  'Aarav',
  'Ananya',
  'Rohan',
  'Sneha',
  'Karthik',
  'Priya',
  'Vikram',
  'Divya',
  'Arjun',
  'Meera',
  'Sai',
  'Lakshmi',
  'Rahul',
  'Kavya',
  'Nikhil',
  'Swathi',
  'Aditya',
  'Harini',
  'Varun',
  'Pooja',
  'Siddharth',
  'Nandini',
  'Rishi',
  'Tanvi',
  'Farhan',
  'Ayesha',
  'Imran',
  'Sana',
  'Joel',
  'Riya',
];
const LAST = [
  'Reddy',
  'Rao',
  'Sharma',
  'Naidu',
  'Iyer',
  'Khan',
  'Varma',
  'Patel',
  'Goud',
  'Menon',
  'Chowdary',
  'Das',
  'Gupta',
  'Pillai',
  'Ali',
  'Kumar',
  'Shetty',
  'Joshi',
  'Nair',
  'Thomas',
];

/** Deterministic seed persona #i (no randomness, so seeds are reproducible). */
export function seedPersona(i: number): {
  phone: string;
  displayName: string;
  dob: string;
  gender: 'woman' | 'man' | 'non_binary';
} {
  const first = FIRST[i % FIRST.length] ?? 'Sam';
  const last = LAST[Math.floor(i / FIRST.length) % LAST.length] ?? 'Rao';
  const year = 1988 + (i % 17);
  const month = String((i % 12) + 1).padStart(2, '0');
  const day = String((i % 27) + 1).padStart(2, '0');
  const gender = i % 13 === 0 ? 'non_binary' : i % 2 === 0 ? 'man' : 'woman';
  return {
    phone: `+9190000${String(10000 + i).padStart(5, '0')}`,
    displayName: `${first} ${last.charAt(0)}.`,
    dob: `${year}-${month}-${day}`,
    gender,
  };
}
