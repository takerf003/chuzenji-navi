# 中禅寺湖レイクトラウト ポイント予測＆AI補正ナビ

Cloudflare Pages（画面）＋ Pages Functions（API）＋ Workers AI（補正）＋ D1（共有と管理）。ビルド不要です。

## 公開する
### PCから（Node.jsが必要）
```sh
cd chuzenji-navi
npx wrangler login
npx wrangler pages deploy          # 初回はプロジェクト名 chuzenji-navi を作成
```
### PCがない場合
このフォルダの中身をGitHubリポジトリに置き、Cloudflareダッシュボードの Workers & Pages → Pages → Gitに接続。
ビルドコマンドは空、出力ディレクトリは `public`。ダッシュボードへのドラッグ＆ドロップでは `functions/` が動かないので使わないでください。

公開後、Android Chromeで開き「ホーム画面に追加」するとアプリのように使えます。

## 合言葉（推奨）
仲間内の共有には必須です（未設定だと共有は動きません）。AI枠も守れます。半角英数字で決めてください。
```sh
npx wrangler pages secret put APP_TOKEN   # 長いランダムな文字列を入力
npx wrangler pages deploy                 # 再デプロイで反映
```
アプリの「データ」画面に同じ文字列を入力します。

## 管理画面（/admin）
開いている端末の台数と一覧の確認、初期データを全端末から消す操作ができます。
1. `npx wrangler d1 create chuzenji-navi`
2. 表示されたdatabase_idを `wrangler.toml` の `[[d1_databases]]` に書いてコメントを外す
3. `npx wrangler pages secret put ADMIN_PASSWORD`（自分だけが知る長いパスワード。合言葉とは別にする）
4. `npx wrangler pages deploy`
5. `https://（公開URL）/admin` を開く。ユーザー名は何でもよく、パスワードは3の値

- 「初期データを消す」は、各端末が次にオンラインで開いたとき（開いたままなら約1分以内）に反映されます。元にも戻せます。
- これは画面と計算から外す操作です。`public/data/seed.json` 自体はURLから読める状態のままです。
- 台数はブラウザ単位です。同じスマホでも別のブラウザや、保存データを消した後は別の端末になります。
- 「開いている」は画面に表示中の端末です（反映に最大2〜3分のずれ）。

## 仲間内の共有
必要な設定は「合言葉」と「管理画面」の手順1・2（D1）です。仲間はアプリの「データ」画面で名前と合言葉を入れるだけです。
- 追加した釣果が自動で全員に届きます（開いている間は約1分ごと）。オフラインの分はつながったときに送ります。
- 初期データとGPS座標は送りません。追加したピン・駐車場は共有されません。
- 自分の記録を削除すると仲間の画面からも消えます。仲間の記録の削除は自分の端末で非表示になるだけです。
- 管理画面から、どの共有記録も全員分を削除できます。
- 合言葉を知る人は全員が読み書きできます。抜けた人がいたら合言葉を変えてください。

## 注意
- `public/data/seed.json`（釣果・ピン）は公開URLから誰でも読めます。非公開にするなら Cloudflare Access でサイトを保護してください。
- 深さ・地形の推定値は `public/js/core.js` の `TRAITS`、配点は同ファイルの `scorePoints` 周辺です。
- ファイルを追加・改名したら `public/sw.js` の `SHELL` と `CACHE` を更新してください。
- オフラインでは予測・記録・深浅図が使えます（一度オンラインで開いた後）。航空写真、気象取得、AI補正は通信が必要です。
- `npm run dev` でのAI呼び出しもCloudflareの利用量に数えられます。

## テスト
```sh
npm test
```
