"use strict";
/* Games tab: an old-school iTunes "Cover Flow" shelf. Click a cover to bring it to the front, click the front cover to flip it over
   (the back lists the battlefields like a track listing). Under it: Play, the liner-note story, how to play, rules, units and controls.
   To add a game, add an object to GAMES below (cover = 1000x1000 image in www/games/). The game itself runs as its own
   server (Iron Crusade: port 8090, systemd user service "ironcrusade"); the Play button opens it in a new tab. */
const GN = (o) => Object.assign({ artist: "A HomeDrop Original", year: 2026, port: 8091, path: "?game=" + o.id, cover: "games/" + o.id + "-cover.jpg", joinText: "Everyone joins at " }, o);
const GAMES = [
  {
    id: "ironcrusade", title: "Iron Crusade", artist: "A HomeDrop Original", year: 2026, genre: "Real-time strategy", players: "2 to 10 players",
    port: 8090, cover: "games/ironcrusade-cover.jpg",
    blurb: "Build a base, harvest glowing crystals and crush your family in a storm. Up to ten commanders, computer opponents, thunderstorms.",
    tracks: [
      ["Ashen Badlands", "Dust, ruins and falling ash"],
      ["Crimson Canyons", "Mesas, cliffs and high ground"],
      ["Frostfang Tundra", "Frozen lakes and pine forests"],
      ["Verdant Mire", "Bogs, fungus and fog"],
    ],
    story: [
      "On the dead world of Kharn-Veth the ash never stops falling and the ground bleeds Promethium, a crystal that remembers lightning. Whoever holds it holds the storms.",
      "The Solar Crusade came first: iron-clad zealots in gold and black, carrying cannons older than their language and a certainty that the crystal was meant for them. They found the Gorehide Horde already there. The Horde had been mining Promethium for a thousand years, mostly by hitting things until it fell out.",
      "Neither side planned for company. One by one the other warlords arrived, drawn by the glow and by a rumour that the signal is strongest at suppertime. Now up to ten commanders share one valley, one sky and one very angry planet. The thunder is not weather. It is Kharn-Veth, complaining.",
      "Build your base. Feed the Haulers. Pick your Commander. And when the lightning starts, keep your head down and your Citadel up."
    ],
    how: [
      { h: "Before you start", ul: [
        "Everyone needs a browser on the home network. Press Play: the game opens in a new tab. Other players type the address shown under the Play button.",
        "Type a commander name and enter the war room. The first person in is the host. Players who arrive later take the next open seat (up to 10).",
        "The host picks the battlefield, can add computer players (easy, normal or hard) and sets teams. Give everybody their own team for a free-for-all, or share a team to fight the computers together.",
        "Each player picks a faction, a Commander and a base doctrine, then the host presses START BATTLE. More players means a bigger battlefield, so there is room for everyone."] },
      { h: "Your first five minutes", ul: [
        "You start with a Citadel (Warcamp for the Horde), some Haulers, a Commander and 2200 Requisition. Haulers drive to the glowing crystals on their own and bring the Promethium home.",
        "Build a Refinery next to the crystals to shorten the trips, and a Barracks for soldiers. Click a structure in the right-hand panel, wait for it to finish, click it again, then click the map near your base to place it.",
        "Build a War Forge for vehicles. Keep your Haulers alive: no crystals, no army.",
        "Train a few soldiers and a tank or two, select them, and right-click an enemy to attack. Scout with a fast unit before you commit, because you only see what your units see.",
        "Keep spending. Idle Requisition wins nothing."] },
      { h: "Winning", ul: [
        "Destroy every structure an enemy player owns and they are out. Walls do not count. The last team standing wins.",
        "If you lose your Citadel you are not out until your last building falls, so rebuild and fight on.",
        "The host can end the battle from the menu (Esc)."] },
    ],
    rules: [
      { h: "Economy", ul: [
        "Requisition is the only currency. Haulers collect Promethium from crystal fields and drop it at the Citadel or a Refinery.",
        "Crystals regrow. Ten seconds after the last Hauler leaves, a mined-out crystal starts growing back and shows again once it has 60. You cannot build on a crystal tile.",
        "Doctrines change your start: Bastion (+30% structure health, two free turrets), Industry (+20% income, structures cost 10% less, an extra Hauler), Vanguard (units train 25% faster, four extra infantry)."] },
      { h: "Building", ul: [
        "You can only build within 7 tiles of your own buildings. Upgrading the Citadel (three tiers) widens that circle, adds health and unlocks heavier gear.",
        "Barracks (300) makes infantry and unlocks the Forge (700), Turrets (350) and Walls (50). The Forge unlocks the Reliquary (1500), which unlocks the giant walker and the superweapon.",
        "Turrets upgrade to level 2 and 3. Select one to upgrade it. Walls are cheap, so place many."] },
      { h: "Combat", ul: [
        "Weapons have a type, and armour has a class. Bullets chew infantry but barely scratch vehicles. Rockets and shells hurt vehicles. Flamers melt infantry. Artillery and lances are best against buildings.",
        "High ground is a real advantage: units on a hill see further and hit harder. Cliffs and water pools block movement.",
        "Fog of war hides everything your units cannot currently see. Ground you have explored stays on the map but shows no enemies.",
        "Units earn rank from kills (Veteran, Elite, Heroic). You can also buy Veteran and Elite with Requisition (U). Each rank gives +20% damage and +25% health."] },
      { h: "Upgrades", ul: [
        "Four research tracks, three levels each: Infantry weapons, Vehicle weapons, Infantry armour and Vehicle armour. Units change appearance as they improve.",
        "Weapon upgrades add damage and range. Armour upgrades cut damage taken by 10% per level."] },
      { h: "Commanders", ul: [
        "Each player has one Commander with an aura (it helps everyone nearby) and an ability on a cooldown (press F). If yours falls, summon them again at the Citadel (1200).",
        "Solar Crusade: Lord Marshal Aurelian (+20% allied damage, heals the army), Inquisitor Vael (+1.5 range, holy bolt), Castellan Brond (-20% damage taken, bulwark shield).",
        "Gorehide Horde: Warboss Gruk (faster and harder hitting, WAAAGH!), Mekboss Zogwart (repairs allies, seven-shell barrage), Warlock Nazdreg (-15% damage taken, green lightning)."] },
      { h: "Team types (factions)", ul: [
        "Seven to choose from in the lobby. A live preview shows each one. Solar Crusade and Gorehide Horde are the originals. The others reuse their machines in new colours, with their own names, commanders and a trait.",
        "Verdant Covenant: moss-armoured wardens. +12% health and +6% damage, units slowly regrow, a little slower.",
        "Porcelain Dynasty: lacquered blue-and-white automata. +12% weapon range and +8% damage, 8% less health, dearer.",
        "Crimson Horn Legion: horned knights in red plate. +12% damage and +5% speed, but buildings have 10% less health.",
        "Skyforge Syndicate: cream-and-red rocket engineers. Units train 15% faster, cost 5% less and hit 5% harder.",
        "Jade Tide Brood: teal sea-raiders. Slightly cheaper, quicker to train and faster, with 5% less health."] },
      { h: "Superweapon", ul: [
        "The Reliquary (Crusade) or Blood Totem (Horde) charges a superweapon: the Orbital Lance or Meteor Call. The first charge takes 100 seconds, then it recharges in 180. It drops nine blasts for 230 damage each.",
        "Everyone gets a warning when one is launched. Move your army."] },
      { h: "Weather and time", ul: [
        "Day turns to night every 14 minutes. Weather changes every two or three minutes: clear, rain, thunderstorm, ash storm, fog or snow, depending on the battlefield.",
        "Weather is for atmosphere and does not change the rules. In rain and thunderstorms lightning strikes and the thunder rolls in after it: the farther the strike, the longer you wait. Count the seconds."] },
      { h: "Players and teams", ul: [
        "2 to 4 players use the classic board with the bases in the corners. 5 to 6 players get a bigger board, and 7 to 10 get the biggest, with the bases spaced around a ring.",
        "Teams share vision. Computer players fill any seat."] },
    ],
    units: {
      cols: ["Unit (Crusade / Horde)", "Role", "Cost"],
      rows: [
        ["Promethium Hauler / Scrap Hauler", "Collects crystals. Protect these.", "700"],
        ["Legionary / Gorehide Grunt", "Cheap line infantry. Grunts fight up close.", "100 / 80"],
        ["Devastator / Rokkit Boy", "Rocket infantry. Strong against vehicles.", "280 / 230"],
        ["Crusader Tank / Battlewagon", "Main battle vehicle.", "650 / 560"],
        ["Basilisk Cannon / Mek Mortar", "Long-range artillery. Cannot hit close targets.", "750 / 680"],
        ["Vindicator Raider / Warbuggy", "Very fast scout and raider.", "380 / 330"],
        ["Purgator Flame Tank / Burna Trukk", "Flamethrower. Melts infantry.", "700 / 620"],
        ["Hunter Missile Carrier / Rokkit Wagon", "Long-range rockets.", "950 / 850"],
        ["Sovereign Siege Tank / Mega Battlewagon", "Heavy tank. Needs a tier 2 Citadel.", "1150 / 1000"],
        ["Colossus Walker / Stompa", "Giant walker. Needs the Reliquary or Blood Totem.", "1600 / 1500"],
        ["Commander", "Aura and ability (see Rules). One per player.", "1200"],
      ],
    },
    controls: [
      ["Left-click / drag", "Select. Double-click selects all of one type."],
      ["Right-click", "Move or attack. A right-drag pans the camera."],
      ["W A S D / arrows", "Scroll the map"], ["Q / E", "Rotate the view"], ["Mouse wheel", "Zoom"],
      ["A", "Attack-move (fight everything on the way)"], ["S", "Stop"],
      ["C / L / B", "Attack formation: circle, line or block. X turns it off."],
      ["F", "Commander ability"], ["H", "Jump to your Commander"], ["U", "Promote selected units"],
      ["Ctrl + 1..9 / 1..9", "Save a group / recall it"], ["Space", "Jump to your base"],
      ["Delete", "Sell a building"], ["M / N", "Mute sounds / music"], ["Esc", "Menu"],
    ],
  },

  /* ---- Game Night: party games for the whole family. They run from their own server (port 8091); everyone joins a room with a 4-letter code. ---- */
  GN({ id: "track", title: "80's Track & Field Hits", path: "tv.html", joinText: "Phones join with the code from the TV at ", genre: "Arcade sports · TV + phones", players: "1 to 8 players", ages: "Ages 6+", suits: ["Energetic mashers", "Competitive types", "TV party crowd"],
    blurb: "Put the stadium on the TV and use your phone as a gamepad. Mash LEFT and RIGHT to run, and time your jump, throw or release. Neon, sunsets and a synth soundtrack.",
    tracks: [["100m Dash", "Pure rhythm: alternate your feet"], ["400m Dash", "Pace yourself: stamina matters"], ["4x100m Relay", "Teams of two, pass the baton"], ["Long Jump", "Sprint, jump, then lock the angle"], ["110m Hurdles", "Keep the beat, jump the hurdles"], ["Javelin · Hammer · High Jump", "Throw, spin and clear the bar"]],
    story: ["It is the summer of 1986 and the Neon Dome is packed. The scoreboard flickers pink and blue, the crowd is chanting, and somebody has parked a hot-air balloon on the infield. The athletes: you, your family, and a few computer rivals with very good headbands.", "No equipment is required except two thumbs. The only thing that matters is rhythm: left, right, left, right, faster than anyone else, without tripping over your own feet."],
    how: [{ h: "Set up", ul: ["Open this page on the TV (or any big screen): press Play and the TV shows a room code and a QR code. A laptop works too.", "Everyone opens the Game Night address on their phone, or scans the QR code, types a name and joins with the code. The first person in is the host.", "The host picks 3, 6 or all 8 events and how good the computer athletes are, adds computer athletes to fill empty lanes (you can even play solo), and presses Start. Turn your phone sideways for the best grip."] }, { h: "Running", ul: ["Alternate the LEFT and RIGHT foot buttons as fast and as evenly as you can. Your speed depends on your rhythm: a steady, quick beat is fastest. Tapping the same foot twice makes you stumble, and tapping before the starting gun is a false start.", "The foot you should tap next is outlined in yellow on your phone."] }, { h: "Who suits it", ul: ["Anyone with thumbs: kids love the button-mashing, grown-ups love the competition. It works for one player against computer athletes or a whole family at once."] }],
    rules: [{ h: "The events", ul: ["100m Dash: fastest time wins. You see the race from behind the pack, like the classic arcade game.", "400m Dash: a long race, so watch your STAMINA bar. Sprinting drains it and when it runs out you slow right down. Hold a steady rhythm and save a kick for the end.", "4x100m Relay: teams of two take turns, 100m each. Tap PASS in the exchange zone to hand over the baton cleanly (a missed hand-off drops it). Your partner can tap LEFT and RIGHT while they wait to take the baton at speed.", "Long Jump: sprint, tap JUMP before the board (a foul if you cross it), then tap LOCK when the angle needle is in the green. Three attempts. Best jump counts.", "110m Hurdles: keep running and tap JUMP just before each hurdle. Hit one and you slow down.", "Javelin: build up speed, tap THROW at the line, then LOCK the angle. Three attempts.", "Hammer Throw: alternate LEFT and RIGHT to spin faster, then tap RELEASE when the hammer points into the green sector on the TV. Release outside it and it is a foul. Three attempts.", "High Jump: sprint, tap JUMP in the take-off zone. Clear the bar and it goes up. Three misses and you are out."] }, { h: "Scoring", ul: ["Each event gives points for your finishing place (relay teammates share the points): 10, 8, 6, 5, 4, 3, 2, 1. Most points after the last event wins gold."] }, { h: "Soundtrack", ul: ["Seven original synthesizer tracks play live on the TV: a menu theme, driving tracks for the sprints and hurdles, an uplifting one for jumps, a heavy one for throws, a victory fanfare and a finale."] }],
    controls: [["LEFT / RIGHT", "Run: alternate feet as fast and evenly as you can"], ["JUMP / THROW / LOCK / RELEASE", "The big button that appears when you need it"], ["Flick your phone", "Optional: where the browser allows motion, a flick works as the big button (taps always work)"], ["F on the TV", "Full screen"]] }),
  GN({ id: "liars", title: "Liar's Dice", genre: "Bluffing · Game night", players: "2 to 8 players", ages: "Ages 10+", suits: ["Bluffers", "Strategists", "Game-night crowd"],
    blurb: "Shake your cup in secret and bid how many dice are on the table. Raise the bid or call the liar. Last player with a die wins.",
    tracks: [["Computer players", "Play it solo or fill empty seats"], ["Dice each", "3, 5 or 7 dice"], ["Drinks mode", "Off, sips or silly forfeits"], ["Seats", "2 to 8 players"]],
    story: ["In the back room of the Gilded Anchor, nobody has ever told the truth and everybody knows it. The only rule is that you may lie about the dice, but you may not be caught.", "Pull up a stool. Shake your cup. Keep a straight face."],
    how: [{ h: "Playing a round", ul: ["Everyone has a cup of dice that only they can see. Each round, the player whose turn it is bids how many dice of one face are on the whole table (for example: three fives).", "The next player must bid higher, or call LIAR.", "Higher means more dice, or the same number of a higher face. Ones are wild: they count as any number, unless the bid is on ones.", "When someone calls LIAR, every cup is revealed and counted."] }, { h: "Who suits it", ul: ["Bluffers and people who read faces, even over a screen. Strategists who like working out odds. A great opener for a relaxed game night."] }],
    rules: [{ h: "Losing a die", ul: ["If the real count is at least the bid, the bid was true and the caller loses a die. Otherwise the bidder loses one.", "The loser starts the next round. Lose all your dice and you are out. The last player standing wins."] }, { h: "Drinks mode (optional)", ul: ["Off by default. In Sips mode the person who loses a die takes a sip of whatever they like. In Silly forfeits mode they do a harmless dare instead. Water always counts, and anyone can stay on Off.", "Please drink responsibly."] }] }),
  GN({ id: "sketch", title: "Sketch It", genre: "Drawing · Party", players: "2 to 10 players", ages: "Ages 6+", suits: ["Creatives", "Silly people", "Big groups"],
    blurb: "One player draws a secret word on their phone, everyone else races to guess it. Fast guesses score big. Terrible drawings are encouraged.",
    tracks: [["Rounds", "1, 2 or 3 turns each"], ["Seconds", "45, 75 or 100 per drawing"], ["Hints", "Letters appear as time runs down"], ["Seats", "2 to 10 players"]],
    story: ["The Great Doodle Museum has one rule: no explaining. The curator will accept a cat, a castle or a deeply confusing blob, but only if someone, somewhere, can name it before the clock runs out.", "Pick up a pen. Your public awaits."],
    how: [{ h: "Playing", ul: ["Players take turns drawing. The drawer picks one of three words and draws it with their finger or mouse. No letters or numbers!", "Everyone else types guesses. The faster you guess, the more points you get, and the drawer scores for every correct guess.", "Letters are revealed as the time runs down. Close guesses get a nudge.", "After everyone has drawn, the highest score wins."] }, { h: "Who suits it", ul: ["Creative types and class clowns. Great for mixed ages, since a six-year-old and a grandparent can both draw a dog."] }],
    rules: [{ h: "Scoring", ul: ["A correct guess scores 40 to 200 points depending on how much time is left, with a bonus for the first guesser. The drawer earns 30 per guesser."] }, { h: "Drinks mode (optional)", ul: ["If nobody guesses the drawing, the drawer takes a sip (or does a forfeit). The fastest guesser gives out two sips. Off by default, water always counts, and please drink responsibly."] }] }),
  GN({ id: "likely", title: "Most Likely To", genre: "Voting · Icebreaker", players: "3 to 10 players", ages: "Ages 8+", suits: ["Social butterflies", "Storytellers", "New groups"],
    blurb: "A prompt appears. Everyone secretly votes for the person it fits best. Then the votes are revealed, and the arguing begins.",
    tracks: [["Rounds", "5, 8 or 12 prompts"], ["Prompts", "50 family-friendly prompts"], ["Voting", "Secret until all votes are in"], ["Drinks mode", "Off, sips or silly forfeits"]],
    story: ["The Town Gossip Council meets every Friday, and it has never once agreed. Who would win a hot-dog eating contest? Who would talk their way out of a speeding ticket? Who would adopt ten pets by Tuesday?", "Today, the council is you. Choose wisely, and be ready to be chosen."],
    how: [{ h: "Playing", ul: ["Each round shows a prompt like \"Most likely to fall asleep during a movie\". Everyone taps the player it suits best. You cannot vote for yourself.", "When everyone has voted, the votes are revealed. The player with the most votes wins the round and a crown.", "Voting with the crowd earns a point too, so it pays to read the room.", "The host presses Next to continue, or Skip if a prompt does not fit."] }, { h: "Who suits it", ul: ["Talkers, teasers and storytellers. A great icebreaker for people who do not know each other well. All prompts are gentle and family-friendly."] }],
    rules: [{ h: "Scoring", ul: ["The winner of a round scores 2 points and a crown. Everyone who voted for the winner scores 1."] }, { h: "Drinks mode (optional)", ul: ["In Sips mode the round winner takes a sip, and in Silly forfeits mode they do a harmless dare. Off by default. Water always counts, and please drink responsibly."] }] }),
  GN({ id: "trivia", title: "Trivia Showdown", genre: "Quiz · Party", players: "1 to 10 players", ages: "Ages 5+", suits: ["Quiz champions", "Competitive types", "Solo players"],
    blurb: "Everyone answers the same question at the same time on their own device. Pick kids, family or grown-ups level. Fast and right scores the most.",
    tracks: [["Levels", "Kids, family, grown-ups or mixed"], ["Categories", "Animals, science, geography, food, history, movies"], ["Rounds", "5, 10 or 15 questions"], ["Players", "Solo practice or up to 10"]],
    story: ["Welcome to the Showdown! The lights are bright, the buzzers are shiny and the host has made the questions up. Mostly. Some of them are even true.", "Whether you are five or ninety-five, there is a question here with your name on it."],
    how: [{ h: "Playing", ul: ["Each question has four answers and a countdown. Tap your answer before the time is up.", "Right answers score more the faster you are, and a streak of correct answers adds a bonus.", "After each question the right answer is shown and the host moves on."] }, { h: "Who suits it", ul: ["Quiz champions and know-it-alls, but the Kids level means younger players can win too. It works solo for practice."] }],
    rules: [{ h: "Levels", ul: ["Kids: easy questions. Family: a mix, mostly medium. Grown-ups: harder. Mixed: everything."] }, { h: "Scoring", ul: ["100 points for a right answer plus up to 100 for speed, and 10 per streak step (up to 50)."] }, { h: "Drinks mode (optional)", ul: ["Anyone who gets a question wrong can take a sip (or do a forfeit) if the group opts in. Off by default. Water always counts. Please drink responsibly."] }] }),
  GN({ id: "dots", title: "Dots & Boxes", genre: "Strategy · Classic", players: "2 to 4 players", ages: "Ages 5+", suits: ["Calm strategists", "Planners", "Younger players"],
    blurb: "The pencil-and-paper classic. Take turns joining dots. Close the fourth side of a box to claim it and go again.",
    tracks: [["Board size", "3x3 up to 6x6 boxes"], ["Computer players", "Fill empty seats"], ["Seats", "2 to 4 players"], ["Pace", "Calm and thoughtful"]],
    story: ["On a rainy afternoon, a bored schoolchild drew a grid of dots and changed the world of waiting rooms forever.", "No rush. Take your time. Just do not give your opponent the third side of a box."] ,
    how: [{ h: "Playing", ul: ["Take turns drawing one line between two neighbouring dots by tapping the dotted line.", "If your line closes a box, it becomes yours, and you take another turn.", "When every box is claimed, the player with the most boxes wins."] }, { h: "Who suits it", ul: ["Calm, thoughtful players and anyone who likes working out a few moves ahead. Easy to learn, with surprising depth."] }],
    rules: [{ h: "Tip", ul: ["Try not to draw the third side of any box: it hands your opponent a free box (and another turn)."] }] }),
  GN({ id: "connect4", title: "Connect Four", genre: "Head-to-head · Classic", players: "2 players", ages: "Ages 5+", suits: ["Kids vs grown-ups", "Quick games", "Tactical thinkers"],
    blurb: "Drop your discs and line up four in a row before your opponent does. Quick to learn, sneaky to master. Others can watch.",
    tracks: [["Computer player", "A clever opponent for solo play"], ["Rematch", "Starting player swaps each game"], ["Spectators", "Everyone else can watch"], ["Seats", "2 players"]],
    story: ["The Tall Board of Destiny has seven columns and six rows, and it has watched a great many arguments end with the words \"you cheated\".", "Nobody cheated. You just did not see the diagonal."],
    how: [{ h: "Playing", ul: ["Take turns tapping a column to drop a disc. Discs fall to the lowest free space.", "First to connect four of their discs in a row, up, across or diagonally, wins.", "Press Play again for a rematch. The player who goes first swaps each time."] }, { h: "Who suits it", ul: ["Kids and grown-ups on equal terms. Great for a quick game, and the computer opponent is good enough to keep everyone honest."] }],
    rules: [{ h: "Seats", ul: ["The first two players in the room play. Anyone else watches. Add a computer player in the lobby to play on your own."] }] }),
  { soon: true, title: "Next game", artist: "Shelf slot open" },
];

const GMS = { cur: 0, page: "story", flipped: false, online: null };
const gmHost = () => location.hostname || "localhost";
const gmUrl = (g) => location.protocol + "//" + gmHost() + ":" + g.port + "/" + (g.path || "");

function renderGames() {
  const root = $("#t-games");
  if (!root.dataset.built) { root.dataset.built = "1"; buildGames(root); }
  gmSet(GMS.cur, true);
  gmPing();
}

function buildGames(root) {
  const stage = el("div", {class: "cf", id: "cf", tabindex: "0", role: "listbox", "aria-label": "Games"});
  const track = el("div", {class: "cf-track", id: "cftrack"});
  GAMES.forEach((g, i) => {
    const front = g.soon
      ? el("div", {class: "face front ghost"}, el("b", {}, "?"), el("span", {}, "Slot open"))
      : el("img", {class: "face front", src: g.cover, alt: g.title + " album cover", draggable: "false"});
    const back = el("div", {class: "face back"});
    if (!g.soon) {
      back.append(el("h4", {}, g.title), el("p", {class: "bk-sub"}, g.artist + " · " + g.year));
      const ol = el("ol", {});
      g.tracks.forEach(([n, d]) => ol.append(el("li", {}, el("b", {}, n), el("span", {}, d))));
      back.append(ol, el("p", {class: "bk-foot"}, "Total time: until somebody's Citadel falls."));
    }
    const refl = g.soon ? el("div", {class: "refl ghost"}) : el("img", {class: "refl", src: g.cover, alt: "", "aria-hidden": "true", draggable: "false"});
    const card = el("div", {class: "cf-item", role: "option", onclick: () => gmClick(i)}, el("div", {class: "flip"}, front, back), refl);
    track.append(card);
  });
  stage.append(track, el("button", {class: "cf-nav prev", "aria-label": "Previous game", onclick: () => gmSet(GMS.cur - 1)}, "‹"), el("button", {class: "cf-nav next", "aria-label": "Next game", onclick: () => gmSet(GMS.cur + 1)}, "›"));
  const scrub = el("input", {type: "range", class: "cf-scrub", min: "0", max: String(GAMES.length - 1), value: "0", "aria-label": "Browse games", oninput: (e) => gmSet(+e.target.value)});
  stage.append(el("div", {class: "cf-bar"}, scrub));
  stage.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { gmSet(GMS.cur - 1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { gmSet(GMS.cur + 1); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === " ") { gmClick(GMS.cur); e.preventDefault(); }
  });
  let sx = null;
  stage.addEventListener("pointerdown", (e) => { sx = e.clientX; });
  stage.addEventListener("pointerup", (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 50) gmSet(GMS.cur + (e.clientX < sx ? 1 : -1)); sx = null; });

  const info = el("div", {class: "cf-info", id: "gminfo"});
  const tabs = el("div", {class: "gm-tabs", role: "tablist", id: "gmtabs"});
  const page = el("div", {class: "gm-page", id: "gmpage"});
  const qrPanel = el("div", {class: "card gm-qr"}, el("h3", {}, "Play on your phone"), el("div", {class: "gm-qrimg", id: "gmqr", "aria-label": "QR code for the Game Night menu"}), el("code", {id: "gmqrurl"}), el("p", {class: "gm-qrcap"}, "Scan with your phone camera to open the Game Night menu with every party game."), el("p", {class: "mute", id: "gmqrnote"}));
  root.append(stage, el("div", {class: "gm-row"}, el("div", {class: "card gm-card"}, info, tabs, page), qrPanel));
  gmQr();
  new ResizeObserver(() => gmLayout()).observe(stage);
}

function gmClick(i) {
  if (i !== GMS.cur) { gmSet(i); return; }
  if (GAMES[i].soon) return;
  GMS.flipped = !GMS.flipped; gmLayout();
}
function gmSet(i, force) {
  i = Math.max(0, Math.min(GAMES.length - 1, i));
  if (i !== GMS.cur || force) { if (i !== GMS.cur) GMS.flipped = false; GMS.cur = i; GMS.page = "story"; gmInfo(); gmPage(); }
  const s = $(".cf-scrub"); if (s) s.value = String(i);
  gmLayout();
}
function gmLayout() {
  const stage = $("#cf"); if (!stage) return;
  const w = stage.clientWidth, size = Math.max(150, Math.min(300, Math.min(w * 0.5, 300)));
  stage.style.setProperty("--s", size + "px");
  const gap = Math.max(34, Math.min(90, w * 0.09)), first = Math.max(size * 0.62, w * 0.2);
  [...$("#cftrack").children].forEach((c, i) => {
    const d = i - GMS.cur, a = Math.abs(d), s = Math.sign(d);
    const x = d === 0 ? 0 : s * (first + (a - 1) * gap), ry = d === 0 ? 0 : -s * 62, z = d === 0 ? 0 : -160 - a * 10;
    c.style.transform = "translateX(" + x + "px) translateZ(" + z + "px) rotateY(" + ry + "deg)";
    c.style.zIndex = String(50 - a);
    c.setAttribute("aria-selected", String(d === 0));
    c.classList.toggle("on", d === 0);
    c.querySelector(".flip").style.transform = d === 0 && GMS.flipped ? "rotateY(180deg)" : "rotateY(0)";
    c.classList.toggle("flipped", d === 0 && GMS.flipped);
  });
}
function gmInfo() {
  const g = GAMES[GMS.cur], box = $("#gminfo"); box.textContent = "";
  if (g.soon) {
    box.append(el("div", {class: "meta"}, el("h2", {}, "More games go here"), el("p", {class: "sub"}, "Ask Claude to add the next game to the shelf. Each one gets its own cover.")));
    return;
  }
  const play = el("a", {class: "play", href: gmUrl(g), target: "_blank", rel: "noopener"}, "▶ Play");
  const status = el("span", {class: "gm-status", id: "gmstatus"}, "Checking…");
  box.append(
    el("div", {class: "meta"}, el("h2", {}, g.title), el("p", {class: "sub"}, g.artist + " · " + g.genre + " · " + g.year), el("p", {class: "blurb"}, g.blurb), g.suits ? el("p", {class: "suits"}, ...g.suits.map(t => el("span", {class: "tag"}, t))) : el("span", {})),
    el("div", {class: "act"}, play, el("button", {class: "flipbtn", onclick: () => { GMS.flipped = !GMS.flipped; gmLayout(); }}, "Flip cover"),
      el("div", {class: "who"}, el("b", {}, g.players), el("span", {}, g.joinText || "Others join at "), el("code", {}, gmHost() + ":" + g.port), status)));
}
const GM_PAGES = [["story", "The Story"], ["how", "How to Play"], ["rules", "Rules"], ["units", "Units"], ["controls", "Controls"]];
const gmHas = (g, k) => k === "story" ? !!g.story : k === "how" ? !!g.how : k === "rules" ? !!g.rules : k === "units" ? !!g.units : !!g.controls;
function gmPage() {
  const g = GAMES[GMS.cur], tabs = $("#gmtabs"), page = $("#gmpage"); tabs.textContent = ""; page.textContent = "";
  tabs.hidden = page.hidden = !!g.soon; if (g.soon) return;
  GM_PAGES.filter(([k]) => gmHas(g, k)).forEach(([k, label]) => tabs.append(el("button", {role: "tab", "aria-selected": String(k === GMS.page), onclick: () => { GMS.page = k; gmPage(); }}, label)));
  const sections = (list) => list.forEach(s => { page.append(el("h3", {}, s.h)); const ul = el("ul", {}); s.ul.forEach(t => ul.append(el("li", {}, t))); page.append(ul); });
  if (GMS.page === "story") {
    page.append(el("h3", {}, "Liner notes"));
    g.story.forEach((p, i) => page.append(el("p", {class: i === 0 ? "lead" : ""}, p)));
  } else if (GMS.page === "how") sections(g.how);
  else if (GMS.page === "rules") sections(g.rules);
  else if (GMS.page === "units") {
    const t = el("table", {class: "gm-table"}), tr = el("tr", {}); g.units.cols.forEach(c => tr.append(el("th", {}, c))); t.append(el("thead", {}, tr));
    const tb = el("tbody", {}); g.units.rows.forEach(r => { const row = el("tr", {}); r.forEach(c => row.append(el("td", {}, c))); tb.append(row); }); t.append(tb);
    page.append(el("h3", {}, "Units"), el("div", {class: "gm-scroll"}, t), el("p", {class: "mute"}, "Costs are in Requisition. Where two numbers are shown, the first is the Crusade price and the second is the Horde price."));
  } else if (GMS.page === "controls") {
    const t = el("table", {class: "gm-table"}); const tb = el("tbody", {});
    g.controls.forEach(([k, d]) => tb.append(el("tr", {}, el("td", {}, el("kbd", {}, k)), el("td", {}, d)))); t.append(tb);
    page.append(el("h3", {}, "Controls"), el("div", {class: "gm-scroll"}, t));
  }
}
/* The QR code on the library page opens the Game Night menu (every party game) on a phone */
async function gmQr() {
  const img = $("#gmqr"), urlEl = $("#gmqrurl"), note = $("#gmqrnote"); if (!img) return;
  let host = gmHost();
  if (/^(localhost|127\.)/.test(host)) { try { const r = await fetch(location.protocol + "//localhost:8091/api/info", {cache: "no-store"}); const j = await r.json(); if (j.ips && j.ips[0]) host = j.ips[0]; else note.textContent = "Open HomeDrop by this computer's network address so other devices can reach it."; } catch { note.textContent = "The Game Night server is not running."; } }
  const url = location.protocol + "//" + host + ":8091/"; urlEl.textContent = url.replace(/^https?:\/\//, "");
  try {
    const q = qrcode(0, "M"); q.addData(url); q.make(); const n = q.getModuleCount(), cell = 4, m = 2, size = (n + m * 2) * cell; let d = "";
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) d += "M" + ((k + m) * cell) + " " + ((r + m) * cell) + "h" + cell + "v" + cell + "h-" + cell + "z";
    img.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + " " + size + '" shape-rendering="crispEdges"><rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>';   // built from numbers only
  } catch { note.textContent = "Could not draw the QR code."; }
}
async function gmPing() {
  const g = GAMES[GMS.cur]; if (g.soon) return;
  const set = (ok) => { const s = $("#gmstatus"); if (s) { s.textContent = ok ? "● Server online" : "○ Server not running"; s.className = "gm-status " + (ok ? "ok" : "off"); } };
  try { const c = new AbortController(), t = setTimeout(() => c.abort(), 2500); await fetch(gmUrl(g), {mode: "no-cors", cache: "no-store", signal: c.signal}); clearTimeout(t); set(true); } catch { set(false); }
}
