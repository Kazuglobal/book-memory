# LP用プロモーション動画 絵コンテ3案+生成AIプロンプト集

作成日: 2026-06-11
目的: プロダクト(おもいでえほん — 同窓会向け思い出絵本の共有本棚)が一目で分かる動画をLPに追加する
想定視聴者: 同窓会の幹事(40〜60代)と参加者(40〜70代)

## 共通の演出ルール

- **顔は描かない**: 人物は後ろ姿・シルエット・手元のみ。プロダクトのイラスト生成ルール(顔なし)と統一し、誰でも自分を重ねられる
- **水彩絵本タッチ**: プロダクトの生成絵本と同じ世界観。実写を使う場合も手元・小物のクローズアップに限定
- **色**: 温かいクリーム/サンシャイン/ラベンダー/スカイ(LPのパレットに合わせる)
- **テロップは大きく短く**: 主要客層に合わせ1カット1メッセージ

---

## 案A 「あの人の『いま』が、絵本でわかる」(同級生の現在の人生オムニバス型)

- **尺**: 60秒 / **用途**: LP中腹の「想い」セクション、SNS広告流用可
- **狙い**: 本棚の絵本を1冊ずつ開くたびに、別々の道を歩んだ同級生それぞれの「いまの人生」が見えていく。「あいつ、今こうしてるんだ」という発見の連続で価値を伝える

| # | 秒 | 映像 | テロップ | ナレーション(日本語) |
|---|----|------|---------|---------------------|
| A1 | 0-6 | 温かい光の本棚。色とりどりの絵本がずらり。1冊がふわりと浮いて開く | 卒業から30年。みんな、今どうしてる? | 「あれから30年。みんなは今、どんな毎日を生きてるんだろう」 |
| A2 | 6-14 | 【1冊目】早朝のパン屋。エプロン姿の後ろ姿がオーブンからパンを取り出す。湯気と朝日 | 田中くんは、街のパン屋さんに | 「あの野球少年は、駅前で小さなパン屋を始めていた」 |
| A3 | 14-22 | 【2冊目】海外の街並みを歩くスーツの後ろ姿→ビデオ通話で家族に手を振る手元 | 鈴木さんは、海の向こうで奮闘中 | 「いつも静かだったあの子は、海外で働いていた」 |
| A4 | 22-30 | 【3冊目】縁側で孫と折り紙をする手元。庭に育った野菜。ゆったりした時間 | 佐藤くんは、孫とのんびり畑仕事 | 「学級委員だったあいつは、孫と畑を耕す毎日だって」 |
| A5 | 30-38 | 【4冊目】夜勤明けの病院廊下を歩くナース服の後ろ姿→朝焼けを見上げて伸びをする | 高橋さんは、今夜も誰かを支えてる | 「あの泣き虫が、今は誰かの命を支えている」 |
| A6 | 38-48 | 視点が引いて、開いた4冊が本棚に戻る。本棚全体に絵本が増えていき、「同窓会まであと12日」表示 | 再会の前に、みんなの「いま」を読もう | 「ぜんぶ、本人が語った本当の物語。再会の前に読んでおこう」 |
| A7 | 48-60 | 同窓会当日。乾杯する後ろ姿たち。テーブルに絵本。ロゴ+CTA | おもいでえほん — 「読んだよ」から話そう | 「『絵本読んだよ、パン屋始めたんだって?』——会話は、もう始まってる」 |

### 案A 生成プロンプト(英語 / Veo・Sora・Runway等向け)

4人の「いまの人生」ビネット(A2〜A5)がこの案の核。すべて顔なし(後ろ姿・手元)・水彩絵本タッチで統一し、**絵本のページの中の出来事**として見えるよう、各カットに紙のテクスチャとページの縁を残す。

**A1(オープニング: 本棚から1冊浮かぶ)**
```
Warm cozy bookshelf filled with colorful hand-painted watercolor picture books, golden afternoon light, one book gently floats off the shelf toward camera and opens its cover, soft glowing particles, paper texture visible, storybook animation style, pastel palette of cream sunshine-yellow lavender and sky-blue, slow inviting camera push-in, no people, no text on pages
```

**A2(1冊目: パン屋になった同級生)**
```
Inside an open picture book page with soft paper texture and painted page edges: watercolor illustration animation of a small Japanese bakery at dawn, a person in an apron seen only from behind pulling fresh bread from a glowing oven, steam rising, warm morning sunlight through the shop window, rows of golden bread loaves, cozy and proud atmosphere, no visible faces, gentle painterly motion, warm amber and cream palette, storybook art style
```

**A3(2冊目: 海外で働く同級生)**
```
Watercolor picture-book page animation in two beats: first a figure in a coat seen from behind walking through a European city street with morning light and pigeons taking off, then a gentle cut to close-up hands waving at a laptop video call showing a warmly lit Japanese living room, sense of distance and connection, no visible faces, soft blue and amber watercolor palette, painted paper texture, hopeful and slightly wistful mood, storybook illustration style
```

**A4(3冊目: 孫と畑仕事の同級生)**
```
Open watercolor picture book page: a sunlit Japanese engawa veranda, elderly hands and small child hands folding origami cranes together, a vegetable garden with ripe tomatoes and leafy greens swaying in the breeze beyond, laundry drying in warm wind, unhurried peaceful rhythm, no visible faces, gentle green and sunshine-yellow watercolor palette, paper texture, slow tender camera drift, storybook animation
```

**A5(4冊目: 看護師になった同級生)**
```
Watercolor picture-book page animation: a nurse in scrubs seen from behind walking down a quiet hospital corridor at the end of a night shift, soft fluorescent-to-dawn light transition, then stepping outside and stretching arms up toward a beautiful morning sky of pink and gold, a sense of quiet pride and dedication, no visible faces, gentle lavender and dawn-pink watercolor palette, painted paper texture, emotional and uplifting, storybook art style
```

**A6(本棚に戻り、絵本が増えていく)**
```
Camera pulls back from an open watercolor picture book as it gently closes and slides back into a warm wooden bookshelf, then more colorful picture books fade onto the shelves one by one each with a soft glow, the shelf filling up with dozens of unique book spines, a small painted calendar beside the shelf, cozy warm light, anticipation and community feeling, pastel palette, storybook animation, no people, leave upper area clear for text overlay
```

**A7(同窓会当日+ロゴ)**
```
Warm reunion party scene in watercolor illustration animation: a group of middle-aged friends seen from behind raising glasses in a joyful toast, small picture books lying open on the table among dishes, golden evening light, laughter in body language, no visible faces, then soft transition to a clean cream title card with a tiny watercolor bookshelf icon and gentle paint-wash background, generous center space reserved for logo and CTA text overlay, pastel sunshine and lavender accents
```

### 案A 人物バリエーション差し替え用プロンプト(任意)

ターゲット層や広告面に合わせてA2〜A5のビネットを差し替えられる予備:

**喫茶店を開いた同級生**
```
Watercolor picture-book page: a small retro Japanese kissaten coffee shop, a person seen from behind in a barista apron pouring a careful hand-drip coffee, steam curling up through a sunbeam, vintage chairs and a shelf of records, one regular customer's hands holding a cup, warm sepia and amber watercolor palette, no visible faces, quiet craftsmanship mood, paper texture, storybook animation
```

**単身赴任から戻り家族と暮らす同級生**
```
Watercolor picture-book page: evening Japanese dining table seen from above and behind, multiple pairs of chopsticks reaching for shared dishes, warm lamp light, a child's drawing taped on the refrigerator in the background, laughter implied through body language only, no visible faces, warm orange and cream watercolor palette, everyday-happiness mood, paper texture, storybook animation
```

**趣味の登山を続ける同級生**
```
Watercolor picture-book page: a hiker with a small backpack seen from behind reaching a mountain summit at sunrise, sea of clouds below painted in soft washes, the figure raising a thermos cup toward the view, sense of quiet personal triumph, no visible faces, blue-hour to golden-light watercolor transition, paper texture, expansive and inspiring, storybook art style
```

---

## 案B 「使い方が30秒で分かる」(プロダクトデモ型)

- **尺**: 30〜40秒 / **用途**: LPの機能説明セクション、ヘルプ・参加URL案内にも流用可
- **狙い**: 幹事が参加者(高齢含む)に「これなら簡単」と転送できる説明動画。**実UIの画面収録+生成AIカットのハイブリッド**

| # | 秒 | 映像 | テロップ |
|---|----|------|---------|
| B1 | 0-4 | (生成AI)水彩の本棚がパッと開くオープニング | 同窓会の新しい名簿、つくりませんか |
| B2 | 4-10 | (画面収録)/shelf/new で本棚名・開催日を入力→QRコード発行 | ① 幹事が本棚をつくる(1分) |
| B3 | 10-18 | (画面収録)/join 参加→インタビューに answering。ステップ表示①〜④を強調 | ② 質問に答えるだけ(3〜10問) |
| B4 | 18-26 | (画面収録+生成AI)スタイル選択12種→生成中→絵本完成、ページめくり | ③ AIがあなたの絵本を描く |
| B5 | 26-34 | (画面収録)本棚にみんなの絵本、カウントダウン・未読バッジ・いいね/コメント | ④ みんなで読み合って、当日へ |
| B6 | 34-40 | (生成AI)ロゴ+QR/URLプレースホルダ | まずは幹事から。おもいでえほん |

### 案B 生成プロンプト

**B1(オープニング)**
```
Playful storybook opening animation: a closed watercolor picture book on cream background bursts open and a miniature pop-up bookshelf unfolds from its pages like a pop-up book, tiny illustrated books slot themselves onto the shelves, confetti of watercolor petals, bright cheerful pastel palette, snappy joyful motion, 2D-2.5D paper-craft mixed style, 4 seconds, loopable end pose
```

**B4後半(絵本が描かれる)**
```
Time-lapse of an invisible brush painting a complete watercolor picture-book illustration on textured paper: a nostalgic Japanese schoolyard scene with two children seen from behind, brush strokes appearing layer by layer (sketch, wash, detail), paint blooming organically, warm afternoon light tones, satisfying fluid motion, no hands no people in frame, ends with the finished page settling into an open book
```

**B6(クロージング)**
```
Clean minimal end card: warm cream paper background, small watercolor bookshelf illustration top center gently bouncing once, soft pastel watercolor wash border, large empty space in middle-lower area reserved for logo QR code and URL overlay, calm and trustworthy mood, subtle paper grain, gentle vignette
```

- B2/B3/B5 は実装済みUIの**画面収録**を推奨(信頼性が出る)。収録はスマホ実機フレーム合成(例: screen.studio / Rotato)で
- ステップ番号①〜④は LP と同じ表現に合わせる(ShelfJoinForm のステップ表示と一致させ、動画と実物の体験を揃える)

---

## 案C 「ヒーロー背景ループ」(ビジュアル詩型・無音)

- **尺**: 12〜15秒の完全ループ / **用途**: LPファーストビューの背景動画(テキストの裏)。無音・自動再生・字幕不要
- **狙い**: 言葉ゼロで「人生→絵本→本棚→再会」の循環を感じさせる。`prefers-reduced-motion` 時は静止画ポスターに差し替え

| # | 秒 | 映像 |
|---|----|------|
| C1 | 0-4 | 白い紙に水彩がにじみ、人生の場面(ランドセルの後ろ姿→花嫁の後ろ姿→赤ん坊を抱く手)が連続モーフィング |
| C2 | 4-8 | 場面が1冊の絵本に閉じて、本棚へすっと収まる。隣に別の色の絵本が次々と並ぶ |
| C3 | 8-12 | 本棚全体が引きになり、温かい光。1冊がふわりと浮いて開き、最初の水彩にじみへ戻る(ループ点) |

### 案C 生成プロンプト(ループ重視・3バリエーション)

**C-v1(モーフィング重視)**
```
Seamless looping watercolor animation on textured white paper: ink and watercolor blooms continuously morph through life moments — a child with a red school backpack seen from behind, then a bride's silhouette from behind, then gentle hands holding a baby — each scene dissolving into the next through flowing pigment, the final bloom closes into a small picture book that slides onto a warm wooden bookshelf among colorful books, camera pulls back softly, one book floats up and opens releasing a watercolor bloom that becomes the first scene again, perfect loop, pastel palette, no faces, dreamy slow rhythm, no text
```

**C-v2(本棚定点・ミニマル)**
```
Minimal seamless loop: fixed camera on a warm wooden bookshelf bathed in soft morning light, watercolor picture books gently breathing with subtle glow, every few seconds one new book fades in onto the shelf with a soft light bloom, dust motes drifting in sunbeam, extremely calm and warm, pastel cream lavender and sky blue, designed as quiet website background video, perfect loop, no people, no text, subtle motion only
```

**C-v3(ページの中を旅する)**
```
Continuous one-shot camera gliding through the pages of a giant open watercolor picture book, each turned page a different life scene painted in soft watercolor (festival night, school classroom, family dinner, train window landscape), figures only as silhouettes or seen from behind, pages turn toward camera as it flies forward, warm glowing light from the gutter of the book, ends flying into a white page that matches the first frame, seamless loop, gentle pace, picture-book illustration style, no text
```

---

## 案の使い分けと推奨

| | 案A | 案B | 案C |
|---|-----|-----|-----|
| 配置 | LP中腹「想い」 | 機能説明セクション | ファーストビュー背景 |
| 制作コスト | 中(7カット生成) | 低(生成3+画面収録) | 低(1〜3生成) |
| 効果 | 共感・記憶 | 理解・転送されやすさ | 第一印象・世界観 |

**推奨の進め方**: まず**案C-v2**(最小コストでLPの印象が一変)→ 次に**案B**(画面収録主体ですぐ作れて、幹事がLINEで配れる)→ 最後に**案A**(広告展開するタイミングで)。

## LP実装メモ(動画追加時)

- ヒーロー背景: `<video autoplay muted loop playsinline poster="...">` + `prefers-reduced-motion: reduce` で `<img>` にフォールバック
- 60秒級の案A/Bは遅延読み込み(IntersectionObserver or `loading="lazy"` の iframe/YouTube埋め込み)でLCPを守る
- WebM(VP9)+MP4(H.264)の2形式、背景ループは 1080p/24fps・3〜5Mbps 目安で十分
- 字幕焼き込み版を別途用意(SNS流用時は無音再生が大半)
