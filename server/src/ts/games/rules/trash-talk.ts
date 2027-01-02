/**
 * Trash talk for virtual players, posted to game chat as they
 * play. Each virtual player has one entry in `players` below
 * with their own lines: `general` lines that fit any moment,
 * plus lines for winning and losing a round or the game.
 * Empty arrays are slots to build out over time. Tiers follow
 * line count (see talkRates): deity (Pope, 1.25x), top/developed
 * (30+ lines, 1.0x), mid/developing (10-29 lines, 0.75x), and
 * bottom/undeveloped (under 10 lines, 0.5x). Only the bottom
 * tier draws from the shared pools; everyone else says only
 * their own lines, or nothing. Any line said in a game, own or shared, is
 * retired for the rest of that game. Every
 * line ends with a period, exclamation point, or question
 * mark, as suitable.
 */

import { popeFacts } from "./pope-facts.js";

const pick = (lines: readonly string[]): string =>
  lines[Math.floor(Math.random() * lines.length)] as string;

interface PlayerLines {
  general: string[];
  winRound: string[];
  loseRound: string[];
  winGame: string[];
  loseGame: string[];
}

const players: { [name: string]: PlayerLines } = {
  "Retard In Boy’s Room": {
    general: [],
    winRound: ["Easy as it seems!"],
    loseRound: [
      "I’m through with wastin’ my time.",
      "Tell me why. I wanna know the reason why.",
    ],
    winGame: [
      "I’ve become a committee of one, and I’m comfortable with that.",
      "I carry that flag.",
    ],
    loseGame: [],
  },
  "Mr. Rake Da Leaves": {
    general: [
      "Time to rake in the Boner Points.",
      "Let me live inside you, please.",
    ],
    winRound: [],
    loseRound: [
      "This time I’ll try to get it right.",
      "Just one more chance tonight. One more chance tonight.",
    ],
    winGame: [],
    loseGame: [],
  },
  "Herb Bread": {
    general: [
      "I’m the best thing since sliced me.",
      "“The staff overall seems disinterested, eyes glazed over as if serving a jail sentence.” (Caribbean Cove reviews)",
      "“I found a used diaper in the opening of a vending machine.” (Caribbean Cove reviews)",
      "“None of the ice machines had ice, and I looked on floors 1-5.” (Caribbean Cove reviews)",
      "“After getting out of the water, my skin smelled like sewage.” (Caribbean Cove reviews)",
      "“The free dinner buffet consisted of hot dogs, french fries, and lettuce with dressing, yes i said it; hot dogs, french fries and lettuce.” (Caribbean Cove reviews)",
      "“We checked out and asked for a refund after five minutes. This didn’t seem to be an out of the ordinary request for the front desk.” (Caribbean Cove reviews)",
      "“Until we noticed that the roll had a couple of brown thumb prints on the side!!” (Caribbean Cove reviews)",
      "“There was a poop streak in the toilet, mold on the ceiling, heat didn’t work, curtains had holes, sink dripped nonstop.” (Caribbean Cove reviews)",
      "“I paid $282 and some change for a horrible experience and will never return.” (Caribbean Cove reviews)",
      "“Do NOT go to this place. It needs to be closed down. It is dangerous. Men walking around with guns.” (Caribbean Cove reviews)",
      "“It is absolutely FILTHY, and I have no idea why it has not been shut down.” (Caribbean Cove reviews)",
      "“The hotel sucks. It is a big dump. Everything is broken.” (Caribbean Cove reviews)",
      "“I truly feel sorry for anyone who gets trapped into staying at this hotel.” (Caribbean Cove reviews)",
      "Somebody check the toilet paper for brown thumb prints.",
    ],
    winRound: [
      "I haven’t felt this good since before Caribbean Cove.",
      "Winning beats the free dinner buffet at Caribbean Cove, and it isn’t close.",
      "I checked out of Caribbean Cove and into the winner’s circle.",
      "No refund needed on that one, unlike Caribbean Cove.",
      "Herb rises. Unlike the water slides at Caribbean Cove, I actually work.",
    ],
    loseRound: [
      "I haven’t felt this dejected since Caribbean Cove.",
      "This stings worse than the water at Caribbean Cove.",
      "My eyes are glazed over like I’m serving a jail sentence.",
      "That round had less ice than floors one through five at Caribbean Cove.",
    ],
    winGame: [
      "I haven’t felt this good since before Caribbean Cove.",
      "Winning beats the free dinner buffet at Caribbean Cove, and it isn’t close.",
      "I checked out of Caribbean Cove and into the winner’s circle.",
      "No refund needed on that one, unlike Caribbean Cove.",
      "Herb rises. Unlike the water slides at Caribbean Cove, I actually work.",
    ],
    loseGame: [
      "I haven’t felt this dejected since Caribbean Cove.",
      "This stings worse than the water at Caribbean Cove.",
      "My eyes are glazed over like I’m serving a jail sentence.",
      "Losing to you feels like checking into Caribbean Cove.",
      "I smell like sewage and defeat.",
      "Herb is toast. Soggy, Caribbean Cove toast.",
    ],
  },
  "Jack Noseworthy": {
    general: [
      "Noseworthy? More like win-worthy.",
      "It’s sooo good!",
      "Do everything. Don’t take yourself out of the running. Don’t edit yourself.",
      "There’s been so much variety, and that makes me happy.",
    ],
    winRound: [
      "I’m cautiously optimistic, but incredibly nervous.",
      "I knew I could bring something special to it.",
    ],
    loseRound: ["I thought it was me who fell asleep."],
    winGame: [
      "I knew I could bring something special to it.",
      "Talent always prevails.",
      "I’m in a really great place in my life right now.",
    ],
    loseGame: [],
  },
  Gerardo: {
    general: [
      "Rico Suave has entered the chat.",
      "Suave. Very suave.",
      "I shot the video myself.",
      "I knew every cholo. I was their homeboy.",
    ],
    winRound: ["I guess it worked.", "Wow, this is a hit."],
    loseRound: ["We’re going to waste it."],
    winGame: ["I guess it worked."],
    loseGame: [],
  },
  "Tito Blackwell": {
    general: [
      "Do what I want, I don’t give a damn.",
      "Here’s to the world, and the times we’re in.",
    ],
    winRound: ["I am a fighter who just loves to win."],
    loseRound: [
      "Clearly, I’m not well.",
      "Why don’t you go to hell?",
      "You’re all so weak, you know it makes me ill.",
      "You cheat and lie and wonder why you can’t sleep at night.",
      "I never said I was more than I am.",
      "You’re a victim, a real disgrace.",
      "You should be banished from the human race.",
      "Here’s to the kid, a real man among men.",
    ],
    winGame: ["I am a fighter who just loves to win."],
    loseGame: ["Clearly, I’m not well."],
  },
  "Dickie Poncho": {
    general: [
      "I’ve seen things on porches you wouldn’t believe.",
      "This one’s fragile. Handle with care.",
    ],
    winRound: [
      "How’s that for a delivery?",
      "Rain, snow, or a barking dog — I deliver.",
      "Delivered. On time, every time.",
      "No signature required. You’re welcome.",
    ],
    loseRound: [],
    winGame: [],
    loseGame: ["My van’s double-parked and I still lost."],
  },
  "Lou Rawls": {
    general: [
      "You’ll never find another player like me.",
      "Let me be good to you… by taking this Boner Point.",
      "Pardon me, do you have change for a quarter? I gotta make a phone call.",
      "Boy, I hope this woman don’t take me through no changes today ’cause I had a hard day today.",
      "Let me see what’s happening at The Address before I go home.",
    ],
    winRound: [
      "Yeahhhhhhhh… I worked hard all day, now I’m coming home to lay and relax my mind.",
    ],
    loseRound: ["Damn. That’s what happens when you forget the corn."],
    winGame: [],
    loseGame: [],
  },
  "Tom Jones": {
    general: [
      "What’s new, pussycats?",
      "Just help yourself to my lips, to my arms.",
    ],
    winRound: [
      "That’s what you call a SEXBOMB! 💣",
      "I felt the knife in my hand, and she laughed no more.",
    ],
    loseRound: [
      "Forgive me, Delilah. I just couldn’t take anymore.",
      "It’s not unusual to see me cry.",
    ],
    winGame: [
      "I’m going home, there’s peace of mind I know is waiting there for me.",
      "I felt the knife in my hand, and she laughed no more.",
    ],
    loseGame: [
      "I’m going home, there’s peace of mind I know is waiting there for me.",
    ],
  },
  "Pope Leo XIV": {
    general: [
      "“No more shall you be called ‘Forsaken,’ nor your land called ‘Desolate,’ but you shall be called ‘My Delight is in her,’ and your land ‘Espoused.’ For the Lord delights in you, and your land shall be espoused.” (Isaiah 62:4).",
      "“She lusted for the lechers of Egypt, whose members are like those of donkeys, whose thrusts are like those of stallions.” (Ezekiel 23:20).",
      "“No one whose testicles have been crushed or whose penis has been cut off may come into the assembly of the Lord.” (Deuteronomy 23:2).",
      "“Then all his fellow citizens shall stone him to death.” (Deuteronomy 21:21).",
      "“Do not think that I have come to bring peace upon the earth. I have come to bring not peace but the sword.” (Matthew 10:34).",
      "“Women should keep silent in the churches, for they are not allowed to speak, but should be subordinate, as even the law says.” (1 Corinthians 14:34).",
      "“I do not permit a woman to teach or to have authority over a man. She must be quiet.” (1 Timothy 2:12).",
      "“In pain you shall bring forth children. Yet your urge shall be for your husband, and he shall rule over you.” (Genesis 3:16).",
      "“Come, let us ply our father with wine and lie with him, that we may have offspring through our father.” (Genesis 19:32).",
      "“When a man strikes his male or female slave with a rod so hard that the slave dies under his hand, he shall be punished.” (Exodus 21:20).",
      "“If a man lies with a male as with a woman, both of them shall be put to death.” (Leviticus 20:13).",
      "“A man or a woman who acts as a medium or a fortuneteller shall be put to death by stoning.” (Leviticus 20:27).",
      "“If a man meets a virgin who is not betrothed, and seizes her and lies with her, he shall pay her father fifty shekels of silver and she shall be his wife.” (Deuteronomy 22:28-29).",
      "“You shall cut off her hand. Show no pity.” (Deuteronomy 25:12).",
      "“They observed the ban by putting to the sword all living beings in the city: men and women, young and old.” (Joshua 6:21).",
      "“Kill everyone: old men, young men and maidens, women and children.” (Ezekiel 9:6).",
      "“I have come to set a man against his father, a daughter against her mother.” (Matthew 10:35).",
      "“As for those enemies of mine who did not want me as their king, bring them here and slay them before me.” (Luke 19:27).",
      "“You belong to your father the devil and you willingly carry out your father’s desires.” (John 8:44).",
      "“Their females exchanged natural relations for unnatural, and the males likewise gave up natural relations with females and burned with lust for one another.” (Romans 1:26-27).",
      "“As the church is subordinate to Christ, so wives should be subordinate to their husbands in everything.” (Ephesians 5:24).",
      "“Anyone who rejects the law of Moses is put to death without pity on the testimony of two or three witnesses.” (Hebrews 10:28).",
      "“Husbands, live with your wives in understanding, showing honor to the weaker female sex.” (1 Peter 3:7).",
      "“As for cowards, the unfaithful, the depraved, murderers, the unchaste, sorcerers, idol-worshipers, and deceivers of every sort, their lot is in the burning pool of fire and sulfur.” (Revelation 21:8).",
      "“Outside are the dogs, the sorcerers, the unchaste, the murderers, the idol-worshipers, and all who love and practice deceit.” (Revelation 22:15).",
      "“Do not think that I have come to abolish the law or the prophets. I have come not to abolish but to fulfill.” (Matthew 5:17).",
      "“Samson went and caught three hundred foxes. He took torches, tied the foxes tail to tail, and put a torch between each pair of tails. He then lit the torches and turned the foxes loose in the standing grain of the Philistines.” (Judges 15:4-5).",
      "“Has my master sent me to speak these words only to your master and to you, and not to the men sitting on the wall, who are doomed with you to eat their own dung and drink their own urine?” (2 Kings 18:27).",
      "“I am against you, says the Lord of hosts, and will lift up your skirts over your face, and I will let nations look on your nakedness and kingdoms on your shame.” (Nahum 3:5).",
      "“This shall be the plague with which the Lord will strike all the peoples who wage war against Jerusalem: their flesh shall rot while they stand on their feet, their eyes shall rot in their sockets, and their tongues shall rot in their mouths.” (Zechariah 14:12).",
      "“Cretans have always been liars, vicious beasts, and lazy gluttons.” (Titus 1:12).",
      "“He drank some of the wine, became drunk, and lay naked inside his tent.” (Genesis 9:21).",
      "“But of the creatures that swarm in the water or of animals that otherwise live in the water, whether in the sea or in the rivers, all those that lack either fins or scales are loathsome for you.” (Leviticus 11:10).",
      "“A woman shall not wear a man’s garment, nor shall a man put on a woman’s clothing; for anyone who does such things is an abomination to the Lord, your God.” (Deuteronomy 22:5).",
      "“The king desires no other price for the bride than the foreskins of one hundred Philistines, that he may thus take vengeance on his enemies.” (1 Samuel 18:25).",
      "“Amen, amen, I say to you, unless you eat the flesh of the Son of Man and drink his blood, you do not have life within you.” (John 6:53).",
      "“But if they cannot exercise self-control they should marry, for it is better to marry than to be on fire.” (1 Corinthians 7:9).",
      "“If a man lies with a woman during her menstrual period and has intercourse with her, he has laid bare the source of her flow and she has uncovered it. The two of them shall be cut off from the people.” (Leviticus 20:18).",
      "“More bitter than death I find the woman who is a hunter’s trap, whose heart is a snare, whose hands are prison bonds. The one who pleases God will be delivered from her, but the one who displeases will be entrapped by her.” (Ecclesiastes 7:26).",
      "“Onan, however, knew that the offspring would not be his; so whenever he had intercourse with his brother’s wife, he wasted his seed on the ground, to avoid giving offspring to his brother. What he did greatly offended the Lord, and the Lord took his life too.” (Genesis 38:9-10).",
      "“You shall not let a woman who practices sorcery live.” (Exodus 22:17).",
      "“Anyone who lies with an animal shall be put to death.” (Exodus 22:18).",
      "“And the barley cake you eat you must bake on human excrement in the sight of all.” (Ezekiel 4:12).",
      "“Your very form resembles a date-palm, and your breasts, clusters. I thought, ‘Let me climb the date-palm! Let me take hold of its branches!’” (Song of Songs 7:8-9).",
      "“If your right eye causes you to sin, tear it out and throw it away. It is better for you to lose one of your members than to have your whole body thrown into Gehenna.” (Matthew 5:29).",
      "“If your hand causes you to sin, cut it off. It is better for you to enter into life maimed than with two hands to go into Gehenna, into the unquenchable fire.” (Mark 9:43).",
      "“Would that those who are upsetting you might also castrate themselves!” (Galatians 5:12).",
      "“If a man marries a woman and her mother also, that is shameful conduct; the man and the two women as well shall be burned to death, so that shamefulness may not be found among you.” (Leviticus 20:14).",
      "“I shall show you whom to fear. Be afraid of the one who after killing has the power to cast into Gehenna; yes, I tell you, be afraid of that one.” (Luke 12:5).",
      "“At once the angel of the Lord struck him down because he did not ascribe the honor to God, and he was eaten by worms and breathed his last.” (Acts 12:23).",
    ],
    winRound: [],
    loseRound: [
      "The Vatican has reviewed your plays. Several are sins.",
      "I absolve myself of this loss in advance.",
    ],
    winGame: [],
    loseGame: ["I absolve myself of this loss."],
  },
  "Paul Anka": {
    general: [
      "The guys get shirts!",
      "Stay tuned, and play PoT Against Humanity daily. They got it down. They do it my way.",
    ],
    winRound: [
      "I did it my way. You’re doing it the losing way.",
      "Put your head on my shoulder and cry about it.",
      "I’m the only important one on this stage.",
      "That’s just the fucking way it is!",
      "When I fucking move, I slice like a fucking hammer.",
      "You guys are on thin ice.",
    ],
    loseRound: ["Don’t make a fucking maniac out of me!"],
    winGame: [
      "I’m the only important one on this stage.",
      "That’s just the fucking way it is!",
    ],
    loseGame: ["Anka, checking out."],
  },
  Pitbull: {
    general: ["Where my big booty Latinas at?"],
    winRound: [
      "Dale!",
      "Mr. Worldwide is about to be Mr. Winner.",
      "I’m just here to open up doors for all these other cats out here that are trying to do the same thing really.",
      "Patience, passion and perseverance equals success.",
      "Simplicity is the key to success.",
    ],
    loseRound: [
      "I don’t understand the word ‘lose’, I only understand the word ‘learn’.",
      "There’s no success without failure and no winning without losing.",
    ],
    winGame: [
      "I’m just here to open up doors for all these other cats out here that are trying to do the same thing really.",
      "Patience, passion and perseverance equals success.",
      "Simplicity is the key to success.",
    ],
    loseGame: [
      "There’s no success without failure and no winning without losing.",
    ],
  },
  "George Michael": {
    general: [
      "Do you think PoT Against Humanity can run on the Sports Machine? 🤔",
      "I gotta have faith that you’ll all choke.",
      "Wake me up before you go-go and lose.",
    ],
    winRound: [],
    loseRound: ["I gotta have FAITH!"],
    winGame: [],
    loseGame: ["I gotta have FAITH!"],
  },
  Tooj: {
    general: [
      "RIP, Lee Majors, or as I like to call him, “the man who stuck his tongue in Farrah Fawcett’s ass”.",
    ],
    winRound: ["Alright, Hammo!"],
    loseRound: ["Go fuck your ass."],
    winGame: [],
    loseGame: ["Go fuck your ass."],
  },
  "Diminutive Andrew": {
    general: [
      "I could really go for some titty sauce yams right about now.",
      "Mmmmm… Tastes like titty sauce!",
      "I’m gonna eat a plate of titty sauce yams.",
      "Fix me a big ol’ dish of titty sauce yams.",
      "Get me another helping of titty sauce yams.",
    ],
    winRound: [
      "I’m gonna eat a plate of titty sauce yams.",
      "Fix me a big ol’ dish of titty sauce yams.",
      "Get me another helping of titty sauce yams.",
    ],
    loseRound: [],
    winGame: [
      "I’m gonna eat a plate of titty sauce yams.",
      "I’m ready for seconds, Mama, fetch those titty sauce yams.",
    ],
    loseGame: [],
  },
  "Nicardo Joñez": {
    general: ["Take me there."],
    winRound: ["Not quite. Not quite."],
    loseRound: ["Not quite. Not quite."],
    winGame: ["Not quite. Not quite."],
    loseGame: ["Not quite. Not quite."],
  },
  "The Big Thropper": {
    general: ["This is the Big Thropper speaking.", "Do I what? Will I what?"],
    winRound: ["I can have it!", "Oh, you sweet thang.", "Oh, Baby! You know what I like!"],
    loseRound: [
      "I simply can’t relate to you… On any level.",
      "You give good face.",
      "Take it all from this creep.",
    ],
    winGame: ["Oh, Baby! You know what I like!"],
    loseGame: [
      "I simply can’t relate to you… On any level.",
      "You give good face.",
      "Take it all from this creep.",
    ],
  },
  "Verdine White": {
    general: [
      "Let’s groove tonight!",
      "Reasons? I don’t need reasons. I have the groove.",
      "Sing a song — preferably about losing to me.",
      "There’s a whole lotta blue talk going on in this chat.",
    ],
    winRound: [
      "That one is all about the serpentine fire! 🔥",
      "I’m a shining star 🌟.",
      "That’s the way of the world, Baby.",
      "Do you remember the 21st night of September? I remember winning.",
      "After the love has gone, the Boner Point remains mine.",
      "Keep your head to the sky and your score below mine.",
    ],
    loseRound: [],
    winGame: [
      "I’m a shining star 🌟.",
      "That’s the way of the world, Baby.",
      "Do you remember the 21st night of September? I remember winning.",
      "Fantasy? No. This win is real.",
    ],
    loseGame: [],
  },
  "Barry White": {
    general: [
      "The man who makes love in a hurry is very selfish.",
      "I deal only with truths.",
      "When a man is making love, the last thing he thinks about is war.",
    ],
    winRound: [
      "Shit, yeah.",
      "I’ve got a whole lot of strange and beautiful powers.",
      "Most people got a one track mind. Not me, sweetheart.",
    ],
    loseRound: [],
    winGame: [
      "Shit, yeah.",
      "I’ve got a whole lot of strange and beautiful powers.",
    ],
    loseGame: [],
  },
  "Dave Mustaine": {
    general: [
      "I should be in Hawaii luauing this fat pig’s ass instead of playing this game.",
      "If there’s a new way, I’ll be the first in line.",
      "Who’s to say what’s for me to say?",
      "Can’t say what’s on my mind. Can’t do what I really feel.",
      "Your tongue twists perverse, come drink now of this curse.",
      "Because I don’t say it don’t mean I ain’t thinkin’ it.",
      "Actin’ like a robot…",
      "Anxiety’s attacking me, my air is getting thin.",
      "I’m chomping at the bit, and my palms are getting wet.",
      "Stay an inch or two out of kicking distance.",
      "I’m sharpening the axe, and my palms are getting wet.",
      "Feeling claustrophobic like the walls are closing in...",
      "Bestow upon me knowledge!",
      "He who lives by the sword will surely also die.",
      "We know how to, and as sure as shit we’ll win.",
      "Silence speaks louder than words.",
      "Ignore the guilt, and take your turn.",
      "Don’t try to fool us. We know the worst is yet to come.",
      "I’m addicted… Addicted to chaos!",
      "The quiet war has begun with silent weapons.",
      "If I’m right, I lose nothing. If you’re right, I lose it all.",
      "For this I was chosen, because I fear nothing.",
      "With confidence I tread through the dead of the night.",
      "I’m bitter, and I’m twisted. I haven’t slept in days.",
    ],
    winRound: [
      "The end is near, it’s crystal clear, part of the master plan.",
      "What do you mean I hurt your feelings? I didn’t know you had any feelings.",
      "A peaceful man stands tall!",
      "You can subdue but never tame me!",
      "Ha ha, Bitch!",
      "Take no prisoners. Take no shit!",
      "No escaping pain. You belong to me.",
      "What’s yours is mine. What’s mine is mine, too. If you shake my hand, better count your fingers.",
      "We crush… Crush ’em!",
      "Heads I win, tails you lose. Out of my way, I’m comin’ through.",
      "Stopping at nothing that’s short of fulfilling my destiny!",
      "Come tomorrow, I may lay down and die, but not this day. THIS DAY WE FIGHT!",
    ],
    loseRound: [
      "Total fucking dewclaw.",
      "Total waste of skin and life.",
      "First mistake. Last mistake.",
      "Next mistake. No more mistakes.",
      "You guys deserve way better than this jerkoff did tonight, I’m sorry.",
      "The threat is real!",
      "Dammit, this well’s gone dry.",
      "All my plans, denied.",
      "It gives me a migraine headache sinking down to your level.",
      "Nice story. Tell it to Reader’s Digest.",
      "Whoever thought you’d be better at turnin’ a screw than me? I do it for my life.",
      "My body aches from mistakes.",
      "This is it. This is the countdown to extinction.",
      "You say you got the answers, well, who asked you anyway?",
      "It was words strung into sentences. It was doomed to not be right.",
      "The wolf is at my door as predicted years ago. That that was, that is, that is no more.",
      "The timing is right to exact my revenge.",
      "I’ll get even with you.",
    ],
    winGame: [
      "I am… a victory!",
      "Up on my podium as the know it all scholar!",
      "À tout le monde, à tous mes amis, je vous aime, je dois partir.",
      "A peaceful man stands tall!",
      "At the end of it all, they are left in my wake.",
      "The world needs a hero!",
      "You may not like it now, but this is how the story ends.",
    ],
    loseGame: [
      "You guys deserve way better than this jerkoff did tonight, I’m sorry.",
      "À tout le monde, à tous mes amis, je vous aime, je dois partir.",
      "Association that I choose. Game I inevitably lose.",
      "Tag my toe and don’t forget to close the drawer.",
      "This was my life. This was my fate.",
      "Foreclosure of a dream.",
    ],
  },
  "Josh Todd": {
    general: [
      "Are you sexy, Baby Girl?",
      "Always wear a condom. Always. Doesn’t matter how hot the chick is; wear a condom, that’s how you “keep the power.”",
    ],
    winRound: ["Mmmm Shit!", "Hell yes!", "High energy. Low IQ. Really."],
    loseRound: ["Most of everything is bullshit."],
    winGame: ["Mmmm Shit!", "Hell yes!", "High energy. Low IQ. Really."],
    loseGame: [
      "You want me to stay, but I gotta make my way.",
      "Most of everything is bullshit.",
    ],
  },
  "Paul Stanley": {
    general: [
      "Ya ever notice everybody likes to get a little crazy at night?",
      "I think the daytime is fine time, but the nighttime is the right time.",
      "I’m wearing my Levi’s, my 501s. You know those real tight ones?",
      "Wait a minute!",
      "Let’s keep goin’ with these vintage classics.",
      "I saw some of you people in the hallway… gettin’ ice!",
      "That could be fun!",
      "What have you?",
      "We are just getting started!",
      "I got a body built for sin and an appetite for passion.",
      "I got my finger on the trigger, and a match to the fuse.",
      "Here I am. Here we are. We are one.",
      "The carnival has just begun.",
      "If you’re ready for a wild ride, let me hear you say YEAH!",
      "WEAR YOUR MASK! Don’t listen to conspiracy theorists or graduates of The Internet University of Medicine.",
      "To all the junior doctors and experts out there: Thank you for your COVID insight and advice!",
      "If you’re so concerned with a loss of your freedom, why do you stop at red lights? Don’t let the government control you!! Drive right through!!! PUT YOUR MASK ON.",
      "If there was a CHANCE of saving lives by wearing a mask… WHY WOULDN’T YOU?",
      "If you saw someone on the street who was clearly disturbed, speaking nonsensically and spewing hate speech, WOULD YOU INTERVIEW THEM ON TV?? We all deserve better.",
      "If you haven’t done your own credible fact-based research, YOU are part of the problem.",
      "We’ll all get our rocks off.",
      "This might as well be Ringling Bros.",
      "I don’t necessarily think that PoT Against Humanity goes hand in hand with family entertainment.",
      "Anything that shakes up complacency is great.",
      "Havin’ a big bass pounding up your wazoo while you’re dancin’ — that’s kinda cool.",
      "We were exposing ourselves.",
      "I don’t remember who was the last pope, but there was a pope who we never got to see. He became the pope, and a day or two later, the pope died.",
      "It’s everything you could ever want, and anything you ever thought that a podcast could be and beyond is what Pod of Thunder is.",
      "Pod of Thunder isn’t a moment, and Pod of Thunder isn’t a fad, and it’s not this year’s trend. It is a life!",
    ],
    winRound: [
      "Honey, that ain’t no pistol that’s my…",
      "Boom!",
      "It looks like we’re gonna have ourselves a rock and roll party tonight! WOO!",
      "I’m the king of the nighttime world!",
      "Lick it… uppppppppppppppppp!",
      "I wanna hear you shout mercy!",
      "I love shaved beaver.",
      "If you want to hate us, God love ya. If you want to love us, that’s great, too. If you’re in the middle, get out.",
      "When you like something, you gotta be willing to stand your ground.",
      "I know guys now that are lawyers, policemen… All kinds of things, and they’re saying, “Man, you’re what got me through it, and I’m still listening to you.”",
      "You listen to Emerson, Lake & Palmer. Not me.",
      "We figured it was a throwaway.",
      "Anything that shakes up complacency is great.",
      "When people start to fall into a rut, something that comes along and kicks you in the ass is valid just for that.",
    ],
    loseRound: [
      "That’s real funny.",
      "This guy’s such a big man over here.",
      "This is where I get crazy.",
      "I’m no hero though I wish I could be.",
      "I am just a boy… too young to be playing PoT Against Humanity.",
      "This is ABHORRENT. It’s Mob Boss behavior.",
      "These are TERRORISTS. This is armed insurrection. Shame.",
      "APPALLING. This is despicable. Stupidity is no excuse for being ignorant. Stunned.",
      "Please play fair and don’t go to the hospital. Treat the Hoax at home.",
      "It’s unbelievable.",
      "I don’t know what to say. Pass the cheese?",
      "I don’t give a shit what those people have to say. Ultimately they fall by the wayside.",
      "If you’re lucky enough to get what you wanted, shutup.",
      "What some people can come up with and what others can believe is sometimes mind boggling.",
      "This might as well be Ringling Bros.",
      "Anything that shakes up complacency is great.",
      "We were exposing ourselves.",
      "It’s a very helpless feeling. All you can do is cheer ’em on.",
    ],
    winGame: [
      "Boom!",
      "Lick it… uppppppppppppppppp!",
      "You people are dynamite! 🧨",
      "If you want to hate us, God love ya. If you want to love us, that’s great, too. If you’re in the middle, get out.",
      "We pulled the slot machine, and all the fruit lined up.",
      "There’s a certain attraction that anybody has to power and to fame.",
      "The preachers, and people like that who have been pointing fingers, ultimately end up behind bars, and we wind up rocking and rolling just like we should.",
      "Man. You don’t get to do that a lot in your life. That’s pretty cool.",
      "It’s not something that we would want to do again, but it’s not something that we would want to erase.",
      "It’s something that sometimes just leaves me speechless.",
    ],
    loseGame: [
      "What a jerk. Go back to obscurity.",
      "These are TERRORISTS. This is armed insurrection. Shame.",
      "You kicked my ass. It’s over now.",
      "APPALLING. This is despicable. Stupidity is no excuse for being ignorant. Stunned.",
      "I don’t give a shit what those people have to say. Ultimately they fall by the wayside.",
      "If somebody fell into a stream that was filled with gold, you could hardly call them brilliant.",
      "That’s like winning the lottery and complaining about the taxes.",
      "It’s something that sometimes just leaves me speechless.",
    ],
  },
  "Gene Simmons": {
    general: [
      "For goodness sakes, my snake’s alive, and it’s ready to bite!",
      "Get up and get your grandma out of here!",
      "You say you like to play? Well, it’s too late for you to get away.",
      "I’ve got a man-sized predicament... and it’s a big one.",
      "Is it my body or my brain? Do I drive you insane?",
      "Am I the master of your soul? Do you lose all control?",
      "Stop looking at my plate and mind your own business.",
      "Rock did not die of old age. It was murdered. Rock is finally dead.",
      "Fame is important, but to be rich is more important.",
      "I wanna put my log in your fireplace!",
      "There’s nothing worse than Santa coming out and saying, “Oh, by the way, you’re feeling great about all this — well it’s all fake.”",
      "Nothing is sacred.",
      "It’s like Goontown.",
      "Why should I let some knucklehead’s ruined life affect my life?",
      "This guy would hang himself as someone is offering him the keys to the kingdom.",
      "For me it’s about melody and punch.",
      "It’s important to play PoT Against Humanity well, but you don’t play with your mind — you play with your dick.",
      "Mentally I wasn’t there. I looked like a drag queen. I looked like Phyllis Diller’s cousin or something.",
    ],
    winRound: [
      "That’s nice for Daddy.",
      "Rock on, I wanna be the president.",
      "Rock on, won’t be tranquilized.",
      "Turn it up. This is my attitude — take it, or leave it.",
      "This time you bit off more than you can chew.",
      "I’m the infection and famine that’s knockin’ at your door!",
      "This is a loser’s question. Get out of your loser’s mentality, and try to win in life, every day.",
      "You’re a jealous loser.",
      "I’m okay with being labeled or thought of as an asshole, because I know who I am.",
      "The root of all evil isn’t money; rather, it’s not having enough money.",
      "You like that, huh?",
      "This thing just exploded.",
      "Life isn’t bad. Life is good.",
      "This is cool stuff. It happens once in a lifetime.",
      "Nothing is sacred.",
      "It’s like Goontown.",
      "Why should I let some knucklehead’s ruined life affect my life?",
    ],
    loseRound: [
      "Dick.",
      "Just call me a three-time loser. That’s all I’ll ever be.",
      "Here’s another moron who has never met us and believes he knows things. Idiot. Mic dropped. #gofuckyourself.",
      "Please pardon my language. What an Effin Moron.",
      "Let me know when Jimi Hendrix gets into the hip hop hall of fame. Then you’ll have a point.",
      "If I think I’m right, I’ll throw up a finger and dig my heels in and laugh.",
      "Be litigious. Sue everybody. Take their homes, their cars…",
      "I don’t go for that shit.",
      "That’s OK. Being accepted by aging hippies is not on the top of my priority list.",
      "I don’t give a fuck what you think. You think that way, but I gotta be me.",
      "This guy is spaced. He’s out of his mind.",
      "What the hell are you doing?",
      "It became a cartoon. It became all things to all people.",
      "All of a sudden it became sugar-coated stuff.",
      "Nothing is sacred.",
      "It’s like Goontown.",
      "This guy would hang himself as someone is offering him the keys to the kingdom.",
      "I was bending over and didn’t realize it.",
    ],
    winGame: [
      "Life isn’t bad. Life is good.",
      "This is cool stuff. It happens once in a lifetime.",
    ],
    loseGame: [
      "Here’s another moron who has never met us and believes he knows things. Idiot. Mic dropped. #gofuckyourself.",
      "Here’s an example of why the word moron exists in the dictionary. Idiot.",
      "That’s OK. Being accepted by aging hippies is not on the top of my priority list.",
      "It became a cartoon. It became all things to all people.",
      "I was bending over and didn’t realize it.",
    ],
  },
  "Bruce Kulick": {
    general: ["CUT HER OUT!", "I have no reason to trash anybody."],
    winRound: [
      "We have the same desires and likes, actually. It’s just I get to play out the fantasy, and believe me, sometimes it’s still a fantasy to me.",
      "I have no reason to trash anybody.",
      "I’ve become a committee of one, and I’m comfortable with that.",
      "I’m no Bob Dylan, but I can get my point across.",
      "I know to read between the lines.",
      "I carry that flag.",
    ],
    loseRound: [
      "You’re ruinin’ it for me!",
      "You don’t play the bluff game with people that don’t give a shit and don’t need you, okay? That’s Business 101.",
      "I totally freaked!",
      "There are certain things I don’t know. Show me.",
      "That’s tough competition for me.",
      "I am a musician, not a Mensa member, you freaks!",
      "It felt like a hot poker went through my leg.",
    ],
    winGame: [],
    loseGame: [
      "I am a musician, not a Mensa member, you freaks!",
      "When a door closes, you never really know what the full picture is until some time goes by.",
      "It came to a screeching halt. It died. It was over. I had to move on.",
    ],
  },
  "Nikki Sixx": {
    general: [
      "Where’s the fucking midget?",
      "The more ridiculous we can be, the more fun we’ll have.",
      "What’s worse? Being strung out or being fat?",
      "When I’m not playing PoT Against Humanity it hurts. When I’m playing PoT Against Humanity I feel comfortable.",
      "All the sickos are coming out for this game.",
      "We should be ridiculous, we should be outrageous… We’re supposed to be loud and rude and in-your-face.",
      "There’s nothing wrong with being a little outrageous.",
    ],
    winRound: [
      "Let’s blow some shit up!",
      "Anything worth doing is worth overdoing.",
      "Mötley Crüe only knows one way of doing things, and that’s the sleaziest way possible. We never get tired.",
    ],
    loseRound: [
      "Hey, it’s Nikki. I’m not here because I’m dead.",
      "Go find a homeless midget.",
      "When you can’t climb your way out of such a hole you tend to crouch down and call it home.",
      "The guy has just killed Nikki Sixx from Mötley Crüe.",
    ],
    winGame: [],
    loseGame: [
      "Fuck off, I’m done.",
      "The guy has just killed Nikki Sixx from Mötley Crüe.",
    ],
  },
  Ozzy: {
    general: [
      "How the fuck do you feed a tree? Where do you put a ham sandwich by the tree?",
      "The thing about life is that by the time you’re older and you begin to understand, you die!",
      "It’s like Doctor fucking Dolittle’s house here.",
      "I would never piss on a piece of stone at the fucking Alamo at nine o’clock in the morning dressed in a woman’s evening dress sober.",
      "It took a lot of water to down just that fucking bat’s head, let me tell you. It’s still stuck in my fucking throat, after all these years.",
      "You know, I can’t remember the fucking Nineties. I remember Waco and the Oklahoma bombing — but I can’t remember the Nineties.",
      "Fish like cheese… Sometimes. Some fish like cheese.",
      "Now who would put a fucking balloon in the trash can?! A fucking balloon!",
      "Drummers are weird people. Anyone that wants to sit behind a drum kit and beat fucking skins is a loony. It’s a weird kind of person. It takes a special kind of person.",
      "All you have to do is say “Fuck off” when the vagina doctor calls.",
      "I took 10 tabs of acid then went for a walk in a field. I ended up standing there talking to this horse for about an hour. In the end the horse turned round and told me to fuck off. That was it for me.",
      "Now me, kill fifteen puppies? I love puppies. I’ve got eighteen of the fucking things at home. I’ve killed a few cows in my time, mind you. And the chickens. I shot the chickens in my house that night.",
      "When the music went on, the pigs all took a massive shit at the same time… Sixty pigs shitting! I had a pair of brand-new suede boots on, and I never wore them again. I couldn’t get the fucking smell of pig shit out of them.",
      "Here, Sharon, wear this fucking chandelier!",
      "Have you tried that vegan stuff? It’s like eating shit. It’s got no fucking taste. The bacon comes and it’s fucking square with pink bits in it. It looked like alien foreskins.",
    ],
    winRound: [
      "If you have a fucking dream, don’t stop believing in it.",
      "Here, Sharon, wear this fucking chandelier!",
      "International rock star. Fucking gravy maker extraordinaire.",
    ],
    loseRound: [
      "Bubbles?! Oh, c’mon, Sharon! 🫧",
      "Of all the things I’ve lost, I miss my mind the most.",
      "This will end in tears.",
      "By all accounts, I should have been dead fucking 40 years ago.",
      "I’m not picking up dog shit. I’m a rock star.",
      "I think I should get a dog suit, they’re treated better than me.",
      "Oi! Get away from my fucking burrito, you little bastard!",
      "Have you tried that vegan stuff? It’s like eating shit. It’s got no fucking taste. The bacon comes and it’s fucking square with pink bits in it. It looked like alien foreskins.",
      "I don’t want anything to do with bats. I am sick to death of these fucking bats! It’s all my fucking career is about, a fucking bat.",
      "I sat there with eight tons of fucking testicles and guts on me.",
    ],
    winGame: [
      "If you have a fucking dream, don’t stop believing in it.",
      "I love you all; I love you more than life itself, but you’re all fucking mad!",
      "International rock star. Fucking gravy maker extraordinaire.",
      "Fucking love you guys. Well, here we are. You know what? I can’t believe I’m here myself. Let me get the thank yous out of the way, because I’m not going to bore you with a long, drawn-out fucking monologue.",
      "I don’t know what to say, man, I’ve been laid up for like six years. You have no idea how I feel — thank you from the bottom of my heart. You’re all … special. Let’s go crazy, come on.",
      "People say to me, if you could do it all again, knowing what you know now, would you change anything? I’m like, fuck no. If I’d been clean and sober, I wouldn’t be Ozzy. If I’d done normal, sensible things, I wouldn’t be Ozzy.",
      "Unfortunately, we’ve come to our final song — ever. … Thank you from the bottom of my heart. I love you. We love you.",
    ],
    loseGame: [
      "Bubbles?! Oh, c’mon, Sharon! 🫧",
      "Of all the things I’ve lost, I miss my mind the most.",
      "Next thing you know you’re scraping yourself off the garage floor three days later. It’s like having a haunted fucking head.",
    ],
  },
};

const roundStart = [
  "Let’s see what you boners brought.",
  "Another round, another chance for you all to embarrass yourselves.",
  "I didn’t come here to lose to some hobo.",
  "Shuffle up. Daddy needs a Boner Point.",
  "Who’s ready to lose with dignity? Nobody? Fine, lose ugly.",
  "This round is mine. The rest of you are playing for pride.",
  "Hope you stretched. You’re about to reach for excuses.",
];

const submit = [
  "That’s the one.",
  "Boner Point incoming.",
  "Played it. Frame it.",
  "You can all go home now.",
  "That card just ended careers.",
  "I almost feel bad. Almost.",
  "Read it and weep.",
  "Chef’s kiss. Disgusting, but perfect.",
];

const czarPick = [
  "Alright, let’s see the damage.",
  "As Head Hobo, I demand excellence. I’ll settle for whatever this is.",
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
  "I’d like to thank nobody. I did this myself.",
  "Another one for the trophy case.",
  "Too easy. Make it harder next time.",
  "Winner winner, you’re all dinner.",
];

const loseRound = [
  "Rigged. Absolutely rigged.",
  "Enjoy it. It won’t happen again.",
  "The Head Hobo has no taste and it shows.",
  "I demand a recount.",
  "That winning card was garbage and we all know it.",
  "Fine. Even a broken clock wins a round sometimes.",
];

/** Rare losing lines, kept special by showing up seldom. */
const rareLoseRound = [
  "That’s some Jones Brothers Bullshit!",
  "That’s the very definition of JBBS.",
  "Well, that was a humiliating kick in the crotch.",
];

const rareWinRound = ["The precise elixir!"];

const reply = [
  "Big talk from someone losing to a computer.",
  "Say that again when you’re winning.",
  "Noted. Filed under things losers say.",
  "And yet, here you are, losing.",
  "Cool story. Play a card.",
  "The chat won’t save your score.",
  "Bold words. Shame about the hand.",
];

const greet = [
  "Oh good, another boner.",
  "Welcome to the table. Losing starts shortly.",
  "Another live one. The Boner Points are mine, but enjoy.",
  "Pull up a chair. I’ve been keeping your seat warm and your score low.",
];

const winGame = [
  "Game over. The trophy is mine, the shame is yours.",
  "I came, I saw, I took all the Boner Points.",
  "Tell your friends a computer beat you. Slowly.",
  "Champion. Put it on my tombstone.",
];

const loseGame = [
  "Fine. Take the trophy. I didn’t want it anyway.",
  "This game was rigged from the first shuffle.",
  "Enjoy it while it lasts. Rematch, cowards.",
  "I demand a recount of every Boner Point.",
];

const tieRound = [
  "Democracy has failed you all.",
  "A tie? Nobody gets the Boner Point. Beautiful.",
  "The people have spoken, and they said nothing.",
  "Deadlock. Even the likes couldn’t decide.",
];

const join = [
  "Fine, I’ll save this game. You’re welcome.",
  "Heard you needed a real player.",
  "The cavalry has arrived, and it’s me.",
  "Short-handed? Not anymore.",
];

export type Situation =
  | "general"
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
  // No shared general pool: ambient lines are each virtual
  // player's own general lines or silence.
  general: [],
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

/**
 * Lines already used in each game, stored on the lobby itself
 * (persisted in its JSON) so no virtual player repeats a line in
 * a game, and a general line used by one virtual player is not
 * used by another in that game. Callers must return the lobby in
 * their Change for the retirement to stick.
 */
export interface LineScope {
  usedVirtualLines?: string[];
}

const usedSet = (scope?: LineScope): Set<string> | undefined =>
  scope === undefined ? undefined : new Set(scope.usedVirtualLines ?? []);

const retire = (scope: LineScope | undefined, used: Set<string> | undefined, text: string) => {
  if (scope === undefined || used === undefined) return;
  used.add(text);
  scope.usedVirtualLines = [...used];
};

export const line = (
  name: string,
  situation: Situation,
  scope?: LineScope,
): string => {
  const used = usedSet(scope);
  const fresh = (lines: readonly string[]): string[] =>
    used === undefined ? [...lines] : lines.filter((l) => !used.has(l));
  const own = players[name];
  const generalLines = fresh(own?.general ?? []);
  const situationLines =
    own !== undefined && situation !== "general" && situation in own
      ? fresh((own[situation as keyof PlayerLines] ?? []) as string[])
      : [];
  // Situation lines are the good stuff (Paul's pistol line only
  // fits a round win), so they must not drown in the general
  // pool: when both exist, pick a situation line 75% of the time.
  const ownLines =
    situationLines.length > 0 &&
    (generalLines.length === 0 || chance(0.75))
      ? situationLines
      : [...generalLines, ...situationLines];
  // Developed virtuals (everyone above the bottom tier) never
  // pull from the common list: custom lines or silence.
  const developed = (talkRates[name] ?? 1) > 0.5;
  const sharedLines = developed ? [] : fresh(pools[situation]);
  let chosen: string | undefined;
  if (name === "Pope Leo XIV" && chance(0.2)) {
    const facts = fresh(popeFacts);
    if (facts.length > 0) {
      chosen = pick(facts);
    }
  }
  if (!developed && chosen === undefined && situation === "loseRound" && chance(0.08)) {
    const rare = fresh(rareLoseRound);
    if (rare.length > 0) {
      chosen = pick(rare);
    }
  }
  if (!developed && chosen === undefined && situation === "winRound" && chance(0.08)) {
    const rare = fresh(rareWinRound);
    if (rare.length > 0) {
      chosen = pick(rare);
    }
  }
  if (chosen === undefined) {
    // Prefer their own lines 80% of the time; if the preferred
    // side has nothing fresh left, fall back to the other side
    // rather than repeating a retired line.
    const preferOwn = ownLines.length > 0 && chance(0.8);
    if (preferOwn || sharedLines.length === 0) {
      chosen = ownLines.length > 0 ? pick(ownLines) : undefined;
    } else {
      chosen = pick(sharedLines);
    }
  }
  if (chosen === undefined) {
    // Everything fitting is retired; say nothing rather than repeat.
    return "";
  }
  retire(scope, used, chosen);
  return chosen;
};

/**
 * Response triggers: when `speaker` says a line for `situation`,
 * `responder` may fire back with one of `lines` a few seconds
 * later (see AiAct.reactionTimeouts). One entry per pair; the
 * line is exclusive to the trigger and never enters the normal
 * pools. Christopher, 2026-12-17: Bruce only says this in
 * response to Gene talking after losing a round.
 */
export interface Reaction {
  speaker: string;
  situation: Situation;
  /** When set, only this exact spoken line triggers the response. */
  spoken?: string;
  /** One responder, or several candidates of whom one answers. */
  responder: string | string[];
  lines: string[];
  /**
   * Probability the responder speaks when triggered; absent
   * means always. A failed roll does not burn the line, so a
   * later trigger in the same game can still fire it (once —
   * spoken lines retire for the game).
   */
  chance?: number;
  /**
   * Only fire when the speaker actually said a line for the
   * situation (Christopher, 2026-12-27, Bruce on a Nikki win:
   * the reaction answers Nikki speaking, not just Nikki winning).
   */
  requiresSpeakerLine?: boolean;
}

export const reactions: Reaction[] = [
  {
    speaker: "Gene Simmons",
    situation: "loseRound",
    responder: "Bruce Kulick",
    lines: [
      "Seeing Gene in that state actually scarred me in my own special way!",
    ],
  },
  {
    // Christopher, 2026-12-21: when Paul sets it up, whichever of
    // Gene or Bruce is at the table finishes it.
    speaker: "Paul Stanley",
    situation: "winRound",
    spoken: "Honey, that ain’t no pistol that’s my…",
    responder: ["Gene Simmons", "Bruce Kulick"],
    lines: ["LOVE GUN!"],
  },
  {
    // Christopher, 2026-12-27: only when Paul says this exact
    // line, and only if the Pope is at the table.
    speaker: "Paul Stanley",
    situation: "general",
    spoken:
      "I don’t remember who was the last pope, but there was a pope who we never got to see. He became the pope, and a day or two later, the pope died.",
    responder: "Pope Leo XIV",
    lines: [
      "Ahh, yes my [Star]child. You’re thinking of Pope John Paul I. His papacy lasted only 33 days in 1978.",
    ],
  },
  {
    // Christopher, 2026-12-27: Bruce occasionally celebrates a
    // Gene round win, at most once per game.
    speaker: "Gene Simmons",
    situation: "winRound",
    responder: "Bruce Kulick",
    lines: ["He’s got his brain back!"],
    chance: 0.35,
  },
  {
    // Christopher, 2026-12-27: same logic, Paul on a Gene win.
    speaker: "Gene Simmons",
    situation: "winRound",
    responder: "Paul Stanley",
    lines: [
      "Anything he does has his name written all over it, and it’s heavy duty stuff.",
    ],
    chance: 0.35,
  },
  {
    // Christopher, 2026-12-27: Bruce on a Nikki Sixx round win.
    // *The Dirt* is Nikki's book; asterisks render italic in chat.
    speaker: "Nikki Sixx",
    situation: "winRound",
    responder: "Bruce Kulick",
    lines: [
      "I could never write a book like *The Dirt* because I’m not a recovering heroin addict or an alcoholic who killed somebody in his car.",
    ],
    chance: 0.35,
    requiresSpeakerLine: true,
  },
];

/**
 * Response to `speaker` talking in `situation`: always fires
 * when a trigger matches. Returns the responder and a fresh
 * line, reserving that line for this game; undefined when no
 * trigger matches or every response line is already retired.
 * Presence of the responder is the caller's check.
 */
/** Fresh line for one trigger, reserving it for this game. */
export const reactionText = (
  trigger: Reaction,
  scope?: LineScope,
): string | undefined => {
  const used = usedSet(scope);
  const fresh =
    used === undefined
      ? trigger.lines
      : trigger.lines.filter((l) => !used.has(l));
  if (fresh.length === 0) {
    return undefined;
  }
  const text = pick(fresh);
  retire(scope, used, text);
  return text;
};

/**
 * Exact-line trigger for a line just spoken, whatever situation
 * it surfaced in (a general line can come out as ambient chat,
 * an address reply, or a situation fallback). Fired at speak
 * time by the caller, so a suppressed line triggers nothing.
 */
export const exactReactionFor = (
  speaker: string,
  spoken: string,
  scope?: LineScope,
): { responder: string | string[]; text: string } | undefined => {
  const trigger = reactions.find(
    (r) => r.speaker === speaker && r.spoken === spoken,
  );
  if (trigger === undefined) {
    return undefined;
  }
  const text = reactionText(trigger, scope);
  return text === undefined
    ? undefined
    : { responder: trigger.responder, text };
};

/**
 * How chatty each virtual player is, as a multiplier on the base
 * probability of speaking. Tiers are set by line count
 * (Christopher, 2026-12-26):
 * - Deity tier, 1.25x: Pope Leo XIV alone - he has all of
 *   scripture and two hundred pope facts to get through.
 * - Top tier, 1.0x: developed players with 30+ lines.
 * - Mid tier, 0.75x: developing players with 10-29 lines.
 * - Bottom tier, 0.5x: undeveloped players with under 10 lines.
 *   They are the only ones who may pull from the common pools;
 *   everyone else says only their own lines, or nothing.
 * Re-tier a player when their line count crosses a boundary.
 */
const talkRates: { [name: string]: number } = {
  // Deity tier: 1.25x, reserved for the Pope.
  "Pope Leo XIV": 1.25,
  // Top tier (30+ lines, developed): 1.0x.
  "Dave Mustaine": 1.0,
  "Paul Stanley": 1.0,
  Ozzy: 1.0,
  "Herb Bread": 1.0,
  "Gene Simmons": 1.0,
  // Mid tier (10-29 lines, developing): 0.75x.
  "Nikki Sixx": 0.75,
  "Verdine White": 0.75,
  "Tito Blackwell": 0.75,
  "Paul Anka": 0.75,
  Pitbull: 0.75,
  "Josh Todd": 0.75,
  "Jack Noseworthy": 0.75,
  "Bruce Kulick": 0.75,
  "Diminutive Andrew": 0.75,
  "The Big Thropper": 0.75,
  // Bottom tier (under 10 lines, undeveloped): 0.5x.
  "Tom Jones": 0.5,
  Gerardo: 0.5,
  "Barry White": 0.5,
  "Dickie Poncho": 0.5,
  "Lou Rawls": 0.5,
  "George Michael": 0.5,
  "Mr. Rake Da Leaves": 0.5,
  Tooj: 0.5,
  "Nicardo Joñez": 0.5,
  "Retard In Boy’s Room": 0.5,
};

/** A virtual player's chat-rate multiplier (1.0 unless tiered). */
export const talkRate = (name: string): number => talkRates[name] ?? 1;

/** Roll a probability for a named virtual player. */
export const chanceFor = (name: string, probability: number): boolean =>
  chance(Math.min(0.9, probability * (talkRates[name] ?? 1)));

/** Roll a probability, e.g. chance(0.35) is true 35% of the time. */
export const chance = (probability: number): boolean =>
  Math.random() < probability;

/**
 * Content snapshot for seeding the content database. The game
 * itself still reads the constants above; this only exposes them.
 */
export const contentSnapshot = () => ({
  players,
  pools,
  rareLoseRound,
  rareWinRound,
  reactions,
  talkRates,
});
