/**
 * Trash talk for virtual players, posted to game chat as they
 * play. Lines are picked at random from pools per situation,
 * with a few signature lines for specific names on the roster.
 * Every line ends with a period, exclamation point, or question
 * mark, as suitable.
 */

import { popeFacts } from "./pope-facts.js";

const pick = (lines: readonly string[]): string =>
  lines[Math.floor(Math.random() * lines.length)] as string;

const signature: { [name: string]: string[] } = {
  "Lou Rawls": [
    "You'll never find another player like me.",
    "Let me be good to you... by taking this Boner Point.",
  ],
  "Tom Jones": [
    "What's new, pussycats?",
    "Just help yourself to my lips, to my arms.",
  ],
  "Pope Leo XIV": [
    "The Vatican has reviewed your plays. Several are sins.",
    "I absolve myself of this loss in advance.",
    // Scripture, New American Bible, quoted with citation.
    "\u201cNo more shall you be called \u201cForsaken,\u201d nor your land called \u201cDesolate,\u201d but you shall be called \u201cMy Delight is in her,\u201d and your land \u201cEspoused.\u201d For the Lord delights in you, and your land shall be espoused.\u201d (Isaiah 62:4).",
    "\u201cShe lusted for the lechers of Egypt, whose members are like those of donkeys, whose thrusts are like those of stallions.\u201d (Ezekiel 23:20).",
    "\u201cNo one whose testicles have been crushed or whose penis has been cut off may come into the assembly of the Lord.\u201d (Deuteronomy 23:2).",
    "\u201cBlessed the one who seizes your children and smashes them against the rock.\u201d (Psalm 137:9).",
    "\u201cThen two she-bears came out of the woods and tore forty-two of the children to pieces.\u201d (2 Kings 2:24).",
    "\u201cThen all his fellow citizens shall stone him to death.\u201d (Deuteronomy 21:21).",
    "\u201cWhoever curses father or mother shall be put to death.\u201d (Exodus 21:17).",
    "\u201cDo not think that I have come to bring peace upon the earth. I have come to bring not peace but the sword.\u201d (Matthew 10:34).",
    "\u201cWomen should keep silent in the churches, for they are not allowed to speak, but should be subordinate, as even the law says.\u201d (1 Corinthians 14:34).",
    "\u201cWives should be subordinate to their husbands as to the Lord.\u201d (Ephesians 5:22).",
    "\u201cI do not permit a woman to teach or to have authority over a man. She must be quiet.\u201d (1 Timothy 2:12).",
    "\u201cWives, be subordinate to your husbands, as is proper in the Lord.\u201d (Colossians 3:18).",
    "\u201cIn pain you shall bring forth children. Yet your urge shall be for your husband, and he shall rule over you.\u201d (Genesis 3:16).",
    "\u201cCome, let us ply our father with wine and lie with him, that we may have offspring through our father.\u201d (Genesis 19:32).",
    "\u201cWhen a man sells his daughter as a slave, she shall not go free as male slaves do.\u201d (Exodus 21:7).",
    "\u201cWhen a man strikes his male or female slave with a rod so hard that the slave dies under his hand, he shall be punished.\u201d (Exodus 21:20).",
    "\u201cIf a man lies with a male as with a woman, both of them shall be put to death.\u201d (Leviticus 20:13).",
    "\u201cA man or a woman who acts as a medium or a fortuneteller shall be put to death by stoning.\u201d (Leviticus 20:27).",
    "\u201cMale and female slaves you may have; you may buy them from the nations around you.\u201d (Leviticus 25:44).",
    "\u201cIf this charge is true, the men of her town shall stone her to death.\u201d (Deuteronomy 22:20-21).",
    "\u201cIf a man meets a virgin who is not betrothed, and seizes her and lies with her, he shall pay her father fifty shekels of silver and she shall be his wife.\u201d (Deuteronomy 22:28-29).",
    "\u201cYou shall cut off her hand. Show no pity.\u201d (Deuteronomy 25:12).",
    "\u201cThey observed the ban by putting to the sword all living beings in the city: men and women, young and old.\u201d (Joshua 6:21).",
    "\u201cGo and put to the sword the inhabitants of Jabesh-gilead, including the women and children.\u201d (Judges 21:10).",
    "\u201cKill men and women, children and infants, oxen and sheep, camels and donkeys.\u201d (1 Samuel 15:3).",
    "\u201cWhoever spares the rod hates his son, but whoever loves him disciplines him diligently.\u201d (Proverbs 13:24).",
    "\u201cDo not withhold discipline from a child; if you beat him with the rod, he will not die.\u201d (Proverbs 23:13).",
    "\u201cTheir infants shall be dashed to pieces before their eyes; their houses shall be plundered and their wives ravished.\u201d (Isaiah 13:16).",
    "\u201cI will make them eat the flesh of their sons and daughters.\u201d (Jeremiah 19:9).",
    "\u201cThe hands of compassionate women boiled their own children.\u201d (Lamentations 4:10).",
    "\u201cKill everyone: old men, young men and maidens, women and children.\u201d (Ezekiel 9:6).",
    "\u201cSamaria shall bear her guilt; her little ones shall be dashed to pieces, and her pregnant women ripped open.\u201d (Hosea 13:16).",
    "\u201cI have come to set a man against his father, a daughter against her mother.\u201d (Matthew 10:35).",
    "\u201cIf anyone comes to me without hating his father and mother, wife and children, brothers and sisters, and even his own life, he cannot be my disciple.\u201d (Luke 14:26).",
    "\u201cAs for those enemies of mine who did not want me as their king, bring them here and slay them before me.\u201d (Luke 19:27).",
    "\u201cYou belong to your father the devil and you willingly carry out your father's desires.\u201d (John 8:44).",
    "\u201cTheir females exchanged natural relations for unnatural, and the males likewise gave up natural relations with females and burned with lust for one another.\u201d (Romans 1:26-27).",
    "\u201cNeither fornicators nor idolaters nor adulterers nor boy prostitutes nor sodomites will inherit the kingdom of God.\u201d (1 Corinthians 6:9-10).",
    "\u201cThe head of every man is Christ, but the head of a woman is her husband.\u201d (1 Corinthians 11:3).",
    "\u201cMan did not come from woman, but woman from man; nor was man created for woman, but woman for man.\u201d (1 Corinthians 11:8-9).",
    "\u201cAs the church is subordinate to Christ, so wives should be subordinate to their husbands in everything.\u201d (Ephesians 5:24).",
    "\u201cSlaves, be obedient to your human masters with fear and trembling.\u201d (Ephesians 6:5).",
    "\u201cSlaves, obey your human masters in everything.\u201d (Colossians 3:22).",
    "\u201cSlaves are to be under the control of their masters in all respects.\u201d (Titus 2:9).",
    "\u201cAnyone who rejects the law of Moses is put to death without pity on the testimony of two or three witnesses.\u201d (Hebrews 10:28).",
    "\u201cSlaves, be subject to your masters with all reverence, not only to those who are good and gentle but also to those who are perverse.\u201d (1 Peter 2:18).",
    "\u201cHusbands, live with your wives in understanding, showing honor to the weaker female sex.\u201d (1 Peter 3:7).",
    "\u201cAs for cowards, the unfaithful, the depraved, murderers, the unchaste, sorcerers, idol-worshipers, and deceivers of every sort, their lot is in the burning pool of fire and sulfur.\u201d (Revelation 21:8).",
    "\u201cOutside are the dogs, the sorcerers, the unchaste, the murderers, the idol-worshipers, and all who love and practice deceit.\u201d (Revelation 22:15).",
    "\u201cDo not think that I have come to abolish the law or the prophets. I have come not to abolish but to fulfill.\u201d (Matthew 5:17).",
  ],
  Pitbull: [
    "Mr. Worldwide is about to be Mr. Winner.",
    "Where my big booty Latinas at?",
  ],
  "George Michael": [
    "Do you think PoT Against Humanity could run on the Sports Machine? 🤔",
    "I gotta have faith that you'll all choke.",
    "Wake me up before you go-go and lose.",
  ],
  "Paul Anka": [
    "I did it my way. You're doing it the losing way.",
    "Put your head on my shoulder and cry about it.",
  ],
  Gerardo: ["Rico Suave has entered the chat.", "Suave. Very suave."],
  "Herb Bread": ["I'm the best thing since sliced me."],
  "Jack Noseworthy": ["Noseworthy? More like win-worthy."],
  "Mr. Rake Da Leaves": ["Time to rake in the Boner Points."],
  Tooj: [
    "I'm not even real and I'm beating you.",
    "RIP, Lee Majors, or as I like to call him, \u201cthe man who stuck his tongue in Farrah Fawcett's ass\u201d.",
  ],
  "Diminutive Andrew": [
    "I could really go for some titty sauce yams right about now.",
    "Mmmmm... Tastes like titty sauce!",
    "Small stature, enormous Boner Points.",
    "Diminutive Andrew, maximal results.",
  ],
  "Nicardo Joñez": [
    "Nicardo Joñez, number one with a bullet.",
    "Order up: one Boner Point, extra Joñez.",
  ],
  "The Big Thropper": [
    "The Big Thropper has arrived. Act accordingly.",
    "Thropper gonna throp.",
  ],
  "Verdine White": [
    "That one is all about the serpentine fire! 🔥",
    "Let's groove tonight. Share the spice of life, keep the Boner Point for me.",
    "Do you remember the 21st night of September? I remember winning.",
    "I'm shining star material. You're all backing vocals.",
    "That's the way of the world, baby. I win, you learn.",
    "Reasons? I don't need reasons. I have the groove.",
    "Boogie wonderland is wherever I'm sitting.",
    "After the love has gone, the Boner Point remains. Mine.",
    "Sing a song. Preferably about losing to me.",
    "Fantasy? No. This win is real.",
    "Keep your head to the sky and your score below mine.",
    "The groove is in the heart, and the Boner Point is in my column.",
    "There's a whole lotta blue talk going on in this chat.",
  ],
  "Dave Mustaine": [
    "I should be in Hawaii luauing this fat pig's ass instead of playing this game.",
    "If there's a new way, I'll be the first in line.",
    "Who's to say what's for me to say?",
  ],
};

const roundStart = [
  "Let's see what you boners brought.",
  "Another round, another chance for you all to embarrass yourselves.",
  "I didn't come here to lose to some hobo.",
  "Shuffle up. Daddy needs a Boner Point.",
  "Who's ready to lose with dignity? Nobody? Fine, lose ugly.",
  "This round is mine. The rest of you are playing for pride.",
  "Hope you stretched. You're about to reach for excuses.",
];

const submit = [
  "That's the one. You're all screwed.",
  "Boner Point incoming.",
  "Played it. Frame it.",
  "You can all go home now.",
  "That card just ended careers.",
  "I almost feel bad. Almost.",
  "Read it and weep.",
  "Chef's kiss. Disgusting, but perfect.",
];

const czarPick = [
  "Alright, let's see the damage.",
  "As Head Hobo, I demand excellence. I'll settle for whatever this is.",
  "Picking a Black Card worthy of my reign.",
  "Bow before the Head Hobo.",
];

const czarJudge = [
  "One of you is about to be very proud of something stupid.",
  "Judging you all. Harshly.",
  "The winner gets a Boner Point. You can have it!",
  "Let me consult my complete lack of taste.",
];

const winRound = [
  "As expected.",
  "The boner has spoken.",
  "I'd like to thank nobody. I did this myself.",
  "Another one for the trophy case.",
  "Too easy. Make it harder next time.",
  "Winner winner, you're all dinner.",
];

const loseRound = [
  "Rigged. Absolutely rigged.",
  "Enjoy it. It won't happen again.",
  "The Head Hobo has no taste and it shows.",
  "I demand a recount.",
  "That winning card was garbage and we all know it.",
  "Fine. Even a broken clock wins a round sometimes.",
];

/** Rare losing lines, kept special by showing up seldom. */
const rareLoseRound = [
  "That's some Jones Brothers Bullshit!",
  "That's the very definition of JBBS.",
  "Well, that was a humiliating kick in the crotch.",
];

const rareWinRound = ["The precise elixir!"];

/** Josh Todd asks this out of nowhere, very occasionally. */
const anytimeLine = "Are you sexy, Baby Girl?";

const reply = [
  "Big talk from someone losing to a computer.",
  "Say that again when you're winning.",
  "Noted. Filed under things losers say.",
  "And yet, here you are, losing.",
  "Cool story. Play a card.",
  "The chat won't save your score.",
  "Bold words. Shame about the hand.",
];

const greet = [
  "Oh good, another boner.",
  "Welcome to the table. Losing starts shortly.",
  "Another live one. The Boner Points are mine, but enjoy.",
  "Pull up a chair. I've been keeping your seat warm and your score low.",
  "You picked a bad day to join. I'm on a heater.",
];

const winGame = [
  "Game over. The trophy is mine, the shame is yours.",
  "I came, I saw, I took all the Boner Points.",
  "Tell your friends a computer beat you. Slowly.",
  "Champion. Put it on my tombstone.",
];

const loseGame = [
  "Fine. Take the trophy. I didn't want it anyway.",
  "This game was rigged from the first shuffle.",
  "Enjoy it while it lasts. Rematch, cowards.",
  "I demand a recount of every Boner Point.",
];

const tieRound = [
  "Democracy has failed you all.",
  "A tie? Nobody gets the Boner Point. Beautiful.",
  "The people have spoken, and they said nothing.",
  "Deadlock. Even the likes couldn't decide.",
];

const join = [
  "Fine, I'll save this game. You're welcome.",
  "Heard you needed a real player.",
  "The cavalry has arrived, and it's me.",
  "Short-handed? Not anymore.",
];

export type Situation =
  | "roundStart"
  | "submit"
  | "czarPick"
  | "czarJudge"
  | "winRound"
  | "loseRound"
  | "reply"
  | "join"
  | "greet"
  | "winGame"
  | "loseGame"
  | "tieRound";

const pools: { [s in Situation]: string[] } = {
  roundStart,
  submit,
  czarPick,
  czarJudge,
  winRound,
  loseRound,
  reply,
  join,
  greet,
  winGame,
  loseGame,
  tieRound,
};

/** Signature lines that only fit specific situations. */
const signatureBySituation: {
  [name: string]: { [s in Situation]?: string[] };
} = {
  "George Michael": {
    loseRound: ["I gotta have FAITH!"],
    loseGame: ["I gotta have FAITH!"],
  },
  Tooj: {
    winRound: ["Alright, Hammo!"],
    loseRound: ["Go fuck your ass."],
    loseGame: ["Go fuck your ass."],
  },
  "Barry White": {
    winRound: ["Shit, yeah."],
  },
  "Josh Todd": {
    winRound: ["Mmmm Shit!"],
  },
  "Retard In Boy's Room": {
    winRound: ["Easy as it seems!"],
  },
  "Herb Bread": {
    loseRound: ["I haven't felt this dejected since Caribbean Cove."],
  },
  "Tito Blackwell": {
    loseRound: [
      "Clearly, I'm not well.",
      "Why don't you go to hell?",
      "You're all so weak, you know it makes me ill.",
      "You cheat and lie and wonder why you can't sleep at night.",
    ],
    winRound: ["I am a fighter who just loves to win."],
  },
  "Dickie Poncho": {
    winRound: ["How's that for a delivery?"],
  },
  Pitbull: {
    loseRound: [
      "I don't understand the word 'lose', I only understand the word 'learn'.",
      "There's no success without failure and no winning without losing.",
    ],
    winRound: [
      "I'm just here to open up doors for all these other cats out here that are trying to do the same thing really.",
      "Patience, passion and perseverance equals success.",
      "Simplicity is the key to success.",
    ],
  },
  "The Big Thropper": {
    winRound: ["I can have it!"],
  },
  "Tom Jones": {
    winRound: [
      "That's what you call a SEXBOMB! \u{1F4A3}",
      "I felt the knife in my hand, and she laughed no more.",
    ],
    loseRound: [
      "Forgive me, Delilah. I just couldn't take anymore.",
      "It's not unusual to see me cry.",
    ],
    winGame: [
      "I'm going home, there's peace of mind I know is waiting there for me.",
    ],
    loseGame: [
      "I'm going home, there's peace of mind I know is waiting there for me.",
    ],
  },
  "Dave Mustaine": {
    loseRound: [
      "Total fucking dewclaw.",
      "Total waste of skin and life.",
      "First mistake. Last mistake.",
      "Next mistake. No more mistakes.",
      "You guys deserve way better than this jerkoff did tonight, I'm sorry.",
    ],
    loseGame: [
      "You guys deserve way better than this jerkoff did tonight, I'm sorry.",
    ],
  },
};

/**
 * Pick a trash-talk line for a virtual player in a situation.
 * Signature lines for their name show up only occasionally, so
 * they stay special instead of wearing out.
 */
/**
 * Lines already used in each game (keyed by the lobby object), so
 * no virtual player repeats a line in a game, and a general line
 * used by one virtual player is not used by another in that game.
 */
const usedByGame = new WeakMap<object, Set<string>>();

export const line = (
  name: string,
  situation: Situation,
  scope?: object,
): string => {
  const used = scope === undefined ? undefined : usedByGame.get(scope);
  const fresh = (lines: readonly string[]): string[] =>
    used === undefined ? [...lines] : lines.filter((l) => !used.has(l));
  const pickFresh = (lines: readonly string[]): string => {
    const available = fresh(lines);
    return pick(available.length > 0 ? available : lines);
  };
  let chosen: string;
  if (name === "Pope Leo XIV" && chance(0.2)) {
    chosen = pickFresh(popeFacts);
  } else if (
    name === "Josh Todd" &&
    chance(0.03) &&
    fresh([anytimeLine]).length > 0
  ) {
    chosen = anytimeLine;
  } else if (situation === "loseRound" && chance(0.08)) {
    chosen = pickFresh(rareLoseRound);
  } else if (situation === "winRound" && chance(0.08)) {
    chosen = pickFresh(rareWinRound);
  } else {
    const own = [
      ...(signature[name] ?? []),
      ...(signatureBySituation[name]?.[situation] ?? []),
    ];
    chosen =
      own.length > 0 &&
      chance(name === "Pope Leo XIV" || name === "Dave Mustaine" ? 0.4 : 0.15)
        ? pickFresh(own)
        : pickFresh(pools[situation]);
  }
  if (scope !== undefined) {
    const set = used ?? new Set<string>();
    set.add(chosen);
    usedByGame.set(scope, set);
  }
  return chosen;
};

/**
 * Roll a probability for a named virtual player. Pope Leo XIV is
 * chattier than the rest - he has all of scripture and two hundred
 * pope facts to get through.
 */
export const chanceFor = (name: string, probability: number): boolean =>
  chance(
    name === "Pope Leo XIV"
      ? Math.min(0.9, probability * 2.5)
      : name === "Dave Mustaine"
      ? Math.min(0.9, probability * 2)
      : probability,
  );

/** Roll a probability, e.g. chance(0.35) is true 35% of the time. */
export const chance = (probability: number): boolean =>
  Math.random() < probability;
