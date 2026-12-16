import type { BirdId } from "./birds";

// Names, personalities and short "barks" for the wild Dhaka birds. Pure data, no three.js,
// so the flock can pick a line at event time without building strings every frame.

export type BirdPersonality = "cheeky" | "grumpy" | "shy" | "showoff" | "sleepy" | "gossip";

export const BIRD_PERSONALITIES: BirdPersonality[] = ["cheeky", "grumpy", "shy", "showoff", "sleepy", "gossip"];

export type BarkTrigger =
  | "buzzed"
  | "flushed"
  | "tagAlong"
  | "chase"
  | "call_gather"
  | "call_soar"
  | "call_share"
  | "call_play"
  | "call_roost"
  | "raceStart"
  | "raceWin"
  | "raceLose"
  | "heroWin"
  | "thermal"
  | "found_food"
  | "found_twigs"
  | "found_shinies"
  | "idle"
  | "night"
  | "rain"
  | "kiteHero"
  | "vigBicker"
  | "vigBickerReply"
  | "vigLoop"
  | "vigPair";

/** [English, Bengali] */
export type VoiceLine = readonly [string, string];

/** Stable per-species nicknames, picked by the bird's slot. */
export const BIRD_NICKNAMES: Record<BirdId, VoiceLine[]> = {
  crow: [["Kalu", "কালু"], ["Bhombol", "ভোম্বল"], ["Gobu", "গবু"], ["Kanai", "কানাই"], ["Potla", "পটলা"], ["Habu", "হাবু"]],
  tiya: [["Mithu", "মিঠু"], ["Sabuj", "সবুজ"], ["Chumki", "চুমকি"], ["Lali", "লালি"], ["Totai", "টোটাই"], ["Rinku", "রিংকু"]],
  chil: [["Badshah", "বাদশা"], ["Rustom", "রুস্তম"], ["Dadu", "দাদু"], ["Sardar", "সর্দার"]],
  shalik: [["Shalu", "শালু"], ["Chhotu", "ছোটু"], ["Tunu", "টুনু"], ["Mona", "মনা"], ["Paltu", "পল্টু"]],
  machhranga: [["Neel", "নীল"], ["Jhilik", "ঝিলিক"], ["Raja", "রাজা"]],
  doel: [["Shiri", "শিরি"], ["Moni", "মণি"], ["Sur", "সুর"], ["Pori", "পরী"]],
};

type LinePool = { any: VoiceLine[] } & Partial<Record<BirdPersonality, VoiceLine[]>>;

// Each trigger has a shared pool plus a few personality-specific lines that win most of the time.
// Placeholders: {name} = the other bird, {place} = a landmark.
export const BARK_LINES: Record<BarkTrigger, LinePool> = {
  buzzed: {
    any: [["Oi! Watch the wings!", "ওই! ডানা সামলে!"], ["Whoa, close one!", "উফ, অল্পের জন্য!"], ["Hey! Indicator, please!", "আরে! সিগন্যাল দিয়ে যাও!"]],
    grumpy: [["Road hog of the sky!", "আকাশের বাস ড্রাইভার নাকি!"], ["Some of us live here!", "এটা আমাদেরও পাড়া, ভাই!"], ["Do that again. I dare you.", "আরেকবার করে দেখো তো!"]],
    shy: [["Eek! Sorry, sorry!", "ইশ! মাফ করো, মাফ করো!"]],
    cheeky: [["Missed me! Too slow!", "ধরতে পারলে না! হা হা!"]],
    showoff: [["Nice. Not as nice as me.", "ভালোই, তবে আমার মতো না।"]],
  },
  flushed: {
    any: [["Everybody up!", "সবাই ওড়ো!"], ["My nap! Gone!", "আমার ঘুমটা মাটি!"], ["Scramble!", "পালাও, পালাও!"]],
    sleepy: [["Five more minutes…", "আর পাঁচটা মিনিট…"]],
    grumpy: [["I had that roof warm!", "ছাদটা সবে গরম করেছিলাম!"]],
    gossip: [["Did you SEE that?!", "দেখলে কাণ্ডটা?!"]],
  },
  tagAlong: {
    any: [["Mind if I tag along?", "সাথে একটু উড়ি?"], ["Going my way?", "এদিকেই যাচ্ছ নাকি?"], ["Room on your wing?", "ডানার পাশে জায়গা হবে?"]],
    showoff: [["Try to keep up with ME.", "পারলে আমার সাথে তাল রাখো।"]],
    gossip: [["Wait, I've got news!", "দাঁড়াও, একটা খবর আছে!"]],
    cheeky: [["Free ride? Don't mind if I do!", "ফ্রি সফর? চলো তাহলে!"]],
    shy: [["Um… can I fly here?", "এই… এখানে উড়ি একটু?"]],
  },
  chase: {
    any: [["Race you!", "চলো পাল্লা দিই!"], ["Wheee! Faster!", "ইয়াহু! আরও জোরে!"], ["Wait for me!", "দাঁড়াও, আমিও আসছি!"]],
    showoff: [["Is that your top speed?", "এটাই তোমার সর্বোচ্চ?"]],
    cheeky: [["Catch me if you can!", "পারলে ধরো দেখি!"]],
  },
  call_gather: {
    any: [["On your wing!", "এই তো, পাশে আছি!"], ["Coming, coming!", "আসছি, আসছি!"], ["Form up, everyone!", "সবাই সারি বাঁধো!"]],
    grumpy: [["Fine. Lead, then.", "ঠিক আছে, আগে আগে চলো।"]],
    showoff: [["Best spot's mine!", "সেরা জায়গাটা আমার!"]],
    sleepy: [["Okay… if we glide slow…", "আচ্ছা… আস্তে উড়লে আসছি…"]],
  },
  call_soar: {
    any: [["Warm air! Up we go!", "গরম হাওয়া! চলো ওপরে!"], ["Feel that lift?", "টের পাচ্ছ হাওয়াটা?"], ["Spiral up, spiral up!", "ঘুরে ঘুরে ওপরে!"]],
    sleepy: [["No flapping? Perfect.", "ডানা ঝাপটাতে হবে না? দারুণ।"]],
    showoff: [["Watch me hit the clouds!", "দেখো, মেঘ ছুঁয়ে আসছি!"]],
  },
  call_share: {
    any: [["Snacks? I'm in!", "খাবার? আমি আছি!"], ["You're too kind!", "তুমি বড্ড ভালো!"], ["Sharing is caring!", "ভাগ করে খাওয়াই আসল!"]],
    gossip: [["Wait till the others hear!", "সবাইকে বলতে হবে এটা!"]],
    grumpy: [["Hmph. Thanks, I suppose.", "হুঁহ। আচ্ছা, ধন্যবাদ।"]],
  },
  call_play: {
    any: [["A race? You're on!", "পাল্লা? চলো তাহলে!"], ["Last one there's a pigeon!", "শেষে যে পৌঁছাবে সে কবুতর!"], ["Let's go, let's go!", "চলো চলো চলো!"]],
    showoff: [["You'll be eating my feathers!", "আমার পালকের ধুলো খাবে!"]],
    sleepy: [["A race? Now? Ugh.", "এখন দৌড়? উফ।"]],
  },
  call_roost: {
    any: [["A rest? Yes please.", "একটু জিরোই? চলো।"], ["Roof break!", "ছাদে একটু বসি!"], ["Good idea, boss.", "ভালো বলেছ, ওস্তাদ।"]],
    sleepy: [["Finally. Bedtime.", "অবশেষে! ঘুমের সময়।"]],
    showoff: [["Rest? I'm not even tired.", "বিশ্রাম? আমি তো ক্লান্তই না।"]],
  },
  raceStart: {
    any: [["See you at {place}!", "{place}-এ দেখা হবে!"], ["Ready… GO!", "রেডি… যাও!"], ["To {place}! Go go go!", "{place}! চলো চলো!"]],
    showoff: [["I'll wait for you at {place}.", "{place}-এ তোমার অপেক্ষায় থাকব।"]],
    cheeky: [["Bet you lose to a pigeon!", "বাজি, কবুতরও হারাবে তোমায়!"]],
  },
  raceWin: {
    any: [["Ha! Beat you!", "হা! হারিয়ে দিলাম!"], ["Too easy!", "এ তো জলভাত!"], ["Winner, winner!", "জিতে গেছি, জিতে গেছি!"]],
    showoff: [["Was there ever any doubt?", "সন্দেহ ছিল নাকি কোনো?"]],
    shy: [["Oh! I… won?", "ওমা! আমি… জিতলাম?"]],
  },
  raceLose: {
    any: [["Rematch. Now.", "আবার হবে। এখনই।"], ["You cheated. Somehow.", "নিশ্চয়ই চালাকি করেছ।"], ["Wind was against me!", "হাওয়া উল্টো ছিল!"]],
    grumpy: [["I let you win.", "ইচ্ছে করে জিততে দিলাম।"]],
    sleepy: [["I was resting my eyes.", "চোখটা একটু বুজেছিলাম শুধু।"]],
  },
  heroWin: {
    any: [["Nice flying!", "দারুণ উড়লে!"], ["Okay, you're fast.", "মানতেই হবে, তুমি জোরে।"], ["Champion of {place}!", "{place}-এর চ্যাম্পিয়ন!"]],
    gossip: [["Everyone will hear of this!", "সারা পাড়া জানবে এটা!"]],
    shy: [["W-well done!", "খু-খুব ভালো!"]],
  },
  thermal: {
    any: [["Wheee, free elevator!", "আহা, বিনা পয়সার লিফট!"], ["Round and round!", "ঘুরছি তো ঘুরছিই!"], ["Look how small the city is!", "শহরটা কত ছোট লাগছে!"]],
    sleepy: [["I could nap up here.", "এখানে একটা ঘুম দেওয়া যায়।"]],
    showoff: [["Higher than you!", "তোমার চেয়ে ওপরে!"]],
  },
  found_food: {
    any: [["Ooh, a fig!", "আরে, একটা ডুমুর!"], ["Snack time!", "নাশতার সময়!"], ["Found lunch!", "দুপুরের খাবার পেলাম!"]],
    gossip: [["Fresh jhalmuri crumbs!", "টাটকা ঝালমুড়ির গুঁড়ো!"]],
  },
  found_twigs: {
    any: [["Perfect twig!", "একদম ঠিকঠাক কাঠি!"], ["For the nest!", "বাসার জন্য!"], ["This one's sturdy.", "এটা বেশ মজবুত।"]],
    grumpy: [["Who keeps moving the twigs?", "কাঠিগুলো কে সরায় বারবার?"]],
  },
  found_shinies: {
    any: [["Shiny!", "চকচকে!"], ["Ooh, a bottle cap!", "আরে, একটা বোতলের ছিপি!"], ["Mine now!", "এখন থেকে আমার!"]],
    cheeky: [["Finders keepers!", "যে পায় সে-ই রাখে!"]],
  },
  idle: {
    any: [["Nice day for it.", "আজ উড়ার জন্য দারুণ দিন।"], ["Traffic's bad down there.", "নিচে কী জ্যাম রে বাবা!"], ["Smell that biryani?", "বিরিয়ানির গন্ধ পাচ্ছ?"]],
    gossip: [["Heard the kites are moving?", "শুনলাম চিলেরা বাসা বদলাচ্ছে?"], ["Kalu owes me a shiny.", "কালু আমার একটা ছিপি পায়।"], ["Did you hear about the pigeons?", "কবুতরদের কাণ্ড শুনেছ?"]],
    grumpy: [["Too many rickshaw horns.", "রিকশার হর্নে কান ঝালাপালা।"]],
    sleepy: [["Is it nap time yet?", "ঘুমের সময় হয়নি এখনো?"]],
    showoff: [["Notice my glossy feathers?", "আমার পালকের চমকটা দেখেছ?"]],
  },
  night: {
    any: [["Who's flying this late?", "এত রাতে কে উড়ছে?"], ["Can't see a thing!", "কিচ্ছু দেখা যায় না!"], ["Streetlights are too bright.", "রাস্তার আলোয় চোখ ধাঁধায়।"]],
    sleepy: [["Shouldn't we be asleep?", "আমাদের তো ঘুমানোর কথা!"]],
  },
  rain: {
    any: [["Ugh, wet feathers!", "উফ, পালক ভিজে গেল!"], ["Rain again?!", "আবার বৃষ্টি?!"], ["Who forgot the umbrella?", "ছাতা কে আনতে ভুলল?"]],
    grumpy: [["Monsoon. Every. Year.", "প্রতি বছর এই বর্ষা!"]],
  },
  kiteHero: {
    any: [["A kite! Mob it!", "চিল! ঘিরে ধরো!"], ["Hey big wings, catch us!", "ও বড় ডানা, ধরো দেখি!"], ["Not scared of you!", "তোমায় ভয় পাই না!"]],
    cheeky: [["Tag, you're it!", "ছুঁয়ে দিলাম, এবার তুমি!"]],
    shy: [["Is… is that a kite?", "ও… ওটা চিল নাকি?"]],
  },
  vigBicker: {
    any: [["Mine! I saw it first!", "আমার! আমি আগে দেখেছি!"], ["Back off, {name}!", "সরো তো, {name}!"], ["Not sharing, {name}!", "ভাগ দেব না, {name}!"]],
    cheeky: [["Can't catch me, {name}!", "ধরতে পারবে না, {name}!"]],
  },
  vigBickerReply: {
    any: [["Give it back, {name}!", "ফেরত দাও, {name}!"], ["Thief! Stop!", "চোর! থামো!"], ["That's MY bottle cap!", "ওটা আমার ছিপি!"]],
    grumpy: [["I'm telling your mother, {name}!", "তোমার মাকে বলে দেব, {name}!"]],
  },
  vigLoop: {
    any: [["Watch this!", "এটা দেখো!"], ["Loop-de-loop!", "ডিগবাজি!"], ["Ta-da!", "তা-দা!"]],
    showoff: [["Applause welcome.", "হাততালি দিতে পারো।"]],
  },
  vigPair: {
    any: [["Come on, {name}, let's go!", "চলো {name}, যাই!"], ["{name}, follow me!", "{name}, পেছন পেছন এসো!"], ["Race you home, {name}!", "বাড়ি পর্যন্ত পাল্লা, {name}!"]],
    gossip: [["{name}, you won't believe it…", "{name}, শুনলে বিশ্বাস করবে না…"]],
  },
};

/** Picks a line for a personality, preferring its own pool most of the time. */
export function pickBarkLine(trigger: BarkTrigger, personality: BirdPersonality, roll: number): VoiceLine {
  const pool = BARK_LINES[trigger];
  const own = pool[personality];
  const source = own && own.length > 0 && roll < 0.6 ? own : pool.any;
  const index = Math.min(source.length - 1, Math.floor(((roll * 7.31) % 1) * source.length));
  return source[index];
}
