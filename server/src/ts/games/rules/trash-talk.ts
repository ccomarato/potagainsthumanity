/**
 * Trash talk for virtual players, posted to game chat as they
 * play. Lines are picked at random from pools per situation,
 * with a few signature lines for specific names on the roster.
 * Every line ends with a period, exclamation point, or question
 * mark, as suitable.
 */

const pick = (lines: readonly string[]): string =>
  lines[Math.floor(Math.random() * lines.length)] as string;

const signature: { [name: string]: string[] } = {
  "Lou Rawls": [
    "You'll never find another player like me.",
    "Let me be good to you... by taking this Boner Point.",
  ],
  "Tom Jones": [
    "It's not unusual to lose to me.",
    "What's new, pussycats? Losing, that's what.",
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
  "Marco Mendoza": ["Marco. Polo. Boner Point."],
  "Mr. Rake Da Leaves": ["Time to rake in the Boner Points."],
  Tooj: ["I'm not even real and I'm beating you."],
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
  "Let's see what you degenerates brought.",
  "Another round, another chance for you all to embarrass yourselves.",
  "I didn't come here to lose to meat.",
  "Shuffle up. Daddy needs a Boner Point.",
  "Who's ready to lose with dignity? Nobody? Fine, lose ugly.",
  "I've seen better hands on a clock.",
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
  "The winner gets a Boner Point. The rest get character development.",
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

const rareWinRound = ["Mmmm... Shit!", "The precise elixir!"];

/** Asked out of nowhere, very occasionally. */
const anytimeLine = "Are you sexy, Baby Girl?";

const reply = [
  "Big talk from someone losing to a computer.",
  "Say that again when you're winning.",
  "Noted. Filed under things losers say.",
  "And yet, here you are, losing.",
  "Cool story. Play a card.",
  "The chat won't save your score.",
  "Bold words. Shame about the hand.",
  "I'm rubber, you're glue, and I'm winning.",
];

const greet = [
  "Oh good, fresh meat.",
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
  },
  "Barry White": {
    winRound: ["Shit, yeah."],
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
    winRound: ["That's what you call a SEXBOMB! \u{1F4A3}"],
  },
  "Dave Mustaine": {
    loseRound: [
      "Total fucking dewclaw.",
      "Total waste of skin and life.",
      "First mistake. Last mistake.",
      "Next mistake. No more mistakes.",
    ],
  },
};

/**
 * Pick a trash-talk line for a virtual player in a situation.
 * Signature lines for their name show up only occasionally, so
 * they stay special instead of wearing out.
 */
/** Last line each virtual player said, so nobody repeats themselves. */
const lastLine: { [name: string]: string } = {};

export const line = (name: string, situation: Situation): string => {
  let chosen: string;
  if (chance(0.03)) {
    chosen = anytimeLine;
  } else if (situation === "loseRound" && chance(0.08)) {
    chosen = pick(rareLoseRound);
  } else if (situation === "winRound" && chance(0.08)) {
    chosen = pick(rareWinRound);
  } else {
    const own = [
      ...(signature[name] ?? []),
      ...(signatureBySituation[name]?.[situation] ?? []),
    ];
    chosen =
      own.length > 0 && chance(0.15) ? pick(own) : pick(pools[situation]);
  }
  // Never the same comment back to back from the same player.
  for (let i = 0; i < 5 && chosen === lastLine[name]; i++) {
    chosen = pick(pools[situation]);
  }
  lastLine[name] = chosen;
  return chosen;
};

/** Roll a probability, e.g. chance(0.35) is true 35% of the time. */
export const chance = (probability: number): boolean =>
  Math.random() < probability;
