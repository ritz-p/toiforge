# アカウントと端末間の同期

既定は無効。サイト設定のトップレベルに `account_sync = true` とルート配信用の `site_url` を指定する。静的サイトだけを配信する場合、この設定は不要。同期には同一オリジンの Worker と D1、非公開 R2 が必要。1サイトにつき独立したデータベースとバケットを使う。

## ローカルで試す

WSL でリポジトリのルートから実行する。CLI パッケージの作成には Docker、ブラウザテストには Node.js、Playwright の chromium と firefox、キャッシュ済みの Wrangler 4.174.0 を使う。

```sh
docker compose run --rm -T --user "$(id -u):$(id -g)" go bash .github/scripts/package.sh
{ echo 'account_sync = true'; cat example/links.toml; } > example/.sync-demo.toml
./toiforge build -config example/.sync-demo.toml
npx --yes wrangler@4.174.0 --version
bash tests/local.sh
```

`tests/local.sh` は認証先だけを模擬し、ループバックの一時 Worker、D1、R2 を使用する。実際の OAuth キーは不要。`tests/test-worker.mjs` はローカルテスト専用。配布アーカイブに含めない。

実際の認証先を使う場合は `.dev.vars.example` を `.dev.vars` にコピーし、開発用 OAuth アプリの ID とシークレットを設定する。片方のみでも動作する。許可するリダイレクト URI は Google が `http://localhost:8787/api/callback/google`、GitHub が `http://localhost:8787/api/callback/github`。同じブラウザで [学習履歴](http://localhost:8787/history) を開く。

```sh
npx wrangler@4.174.0 d1 migrations apply DB --local --config wrangler.sync.toml
npx wrangler@4.174.0 dev --local --config wrangler.sync.toml --ip 127.0.0.1 --port 8787
```

## データの扱い

- ゲストは従来の端末内保存を使う。ログイン後はアカウントごとに別の領域を使い、ゲスト履歴の取り込みと JSON の統合は確認後に限る。ゲスト履歴は端末に残る。
- D1 は内部 ID、プロバイダーごとの固定 ID、ハッシュ化したセッションと認証中の照合情報を保存する。メールアドレスでは同一人物と判定しない。ログイン方法の追加・クラウド履歴の削除は、直近10分以内の認証を必要とする。期限を過ぎたら連携済みのプロバイダーで本人確認する。確認時は既存のユーザー ID との一致を検証し、セッションを更新する。元の操作は自動で実行せず、改めて選択する。既存アカウント間の自動統合は行わない。
- 認証は一度限りの state と PKCE S256 を使用する。チャレンジの有効期間は10分、セッションは30日。認証コードの交換とユーザー情報の取得は Worker 内で完結する。アクセストークンは保存しない。期限切れの行は次の認証開始時に掃除する。
- 回答は端末に毎回保存する。ログイン中は演習終了、変更から約1分後、再接続、次回読み込み、手動同期でまとめて反映する。同期停止は端末単位。ログアウトするとこの端末のアカウント用キャッシュを破棄する。セッションの自然失効時は、未送信の履歴を同じアカウントの次回ログインまで端末に残す。未同期の場合は JSON を保存してからログアウトする。
- 非公開 R2 に履歴、集計、復習予定、出題順・選択肢順・配置・装飾・想起練習の設定をまとめて gzip 保存する。1アカウントにつき1オブジェクト。同期上限は圧縮前 4 MiB。ブラウザの保存枠にも依存する。設定は変更日時の新しい側を採用する。
- 通常の更新では、保存済みの回答が欠落する場合や問題の版ごとの回答回数が減る場合は 409 で拒否する。更新は ETag で照合し、競合したら再取得して回答 ID で統合する。旧データは問題 ID・版・日時・選択などから重複を判定する。個別の回答ログが残らない旧集計は大きい方を採用するため、別端末で独立して記録した旧集計を完全には復元できない。
- クラウド履歴の削除は、世代番号を更新した空のデータで置き換える。他端末の古い未送信回答も再同期時に破棄する。ゲスト履歴、ログイン連携、ダウンロードした JSON は削除しない。

## 公開コードと秘密情報

`wrangler.sync.toml` はローカル専用。公開用の設定、実ドメイン、実リソースの作成は含まない。公開時は HTTPS の固定オリジン、正確なコールバック URI、非公開 R2、D1、レート制限、Worker Secrets を別途設定する。認証開始・コールバックの制限は接続元ごと、履歴更新はアカウントごとに各30回/分を設定している。これは利用料金の上限を保証しない。

実際のシークレット、認証コード、Cookie、回答履歴、ローカル DB は Git や公開アセットに入れない。ログ収集の対象から認証コールバックのクエリとリクエスト本文を除く。参考となる公式資料は [Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)、[Google OAuth](https://developers.google.com/identity/protocols/oauth2/resources/best-practices)、[GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)。

## 端末とログイン管理

端末一覧は Cookie ごとのログインを表示する。ブラウザの種類と概算の最終利用時刻だけを記録し、IP、完全な User-Agent、メールは保持しない。30日で満了、最終利用から7日で失効。時刻更新は最大1時間に1回、同時ログインは5件まで。履歴にはログイン・連携・解除・確認を直近20件表示する。

連携追加、解除、端末の失効、クラウド履歴の削除は対象操作ごとに連携先を再確認する。確認後10分以内に操作を再選択する。連携解除では残すプロバイダーで確認し、他のセッションを失効する。アカウント選択はパスワードや多要素認証の再入力を保証しない。
