// 名前付きキャラクター（元版「山手線推理」の12人）
// none / sus：会議での口調（何も見ていない／根拠の薄い疑い。{v} に相手の名前）。inno：シロなのに連行されたときの抗議。shock：暴力を見た瞬間のひと言（{v} に相手の名前）
// jacket：上着の色（目撃情報の「〇〇の服」になる） accent：光る差し色
export const CHARS = [
  { name: '朝霧 レン', s: 'レン', shock: '{v}……今、何をした', inno: '推理を誤ったな。……真犯人はまだ街にいる', none: '決め手になるものは見ていない', sus: '{v}の動き、筋が通らない', skill: 'detect', sn: '名推理', d: '修理が速い。会議で目撃情報を1つ多く思い出す', jacket: 0x2f5fb0, cw: '青', accent: 0x8fd3ff, hairStyle: 0 },
  { name: '鉄島 ゴウ', s: 'ゴウ', shock: 'てめえ{v}！ 何してやがる！', inno: 'ふざけんな！ おれは何もしてねえ！', none: '知らねえよ。何も見てねえ', sus: '{v}がコソコソしてやがった', skill: 'fighter', sn: '喧嘩上等', d: '近接ダメージ1.4倍', jacket: 0xc05a20, cw: 'オレンジ', accent: 0xff8a5c, hairStyle: 2, skin: 0xa87a5c },
  { name: '白羽 ミオ', s: 'ミオ', shock: 'いやっ……{v}さん、どうして！', inno: '違う、私じゃないの……信じて', none: 'ごめんなさい、何も見てないの', sus: '{v}さん、ちょっと様子が変だった', skill: 'healer', sn: '応急手当', d: 'HPが速く回復する', jacket: 0xd8d8d0, cw: '白', accent: 0xb9f5c8, hairStyle: 1, hair: 0x2a1a12 },
  { name: '金城 ユウ', s: 'ユウ', shock: 'おいおい{v}、それは割に合わないよ', inno: 'この損は高くつくよ、みんな', none: '目ぼしいものは何も', sus: '{v}が妙なとこをうろついてたね', skill: 'collector', sn: '目利き', d: '拾う弾が2倍', jacket: 0xc9a020, cw: '黄色', accent: 0xffd23f, hairStyle: 0, hair: 0x6a4a20 },
  { name: '黒須 アキ', s: 'アキ', shock: '{v}、動くな！', inno: '……後悔するぞ', none: '何も。静かなもんだった', sus: '{v}が一人で歩いてた', skill: 'guard', sn: '護身術', d: '背後から刺されても一撃では死なない', jacket: 0x606068, cw: '灰色', accent: 0xc9c9d6, hairStyle: 1 },
  { name: '七瀬 ハル', s: 'ハル', shock: 'うわっ、{v}が……！ 逃げなきゃ！', inno: 'えっ、待って、ちがうって！', none: '走り回ってたから見てない！', sus: '{v}、さっき変な方に走ってったよ', skill: 'runner', sn: '俊足', d: '移動速度1.2倍', jacket: 0x3aa8c8, cw: '水色', accent: 0x9df0ff, hairStyle: 0, cap: 0x1a3a50 },
  { name: '早乙女 ネネ', s: 'ネネ', shock: '記録した。{v}、言い逃れできないよ', inno: 'ログを見れば分かるのに', none: 'カメラにも何も映ってなかった', sus: '{v}の位置ログ、ちょっと飛んでる', skill: 'hacker', sn: 'ハッキング', d: '修理が速い。ドローンに見つかりにくい。会議で防犯カメラを調べる', jacket: 0x6a3aa8, cw: '紫', accent: 0xd6a4ff, hairStyle: 1, hair: 0x3a1a4a },
  { name: '剛田 リキ', s: 'リキ', shock: '{v}！ な、なにを……', inno: 'おれじゃない……おれじゃないんだ', none: 'おれは何も見てない', sus: '{v}が落ち着かない感じだった', skill: 'strong', sn: '怪力', d: '修理が速い。HPが多い', jacket: 0x6b4a2a, cw: '茶色', accent: 0xe0b07a, hairStyle: 2, skin: 0xb88a6a },
  { name: '霧生 シオン', s: 'シオン', shock: 'あら、{v}。見ちゃった', inno: 'あら、見る目がないのね', none: 'さあ。見てないわ', sus: '{v}、服の着こなしが急に変わってた', skill: 'forger', sn: '細工師', d: '着替えの待ち時間が短い', jacket: 0xc8407a, cw: 'ピンク', accent: 0xff9fd0, hairStyle: 1, hair: 0xd8d0e0 },
  { name: '天野 ソラ', s: 'ソラ', shock: '今の音……{v}だ！', inno: '本当の犯人の足音、まだ聞こえてるよ', none: '何も聞こえなかった', sus: '{v}の方から変な物音がした', skill: 'ears', sn: '地獄耳', d: '遠くの銃声や悲鳴が地図に出る', jacket: 0x1c2450, cw: '紺', accent: 0xa8c6ff, hairStyle: 0 },
  { name: '灰原 ジン', s: 'ジン', shock: '……{v}か', inno: '……好きにしろ', none: '……見てない', sus: '……{v}が影でじっとしてた', skill: 'stealth', sn: '影歩き', d: '人に見つかりにくい', jacket: 0x18181a, cw: '黒', accent: 0x9aa0a6, hairStyle: 0, cap: 0x0a0a0a },
  { name: '桃井 ココ', s: 'ココ', shock: 'きゃーっ！ {v}ちゃんが！', inno: 'ひどーい！ ココじゃないもん！', none: 'えー、何も見てないよ？', sus: '{v}ちゃん、なんか一人でうろうろしてた！', skill: 'social', sn: '人たらし', d: '会議での発言が2票ぶんの重み', jacket: 0xb02030, cw: '赤', accent: 0xffb3c1, hairStyle: 1, hair: 0x8a3a2a },
];
export const cssHex = (n) => '#' + n.toString(16).padStart(6, '0');
