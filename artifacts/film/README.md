# 同じ教室から、違う人生へ。

「おもいだな」紹介映像。45秒、24fps、1920×1080。日本語テロップとステレオ音楽を収録。登場人物と会話は架空の例です。人物のカットは生成した静止画にカメラ移動や光の演出を加えています。実在の利用者による証言や記録映像は含みません。

## 編集と書き出し

素材は assets にあります。film.js の draw が編集点とテロップ、closeBook が絵本の回転、lineup が本棚の配置を決めます。score.cjs にはオリジナル曲「窓際の席」の音符、音色、環境音、効果音を収録しています。楽器と効果音はプログラムで合成しています。台詞の音声はありません。

単体で編集する場合は、このフォルダーで Node.js 24、Chrome、FFmpeg（libx264 と AAC）、游明朝・游ゴシックが利用できる環境を用意します。Windows PowerShell での手順は以下のとおりです。アプリの依存パッケージを利用する場合は最初の行を省略できます。

```powershell
npm install --no-save playwright@1.60.0 sharp@0.35.5
$env:FILM_OUT = Join-Path (Get-Location) "renders"
node render.cjs proof
node render.cjs poster
node render.cjs run
node score.cjs
node export.cjs
```

確認画像は renders/proof.jpg、完成品は renders/exports に出力します。LPに反映する場合は軽量版 omoidana.mp4 と poster.webp を public/lp/film に置き、字幕のタイミングも合わせます。アプリの画面デザインから表紙と会話を再取得する場合のみ、アプリのルートで `node artifacts/film/plates.cjs` を実行します。ZIP内の既存素材を使う場合はこの工程は不要です。

## 構成

| 秒 | 画面 |
|---|---|
| 0–8 | 教室の卒業証書、駅のホーム |
| 8–18 | 看護師、ラーメン店主、保育士、プログラマー、花屋 |
| 18–28 | インタビューの回答、水彩画、見開き、表紙 |
| 28–37.6 | 5冊の表紙とクラスの本棚 |
| 37.6–45 | 乾杯、表紙を閉じる動き、ロゴ |

## 写真風の素材

組み込みの image_gen で制作しました。教室、駅、乾杯、机はLPの既存素材を使用し、追加の人物カットに以下の生成指示を使いました。

### lives.png

Create one 16:9 widescreen cinema contact sheet exactly two equal columns by two equal rows, four distinct live-action movie stills edge to edge without gutters or borders, hard cuts at 50% horizontal and vertical. No text. Japanese independent cinema, 35mm color negative, radiant natural light, subtle film grain, soft halation, authentic bittersweet warmth, contemporary Japan. Four Japanese classmates now in their late 30s living separate lives. Natural unposed human moments, candid expressions, exquisite believable lighting, cinematic f/2 lens with layered bokeh, a consistent high-end TV commercial. Each tile is a whole horizontal composition without letterbox. Top left: a Japanese woman nurse in navy blue scrubs and pale cardigan, medium close profile gazing toward peach sunrise after a night shift outside a hospital glass lobby, trees reflecting in glass, gentle sun flare. Top right: medium close shot of a Japanese male ramen chef black tee with navy apron and tied white hachimaki working with a steaming bowl of ramen, warm intimate kitchen lanterns in bokeh behind him, amber light. Bottom left: an adult Japanese woman preschool teacher in pale pink blouse and beige apron crouching planting yellow flowers with children in garden, backlit by sun, children's backs to camera, candid laughing smile of teacher. Bottom right: a male Japanese programmer with slightly messy dark hair in blue overshirt leaning in toward laptop in a cozy apartment at night, thoughtful side profile, warm desk lamp, cool blue city bokeh through window, no visible screen. All focus subjects centrally composed within their own tile, leave space for crop. Photographic, lifelike, no illustration, no letters or watermarks.

### florist.png

参照画像は assets/featured-flower-shop.webp です。

Reimagine this reference painting as a photorealistic live-action still, 16:9 horizontal widescreen full frame Japanese indie film. EXACT matching composition and color placement suitable for a match cut into this illustration: Japanese woman florist late 30s, dark hair tied up in low bun, cream blouse rolled sleeves, navy apron, standing waist-up in center opening faded teal wooden shutters, left hand on left shutter right hand on right, looking left with a peaceful smile, face at 46% from left and 26% from top. Generous fresh bouquets in galvanized pails, pink tulips at left and yellow and white at right in foreground, hanging ivy and wall lantern on warm ochre plaster left wall, Japanese village street on right. Golden morning sun, delicate dappled shadows, 35mm lens, accurate hands, intimate authentic atmosphere, rich analog film color and very subtle grain, no legible text, no borders. A real photograph.
