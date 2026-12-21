// 名前付きキャラクター12人：「ロイドキラーロイド」（原案：黒霧島大五郎）の7人（代永・田中・まひる・さりな・南野・ユリカ・小森）と、同じ街の5人（真壁・室井・ハナ・三好・藤田）。
// 特技（skill）と見た目は元の12人の枠のまま。役（シロ／クロ）は原作の立場と関係なく、試合ごとに決まる。r：肩書き（役の発表で出す）
// none / sus：会議での口調（何も見ていない／根拠の薄い疑い。{v} に相手の名前）。inno：シロなのに連行されたときの抗議。shock：暴力を見た瞬間のひと言（{v} に相手の名前）
// jacket：上着の色（目撃情報の「〇〇の服」になる） accent：光る差し色
export const CHARS = [
  { name: '真壁 遥', s: '真壁', r: 'フリーの記者', shock: '{v}、その手を下ろせ', inno: '誤報だよ、これは。……真相はまだ街にある', none: '決め手はまだない。足りない', sus: '{v}の話は、裏が取れない', skill: 'detect', sn: '名推理', d: '修理が速い。会議で目撃情報を1つ多く思い出す', jacket: 0x2f5fb0, cw: '青', accent: 0x8fd3ff, hairStyle: 0 },
  { name: '室井', s: '室井', r: 'ゴッド出版 先代編集長', shock: 'てめえ{v}！ 特ダネどころじゃねえぞ！', inno: '俺じゃねえ！ 借金はあっても、人は殺してねえ！', none: '取り立ての電話から逃げてた。何も見てねえ', sus: '{v}がコソコソしてやがった', skill: 'fighter', sn: '喧嘩上等', d: '近接ダメージ1.4倍', jacket: 0xc05a20, cw: 'オレンジ', accent: 0xff8a5c, hairStyle: 2, skin: 0xa87a5c },
  { name: 'ハナ', s: 'ハナ', r: '介護士（ひだまり園）', shock: '{v}さん、やめて……どうして！', inno: '違うの……皆さんのところへ帰らないと', none: 'ごめんなさい、車椅子を押していて', sus: '{v}さん、少し様子が変でした', skill: 'healer', sn: '応急手当', d: 'HPが速く回復する', jacket: 0xd8d8d0, cw: '白', accent: 0xb9f5c8, hairStyle: 1, hair: 0x2a1a12 },
  { name: '三好', s: '三好', r: '暗殺コンビのマネージャー', shock: '{v}さん、それは経費で落ちませんよ', inno: 'この損失、誰が補填するんですか', none: '帳簿の上では、何も', sus: '{v}さん、領収書の出ない動きをしてました', skill: 'collector', sn: '目利き', d: '拾う弾が2倍', jacket: 0xc9a020, cw: '黄色', accent: 0xffd23f, hairStyle: 0, hair: 0x6a4a20 },
  { name: '藤田', s: '藤田', r: 'ゴッド出版 編集長', shock: '{v}くん！ 何をしてるの！', inno: 'うーん、ボツね。その結論は', none: '何も見てないわ。安定路線よ', sus: '{v}、こそこそしてたわよ', skill: 'guard', sn: '護身術', d: '背後から刺されても一撃では死なない', jacket: 0x606068, cw: '灰色', accent: 0xc9c9d6, hairStyle: 1 },
  { name: '田中', s: '田中', r: 'ゴッド出版 記者', shock: '{v}さん！？ い、今の、記事にしますからね！', inno: 'ちょ、待ってください、取材がまだ……！', none: 'すみません、ネタ帳には何も', sus: '{v}さん、取材を断る人の動きでした', skill: 'runner', sn: '俊足', d: '移動速度1.2倍', jacket: 0x3aa8c8, cw: '水色', accent: 0x9df0ff, hairStyle: 0, cap: 0x1a3a50 },
  { name: '小森 ハルト', s: '小森', r: 'コンビニ夜勤', shock: '{v}さん……！ いつものお客さんなのに', inno: 'ちゃんと見てくれれば、分かるはずなんです', none: 'モニターには、何も映ってませんでした', sus: '{v}さん、いつもと違う道で来てました', skill: 'hacker', sn: 'ハッキング', d: '修理が速い。ドローンに見つかりにくい。会議で防犯カメラを調べる', jacket: 0x6a3aa8, cw: '紫', accent: 0xd6a4ff, hairStyle: 0, hair: 0x3a1a4a },
  { name: '南野', s: '南野', r: 'メカニック（南野の工房）', shock: 'おい{v}！ 何してやがる！', inno: 'ふざけんな。俺は作る方で、撃つ方じゃねぇ', none: '工具いじってた。何も見てねぇ', sus: '{v}の手、油じゃねぇもんで汚れてた', skill: 'strong', sn: '怪力', d: '修理が速い。HPが多い', jacket: 0x6b4a2a, cw: '茶色', accent: 0xe0b07a, hairStyle: 2, skin: 0xb88a6a },
  { name: 'ユリカ', s: 'ユリカ', r: 'ラウンジ『ルミナス・ナイト』', shock: 'えっ……{v}さん、うそ……', inno: 'どうして……私、何もしてないのに', none: 'ごめんなさい、お客さんのお見送りで', sus: '{v}さん、さっきと服の感じが違った気がする', skill: 'forger', sn: '細工師', d: '着替えの待ち時間が短い', jacket: 0xc8407a, cw: 'ピンク', accent: 0xff9fd0, hairStyle: 1, hair: 0xd8d0e0 },
  { name: 'まひる', s: 'まひる', r: '暗殺コンビ・狙撃', shock: '……{v}。動かないで', inno: '……ばか', none: '……風の音だけ', sus: '……{v}の足音、二回止まった', skill: 'ears', sn: '地獄耳', d: '遠くの銃声や悲鳴が地図に出る', jacket: 0x1c2450, cw: '紺', accent: 0xa8c6ff, hairStyle: 0 },
  { name: '代永', s: '代永', r: 'アンドロイド暗殺者', shock: '……{v}。今のは、見た', inno: '……撃つ相手を、間違えたな', none: '何も。待つのが仕事だ', sus: '{v}が、射線の外をうろついてた', skill: 'stealth', sn: '影歩き', d: '人に見つかりにくい', jacket: 0x18181a, cw: '黒', accent: 0x9aa0a6, hairStyle: 0, cap: 0x0a0a0a },
  { name: 'さりな', s: 'さりな', r: '暗殺コンビ・陽動', shock: 'ちょっと{v}！？ 今の、ぜんぶ見てたからね！', inno: 'うそでしょ、私じゃないってば！', none: 'ごめん、みかん拾ってて見てない！', sus: '{v}、さっきから街灯の下を避けてる', skill: 'social', sn: '人たらし', d: '会議での発言が2票ぶんの重み', jacket: 0xb02030, cw: '赤', accent: 0xffb3c1, hairStyle: 1, hair: 0x8a3a2a },
];
export const cssHex = (n) => '#' + n.toString(16).padStart(6, '0');
