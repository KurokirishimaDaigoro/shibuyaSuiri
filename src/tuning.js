// 調整用の数値（ゲームバランスはここだけを触る）
export const T = {
  driving: { roadMin: .3, blockedSeconds: 3, cornerLookahead: 14, integrationHz: 120, maxSteps: 6 },
  // 試合の長さ（タイトル画面で選ぶ）：short＝7分半・封鎖速め、long＝これまでの10分・封鎖ゆっくり
  lengths: { short: { time: 450, closeFirst: 90, closeEvery: 75 }, long: { time: 600, closeFirst: 120, closeEvery: 100 } },
  match: { time: 450, closeFirst: 90, closeEvery: 75, closeWarn: 70, closedDps: 22, kuro: 4, total: 12, busEvery: 120, busWait: 25, suddenDeath: 30, guardR: 6, meetingCooldown: 45, meetingTime: 22, parity: 1 /* シロの人数がクロ×この値より少なくなるとクロの勝ち */ },
  hp: { human: 100, robot: 120, regenDelay: 6, regen: 4, healerRegen: 9 },
  weapons: {
    fist: { name: '素手', dmg: 22, range: 1.4, cd: .45, noise: 0 },
    knife: { name: 'ナイフ', dmg: 45, back: 999, range: 1.6, cd: .55, noise: 0 },
    /* グレネード（闇市）：dmg＝中心のダメージ（端で1/4）、r＝爆発の半径、range＝投げられる距離、fuse＝爆発までの秒数、dodge＝落ちたのが見えた AI が逃げる確率。chainR / carChainR＝グレネード・車の爆発から車が誘爆する距離、carR / carDmg＝車の爆発の半径とダメージ、chainDelay＝誘爆までの秒数（最小・最大）、maxWrecks＝残す残骸の数。hear＝爆発音が聞こえる距離、mapTime＝爆発の場所が全員の地図に出る秒数、react / goers＝見に行くシロの AI の範囲（m）と人数 */
    grenade: { name: 'グレネード', dmg: 160, r: 6, range: 22, speed: 16, grav: 14, fuse: 2, dodge: .5, cd: .9, chainR: 6, carChainR: 9, carR: 7, carDmg: 130, chainDelay: [.35, .9], maxWrecks: 14, hear: 450, mapTime: 12, react: 150, goers: 2 },
    gun: { name: '拳銃', dmg: 34, range: 90, cd: .2, mag: 12, reserve: 24, reload: 1.4, noise: 130, spread: .012 },
  },
  stealth: {
    sight: 30, sightNightRain: .7, fov: 1.05, crouchSight: .5, blendSight: .35, blendCrowd: 3, blendR: 6,
    witnessR: 35, heardShot: 130,
  },
  heat: { shotHeard: 1, shotSeen: 2, melee: 1, killSeen: 3, killCrowd: 2, selfDefense: 1, carjack: 1, robot: 3, bump: .3, evadeBase: 7, evadePerStar: 2.5, maxStars: 5 },
  /* 連行ロボ（会議で連行が決まった人を追う）：speed はプレイヤーの走り（6.8）より遅く、AIの走り（4.4）より速い。giveUp 秒見失うと逃げ切り */
  chase: { repath: 2.5, moved: 12, stale: 40, stuckT: 1.5, stuckR: 1.2, dodge: 1, dodgeTurn: 1.4 }, /* stuckT・stuckR＝この秒数でこれだけ進めなければ、壁に引っかかったとみなす dodge・dodgeTurn＝左右交互に向きをずらす時間（秒）と角度。 ロボが相手を追う道の引き直し。repath＝引き直すまでの最短（秒） moved＝相手がこれだけ動いたら引き直す（m） stale＝動いていなくても引き直す（秒） */
  arrest: { scale: 1.3, hp: 600, speed: 6.0, search: 3.6, sight: 40, grabR: 1.8, grabTime: 1.5, giveUp: 45, respawn: 45, spawn: [35, 55], kuroFlee: .85, shiroFlee: .4, voiceR: 60 /* voiceR＝連行ロボの音声がプレイヤーに聞こえる距離（m） */ },
  police: { droneSpeed: 14, droneH: 17, droneSight: 26, droneLose: .3, robotSpeed: 5.4, robotRange: 24, robotDmg: 8, robotCd: .55, robotSpread: .06 },
  /* ギャング（元の『山手線推理』から）：円山町のアジト（見張り＋ボス、奥に二重ロックの金庫）と、街角にたむろする組 */
  gang: { bases: [[-262, 58, '円山町'], [-118, -170, '宇田川町'], [222, -45, '宮益坂'], [-212, 240, '南平台'], [36, -345, '神南']], vaultOff: [-8, 4], baseR: 14, leash: 20, baseN: 3, streetGroups: 2, groupN: 2, hp: 80, bossHp: 220, run: 4.0, hitCd: .95, bossCd: 1.0, bossDmg: 14,
    bump: 1.0, giveUp: 60, unlock: 10, memberCash: 600, bossCash: 2500, vaultCash: [5000, 7000], greedSus: 1.5, shareTrust: .8, markedSus: 1, /* お金：子分・ボスの財布、金庫の現金（幅）。会議：独り占めへの疑い・山分けでかばわれる分・印のついた札で払った服の色への疑い（2026-12-22 kawa さん） */ helpR: 5, askR: 60, followT: 90,
    bossStop: 14, bossRun: 3.2, bossRange: 26, aimTol: .35, bossSpread: .03, meleeStop: 1.4, meleeR: 1.7, /* ボス：この距離まで寄って撃つ／子分：殴る距離 */
    homeR: 8, homeWalk: 1.6, idleT: [3, 5], idleR: 3, idleWalk: 1.1, /* ふだんのぶらつき */ followNear: 3, followBack: 1.5, followRun: 10, warnR: 10, warnCd: 25, voiceR: 40 /* warnR：アジトの縁からこの距離で見張りが警告（warnCd 秒に1回）。voiceR：ギャングの台詞が聞こえる距離 */, /* 同行：この距離より離れたら追う・後ろに付く距離・走る距離 */ },
  repair: { sabCd: 30, /* クロのAIが同じ障害を続けて壊さない間隔（秒） */ install: 15, parts: 2, boxes: 6, skillMul: 1.6, rebreak: 4, tamper: 3, sites: 4,
    // 修理を助けるもの：工具セット（取り付けが速い）、部品ケース（部品箱で2個受け取れる）、整備Lv（取り付けた部品の数で上がる）、復旧ボーナス（直した障害1か所ごとにシロ全員が速くなる）
    tools: 3, cases: 2, toolMul: 1.5, lvAt: [1, 3], lvMul: [1, 1.25, 1.5], teamBonus: .12, maxMul: 3, freeAfter: 12, brisk: 2.6,
    routeEvery: .8, /* シロのプレイヤー用：部品箱・障害までのルートをミニマップに引く間隔（秒） */ routeHide: 12 /* 目的地までこの距離（m）になったらルートを消す */, routeVia: .7 /* 部品箱を選ぶとき、箱から障害までの距離をどれだけ重く見るか */ },
  ai: { visibleRadius: 260, stuckLimit: 2, progressTimeout: 4, killMaxWitness: 2, stalkDist: 9, decide: .25, sightBody: 14,
    /* シロAIの反応：タレコミの色の服の人から離れる距離・覚えた目撃の疑いの重さ（着替えていたら重い）、居場所のタレコミを見回りに行く距離 */
    tipWary: 9, tipAway: 18, waryCd: 20, waryT: 5, tipShoutR: 30, tipShoutCd: 20, darkLeaveR: 80, darkLeaveStep: 8, tipSeen: .4, tipChanged: 1.5, patrolTip: 250, patrolKeep: 60 },
  /* 全体地図：pins＝置けるピンの数、pinTap＝ピンを外すときに押せる範囲（画面のpx） */
  map: { pins: 3, pinTap: 22 },
  pickups: { guns: 16, knives: 10, radius: 300, respawn: 75, grab: 1.8, mapR: 150, clearR: 8, placeTries: 8 },
  /* 試合中盤のイベント（何も起きない時間を埋める）：first 秒後から、最後の殺害から lull 秒たっていれば every 秒ごとに1つ */
  events: { first: 100, every: 70, lull: 40, tipKeep: 240, tipScore: .8, darkT: 45, darkSight: .45, checkT: 50, checkHeat: 2, checkPatience: 140, checkScore: 1.6, supplyAmmo: 24 },
  /* フィード：続けざまの同じ音（銃声など）は、この秒数・距離のうちなら1行にまとめる */
  feed: { soundMergeT: 6, soundMergeR: 40 },
  /* アンダーパス（道が建物の下を通る所）：抜く高さ（車道／歩道だけ）、浮いた建物の最低の厚み、柱の間隔・道からの距離・太さ */
  // 会議の投票：camSolo＝防犯カメラに1人だけ映ったときの疑い（強いが単独では連行に届かない）、camEach＝複数映ったときの1人あたり、
  // kuroFollow＝クロのAIが他人への疑いに乗って票を合わせる最低の疑い、kuroSkip＝乗らないときに投票をスキップする確率、minShare＝連行に必要な得票の割合（投票した人数のうち）
  vote: { longFrom: 10, longPer: 1, longMax: 6, /* 会議の発言が longFrom 行を超えたら、1行ごとに longPer 秒（最大 longMax 秒）話す時間を延ばす */ sumStrong: 3, sumMid: 1.5, /* 会議の要約で「疑い：強い／中くらい」と出す点数の目安 */ camSolo: 2, camEach: .5, kuroFollow: 2, kuroSkip: .5, minShare: .45, witnessMergeT: 30 /* 同じ場所・色・行為の目撃を1行にまとめる時間（秒） */, lieCaught: 1.5 /* プレイヤーのクロの嘘のアリバイが、見かけた人・カメラと食い違ったときの疑い */, selfDefSeen: .5 /* 正当防衛を見ていた人の証言で向く疑い（殺人の目撃は3） */ },
  /* お金（2026-12-21 kawa さんの依頼）。入り方：通行人の財布・部品の取り付け（シロ）・妨害（クロ）・獲物の懸賞・バイト（jobTime 秒の作業、jobCd 秒ごと）。mobBlast＝グレネードで倒した通行人の財布（焼けて少ない） */
  money: { mobBlast: 400, start: 1000, mob: 800, part: 1000, sabotage: 1500, prey: 5000, job: 1500, jobTime: 10, jobCd: 40,
    jobs: [[-30, 40, 'コンビニの品出し'], [110, -60, 'ティッシュ配り'], [-130, -150, '自動運転タクシーの洗車']] },
  /* ショップ：置き場所・値段。aiR＝AI が通りがかりに買う距離。logWindow＝店の記録が会議に出る秒数 */
  shop: { at: [[20, -20, '回収センター直営店'], [-95, -60, '闇の自販機'], [60, -120, '駅裏の質屋']], price: { gun: 6000, ammo: 1500, knife: 2500, med: 2000, disguise: 3000, goggle: 6000 }, gunAmmo: 12, aiR: 14, aiDetour: 250, aiJobR: 250, aiSavers: 1, /* 手が空いたシロの AI がバイト・ゴーグルを買いに行く距離（m） */ /* 獲物を仕留めたクロの AI が拳銃を買いに寄り道する最大距離（m） */ hintAt: 15, /* 試合開始から何秒後に店とバイトの案内を出すか */ aiKeep: 0, logWindow: 150 },
  /* 識別ゴーグル：1試合に stock 個まで売る。range m 以内の前方の1人を time 秒で調べる。voteWeight＝AI の証言の疑いの重み */
  goggle: { stock: 2, range: 9, time: 2, voteWeight: 2.5, aiLate: 150, credDiv: 3, liePenalty: 2, rebut: .5, fakeP: .3 }, /* aiLate＝AI のシロがだれにでも使ってよい残り秒数（それまでは前の会議で疑いが強い相手だけ）。credDiv＝話す人への疑いがこの点数で主張の重みが半分。liePenalty＝店の記録と合わない主張への疑い。rebut＝言い返されたときの疑い。fakeP＝クロの AI が会議でゴーグルの嘘をつく確率（ゴーグルが売れたあと、1人1回） */ /* 2.5＝防犯カメラの「1人だけ映った」（camSolo 2）より少し強いが、それだけで連行が決まるほどではない */
  /* 凶器探知機と防犯ブザー（2026-12-22 kawa さんの依頼。数値は仮決め）。detTime＝探知機が映す秒数。buzzTime＝ブザーが地図に出る秒数（持ち主が倒れたら壊されるまで鳴り続ける）。buzzReact / buzzGo＝様子を見に行くシロの AI の範囲（m）と人数。buzzCheck＝見に行くのをあきらめる秒数。buzzHear＝音が聞こえる距離。breakR / breakTime＝壊せる距離と長押しの秒数。aiBreakR / aiBreakP＝クロの AI が壊しに行く距離と確率（判断ごと）。buzzKeep＝会議で話す期間（秒） */
  items: { detPrice: 3000, detTime: 20, buzzPrice: 1500, buzzTime: 10, buzzReact: 160, buzzGo: 2, buzzCheck: 40, buzzHear: 90, buzzBeep: .6, breakR: 2, breakTime: 1.5, aiBreakR: 25, aiBreakP: .7, buzzKeep: 150 },
  /* 闇市（クロ専用ショップ、路地裏の3か所）。price＝値段、maxNades＝グレネードを持てる数、radarTime＝レーダーの秒数。vault＝ギャングの金庫から出る確率（grenade / radar）とグレネードの数 */
  bm: { at: [[-262, 5, '路地裏の売人'], [173, 72, '高架下の売人'], [-104, -215, 'ガード下の売人']], price: { grenade: 4000, radar: 3000 }, maxNades: 3, radarTime: 45, vault: { grenade: .45, radar: .3, nades: 2 } },
  /* リッチな通行人（金色のコート）。n＝人数（群衆の中）、cash＝倒すと落とす札束の額（最小・最大）、cashKeep＝札束が残る秒数 */
  rich: { n: 6, cash: [4000, 8000], cashKeep: 90 },
  /* 改造キット（試作、2026-12-22 kawa さんの判断。元のゲームの洗脳装置）：クロ専用・1試合 stock 個。range m 以内のアンドロイドを time 秒で書き換える（相手は freeze 秒動けない）。aiSeek＝キットを持つクロの AI が相手を探す距離。sabP＝書き換えられたアンドロイドが妨害に行く確率（判断ごと）。glitchP＝会議の発言にノイズが混じる確率 */
  mod: { parityCount: 0, /* 1＝手先を「シロが減りすぎた」の判定でクロの側に足す（2人分の差）。0＝シロから引くだけ（1人分） */ price: 5000, stock: 1, range: 2.2, time: 3, freeze: 5, aiSeek: 60, sabP: .2, glitchP: .5 },
  /* 会議のアリバイ：clash＝「一緒にいたはずの相手が嘘の場所を言った」と指摘された人に足す疑い。cover＝クロの仲間が犯人をかばう確率。coverRisky＝そのころシロと一緒にいたのにかばう確率 */
  alibi: { clash: 2, cover: .8, coverRisky: .6, notice: .8, noticeR: 25, denySelf: -.4, denyBack: .3, linked: 1.5, own: 1, ownSeen: -.8, bluff: .35, camTruth: .7 }, /* camTruth＝カメラに映っていたAIのクロが、嘘をあきらめて本当の場所を話す確率。 linked＝正体の分かったクロと「一緒にいた」と前に言っていた人に足す疑い。 own／ownSeen＝「倒したのは自分。先に襲われた」と認めたときの疑い（見た人がいないとき／いるとき）。 bluff＝殺すのを見られたAIのクロが、同じことを言って言い逃れる確率 */ /* notice＝居場所を話さなかったシロが、そのころ嘘をついた人のそば（noticeR m 以内）にいて気づく確率。 denySelf / denyBack＝名指しされて言い返した人と、言い返された告発者に足す疑い */
  ghost: { walk: 6, run: 16, height: 2.4, repairMul: .5, breaks: 1 }, // 死後の幽霊：移動の速さ（m/秒）と目線の高さ。シロの幽霊は部品の取り付けを repairMul 倍の速さで続けられ、クロの幽霊は修理済みの障害を breaks 回だけ壊せる
  under: { car: 5.5, walk: 3.5, minThick: 3, pillarGap: 6, roadClear: 2.5, walkClear: 1.2, pillarW: .9 },
  car: { dmgPerMps: 10, minSpeed: 5, aiSpeed: 12, aiRam: 15, aiTakeDist: 140, aiFrom: 60, aiRetry: 45 }, // 車でひく：速さ(m/s)×10 のダメージ（約36km/hで一撃）
};
