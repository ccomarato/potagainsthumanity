/**
 * Virtual-player personalities (prototype).
 *
 * Each virtual player has lightweight tastes: themes they gravitate
 * toward when choosing a White Card to submit and when picking a
 * winner as Head Hobo (or voting in #NoHobo). Tastes are keyword
 * based and only ever bias a weighted random choice — the base
 * weight is always there, so a virtual player can still play or
 * pick anything, just not with equal probability. Nobody becomes
 * predictable, and nobody becomes unbeatable: the strongest taste
 * roughly doubles a card's weight, it never guarantees a pick.
 */

type Theme =
  | "sacred"
  | "aggression"
  | "showmanship"
  | "romance"
  | "filth"
  | "absurdity"
  | "music"
  | "food"
  | "violence"
  | "money";

/** Keyword fragments (lowercase) that mark a card as on-theme. */
const themeWords: { [theme in Theme]: string[] } = {
  sacred: [
    "god", "jesus", "christ", "pope", "church", "bible", "priest",
    "nun", "angel", "heaven", "hell", "sin", "pray", "holy",
    "saint", "vatican", "altar", "confession", "soul", "lord",
    "choir", "bishop", "cardinal", "monk", "rosary", "communion",
    "baptism", "sermon", "scripture", "disciple", "cathedral",
    "chapel", "crucifix", "eucharist", "altar boy", "holy water",
  ],
  aggression: [
    "kill", "murder", "stab", "punch", "kick", "beat", "blood",
    "war", "gun", "knife", "death", "dead", "corpse", "rage",
    "hate", "destroy", "smash", "choke", "strangle",
  ],
  showmanship: [
    "stage", "spotlight", "crowd", "party", "dance", "glitter",
    "sequin", "costume", "makeup", "wig", "heels", "feather",
    "show", "star", "fame", "applause", "encore",
  ],
  romance: [
    "love", "kiss", "heart", "baby", "darling", "sweet",
    "romance", "date", "wedding", "marry", "hug", "cuddle",
    "slow dance", "valentine",
  ],
  filth: [
    "shit", "piss", "fart", "cum", "dick", "cock", "pussy",
    "asshole", "butthole", "scrotum", "balls", "tits", "boner",
    "erection", "jizz", "semen", "vagina", "penis", "anus",
  ],
  absurdity: [
    "clown", "midget", "hobo", "raccoon", "goat", "monkey",
    "banana", "pickle", "spatula", "unicorn", "alien", "robot",
    "wizard", "pirate", "ninja", "zombie",
  ],
  music: [
    "guitar", "song", "album", "band", "rock", "metal", "drum",
    "bass", "singer", "concert", "tour", "vinyl", "riff",
    "solo", "anthem", "ballad",
  ],
  food: [
    "pizza", "burger", "taco", "cheese", "bacon", "cake",
    "sandwich", "soup", "salad", "pasta", "steak", "chicken",
    "hot dog", "donut", "coffee", "beer", "wine",
  ],
  violence: [
    "explosion", "bomb", "fire", "burn", "crash", "wreck",
    "chainsaw", "axe", "hammer", "torture", "mutilat",
    "decapitat", "dismember",
  ],
  money: [
    "money", "cash", "rich", "gold", "diamond", "bank",
    "dollar", "million", "billion", "luxury", "mansion",
    "yacht", "casino",
  ],
};

/**
 * Per-virtual tastes: theme -> strength. A strength of 1 adds
 * roughly one base-weight per matching keyword (capped), so a
 * strongly on-theme card can reach about 3x the weight of an
 * off-theme one. Virtuals not listed play it straight (random).
 */
const tastes: { [name: string]: Partial<{ [theme in Theme]: number }> } = {
  "Pope Leo XIV": { sacred: 1.2, filth: 0.5 },
  "Dave Mustaine": { aggression: 1.0, music: 0.6, violence: 0.5 },
  "Paul Stanley": { showmanship: 1.0, romance: 0.5, music: 0.5 },
  "Gene Simmons": { money: 1.0, showmanship: 0.6, filth: 0.4 },
  "Bruce Kulick": { music: 0.8 },
  "Nikki Sixx": { filth: 0.9, aggression: 0.6, music: 0.5 },
  Ozzy: { filth: 0.9, aggression: 0.7, music: 0.6 },
  "Lou Rawls": { romance: 1.0, music: 0.5 },
  "Barry White": { romance: 1.0, filth: 0.4 },
  "Tom Jones": { romance: 0.7, showmanship: 0.7 },
  "George Michael": { romance: 0.6, showmanship: 0.6, music: 0.5 },
  "Pitbull": { showmanship: 0.8, money: 0.5 },
  "Paul Anka": { romance: 0.7, music: 0.4 },
  "Josh Todd": { filth: 0.8, aggression: 0.5 },
  "Verdine White": { music: 0.8, romance: 0.4 },
  "The Big Thropper": { filth: 0.7, absurdity: 0.5 },
  "Diminutive Andrew": { absurdity: 0.8 },
  "Retard In Boy’s Room": { absurdity: 0.9 },
  "Mr. Rake Da Leaves": { absurdity: 0.6, food: 0.3 },
  "Herb Bread": { food: 0.9 },
  "Jack Noseworthy": { showmanship: 0.5 },
  "Gerardo": { romance: 0.6, showmanship: 0.5 },
  "Tito Blackwell": { absurdity: 0.6 },
  "Dickie Poncho": { absurdity: 0.6, filth: 0.4 },
  "Tooj": { aggression: 0.6, absurdity: 0.4 },
  "Nicardo Joñez": { absurdity: 0.6, romance: 0.3 },
};

/**
 * How much a virtual player likes a piece of card text, as a
 * multiplier around 1. Off-theme text scores 1; strongly on-theme
 * text approaches 2.2. Matching is substring-based on the
 * lowercased text, capped so one keyword-stuffed card cannot
 * dominate.
 */
export const affinity = (name: string, text: string): number => {
  const taste = tastes[name];
  if (taste === undefined) {
    return 1;
  }
  const lower = text.toLowerCase();
  let score = 0;
  for (const [theme, strength] of Object.entries(taste)) {
    const words = themeWords[theme as Theme];
    let matches = 0;
    for (const word of words) {
      if (lower.includes(word)) {
        matches += 1;
      }
    }
    score += (strength as number) * Math.min(matches, 1);
  }
  return 1 + Math.min(score, 1.2);
};

/** Weighted random pick; weights need not sum to anything. */
export const weightedPick = <T>(items: readonly T[], weights: number[]): T => {
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i] as number;
    if (roll <= 0) {
      return items[i] as T;
    }
  }
  return items[items.length - 1] as T;
};

/**
 * Pick `count` distinct items by personality-weighted randomness
 * (for submitting a play, possibly Pick 2).
 */
export const weightedSample = <T>(
  items: readonly T[],
  weights: number[],
  count: number,
): T[] => {
  const pool = items.map((item, i) => ({ item, weight: weights[i] as number }));
  const chosen: T[] = [];
  while (chosen.length < count && pool.length > 0) {
    const picked = weightedPick(
      pool,
      pool.map((entry) => entry.weight),
    );
    chosen.push(picked.item);
    pool.splice(pool.indexOf(picked), 1);
  }
  return chosen;
};

/**
 * How well a White Card fits the Black Card, independent of who
 * is playing it. Fit takes precedence over personality: a card
 * that actually answers the prompt beats an on-theme card that
 * doesn't. Heuristics, in rough order of strength:
 *  - shared content words / shared themes between the two cards
 *  - explicit cues in the prompt ("song", "movie", "album"...)
 *    answered by a title-like (italic) or matching card
 *  - register match (filthy prompt, filthy answer)
 *  - grammar: a prompt ending mid-sentence wants a noun phrase,
 *    not a full sentence; a question wants an answer, not a verb
 * Returns a score roughly in [-1, 3]; higher fits better.
 */
const stopWords = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for",
  "with", "my", "your", "his", "her", "their", "is", "are", "was",
  "were", "be", "been", "it", "its", "that", "this", "what", "when",
  "who", "how", "why", "i", "you", "he", "she", "we", "they", "me",
  "him", "them", "us", "at", "by", "from", "as", "if", "but", "so",
  "just", "like", "get", "got", "one", "all", "out", "up", "down",
]);

const contentWords = (text: string): Set<string> =>
  new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9' ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !stopWords.has(w))
      .map((w) => w.replace(/'s$/, "").replace(/s$/, "")),
  );

const themesOf = (text: string): Set<Theme> => {
  const lower = text.toLowerCase();
  const found = new Set<Theme>();
  for (const [theme, words] of Object.entries(themeWords)) {
    if (words.some((word) => lower.includes(word))) {
      found.add(theme as Theme);
    }
  }
  return found;
};

export const fit = (
  blackText: string,
  whiteText: string,
  whiteIsTitle = false,
): number => {
  const black = blackText.toLowerCase();
  const white = whiteText.toLowerCase();
  let score = 0;

  // Shared content words: the answer talks about what the prompt
  // talks about.
  const blackWords = contentWords(blackText);
  const whiteWords = contentWords(whiteText);
  let shared = 0;
  for (const word of whiteWords) {
    if (blackWords.has(word)) shared += 1;
  }
  score += Math.min(shared, 3) * 0.7;

  // Shared themes (sacred prompt, sacred answer, etc.).
  const blackThemes = themesOf(blackText);
  for (const theme of themesOf(whiteText)) {
    if (blackThemes.has(theme)) score += 0.5;
  }

  // Explicit cues: the prompt asks for a kind of thing.
  const cue = (words: string[], answerWords: string[]) => {
    if (words.some((w) => black.includes(w))) {
      if (whiteIsTitle || answerWords.some((w) => white.includes(w))) {
        score += 0.8;
      }
    }
  };
  cue(["song", "album", "track", "anthem", "ballad", "sing"], themeWords.music);
  cue(["movie", "film", "show", "episode", "series", "book", "novel"], []);
  cue(["eat", "food", "taste", "dinner", "breakfast", "lunch"], themeWords.food);
  cue(["god", "jesus", "church", "pope", "heaven", "hell"], themeWords.sacred);
  cue(["kill", "murder", "death", "war"], [
    ...themeWords.aggression,
    ...themeWords.violence,
  ]);
  cue(["love", "romance", "date", "kiss"], themeWords.romance);
  cue(["money", "rich", "buy", "sell", "price"], themeWords.money);

  // Grammar shape.
  const promptIsQuestion = blackText.includes("?");
  const whiteIsSentence = /[.!]$/.test(whiteText.trim());
  const whiteStartsVerb =
    /^(being|getting|having|going|doing|making|taking|giving|eating|drinking|killing|fucking|shitting|pissing|running|walking|sitting|standing|wearing|holding|looking|feeling|trying|using|playing|singing|dancing)\b/.test(
      white,
    );
  if (promptIsQuestion) {
    // Questions want a thing, not an activity or a full sentence.
    if (whiteStartsVerb) score -= 0.3;
    if (whiteIsSentence) score -= 0.2;
  } else if (whiteIsSentence && whiteText.length > 60) {
    // Mid-sentence slot: a long full sentence reads badly.
    score -= 0.3;
  }
  // Very short answers to elaborate prompts tend to fall flat;
  // very long answers to terse prompts ramble.
  if (blackText.length > 80 && whiteText.length < 15) score -= 0.2;
  if (blackText.length < 30 && whiteText.length > 90) score -= 0.2;

  return Math.max(-1, Math.min(score, 3));
};

/**
 * Combined weight for choosing a card: fit dominates, personality
 * breaks ties and adds flavor. exp(fit) means a genuinely fitting
 * card outweighs an off-prompt favorite; affinity only ever
 * multiplies by up to ~1.5 after the square root.
 */
export const choiceWeight = (
  name: string,
  blackText: string,
  whiteText: string,
  whiteIsTitle = false,
): number =>
  Math.exp(fit(blackText, whiteText, whiteIsTitle)) *
  Math.sqrt(affinity(name, whiteText));

/**
 * A reaction to the actual winning card, keyed to what the card
 * is about and who is reacting. Returns undefined when nothing
 * about the card gives the virtual anything specific to say —
 * the caller falls back to the usual situation lines. Templates
 * only; Christopher's own lines stay his.
 */
export const reactionToWinningCard = (
  name: string,
  winningText: string,
): string | undefined => {
  const themes = themesOf(winningText);
  const taste = tastes[name];
  // Quote the winning card whole.
  const snippet = winningText;
  // A quote that opens the sentence gets a capital first letter
  // inside the quotes; mid-sentence quotes keep the card's casing.
  const leadSnippet = capitalizeFirstLetter(snippet);
  const onTaste =
    taste !== undefined &&
    Object.keys(taste).some((theme) => themes.has(theme as Theme));
  if (onTaste) {
    return pickTemplate([
      `“${leadSnippet}”? Okay, that one’s in my wheelhouse. Respect.`,
      `I hate losing, but “${snippet}” is exactly my kind of card.`,
      `“${leadSnippet}” — that’s the card I wanted to play.`,
    ]);
  }
  if (themes.has("sacred") && name === "Pope Leo XIV") {
    return `“${leadSnippet}”? I’ll allow it. This once.`;
  }
  if (themes.has("filth")) {
    return pickTemplate([
      `“${leadSnippet}”? That’s disgusting. I love it.`,
      `Of course “${snippet}” won. This table has no shame.`,
    ]);
  }
  if (themes.has("absurdity")) {
    return `“${leadSnippet}” makes no sense and that’s why it won.`;
  }
  return undefined;
};

const pickTemplate = (options: string[]): string =>
  options[Math.floor(Math.random() * options.length)] as string;

/**
 * Capitalize the first letter of quoted card text, skipping any
 * leading punctuation (nested quotes, ellipses, italics markers).
 * Already-capitalized, digit-led, and stylized (eBay-style) text
 * is left as the card wrote it.
 */
const capitalizeFirstLetter = (text: string): string =>
  text.replace(
    /^([\s"'“”‘’«»‹›()[\]{}*_….]*)(\p{L})(\p{L})?/u,
    (match, lead: string, first: string, second?: string) =>
      second !== undefined &&
      first === first.toLowerCase() &&
      second === second.toUpperCase() &&
      second !== second.toLowerCase()
        ? match
        : `${lead}${first.toUpperCase()}${second ?? ""}`,
  );

/** Content snapshot for seeding the content database. */
export const contentSnapshot = () => ({ themeWords, tastes });
