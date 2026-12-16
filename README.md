# ToiForge

静的な問題集サイトを生成する Go 製 CLI。YAML からブラウザだけで動く静的サイトを作る。出題条件の判定、重複しない抽選、選択肢のシャッフル、正誤判定は Go で実装し、ブラウザでは Wasm として動かす。画面と学習履歴の管理は JavaScript が担当する。DB、アカウント、回答送信 API は不要。

## WSL で試す

Docker Engine と Compose が使える WSL のシェルで実行する。Go は Docker イメージに含まれる。初回はイメージと Go モジュールを取得する。ZIP を Windows 経由で展開した場合は `chmod +x toiforge` を実行する。

```sh
cd ~/repos/toiforge
./toiforge validate
./toiforge test
./toiforge build
./toiforge serve
```

[デモを開く](http://127.0.0.1:8787/)。動作確認用に計算と整数の例題を計 4 問収録。プレビューはループバックのみに公開する。`PORT=8788 ./toiforge serve` でポートを変更できる。停止は `./toiforge stop`。更新時は再度 build し、ブラウザを再読み込みする。serve は既存の dist があればそのまま使う。

## 出題範囲

- 通常は `./toiforge build` で全件を生成し、利用者が画面から毎回条件を決める。
- `pick` は抽出した問題を JSON で標準出力に書く。dist は変わらない。
- `build` に条件を付けると、**該当する問題だけ**を収録する。配信対象は dist/。ブラウザはその中からさらに絞り込める。毎回異なる 3 問を 20 問から出したければ、20 問を収録して画面で 3 問を選ぶ。
- `-range 1:4` は両端を含む。カテゴリ内の順番ではなく全体の number を使う。欠番は飛ばす。
- 条件はすべて AND。カテゴリとタグは配列中のいずれかと一致すればよい。カテゴリ、タグ、難易度は英字の大文字小文字を区別しない。記事 slug は完全一致。
- `-n all` が既定。全問なら番号順、正の整数なら重複なしでランダム抽選。画面では全問時に順序も選択できる。候補 0 件、指定数が過大、範囲が逆の場合はエラーを返す。
- `-seed` で同じ入力から同じ抽選結果を再現できる。ブラウザのシャッフルは別。

```sh
./toiforge pick -range 1:4 -n 3
./toiforge pick -category 整数 -n all
./toiforge pick -category 計算 -range 1:3 -n 2 -seed 42
./toiforge pick -article numbers -tag 奇数 -difficulty beginner
./toiforge build -category 計算 -n all
./toiforge build
```

## 問題リポジトリの利用

既定では `example/content/` を使う。別のリポジトリを使う場合、ルートを PROBLEMS_DIR に指定するとコンテナ内の /problems に読み取り専用でマウントされる。次は `~/repos/toideck/content` に YAML がある場合の例。

```sh
export PROBLEMS_DIR="$HOME/repos/toideck"
./toiforge validate -content /problems/content
./toiforge build -content /problems/content
```

サイト設定も分離する場合は toideck 側に次の `toiforge.toml` を置き、上記の `-content /problems/content` を `-config /problems/toiforge.toml` に置き換える。設定内の content は設定ファイルからの相対パス。

```toml
title = "ToiDeck"
blog_url = "https://example.com"
content = "content"
```

## 問題の追加

[単一選択と複数選択の例](example/content/demo.yaml) を参照。配下の .yaml と .yml を再帰的に読む。1 ファイル 1 問でも、`---` 区切りの複数問でもよい。

| 項目 | 内容 |
|---|---|
| id | 履歴で使う一意の固定 ID。半角英数字で始め、英数字、ハイフン、アンダースコアを使用 |
| number | 範囲指定用の一意の正整数。最大 999999999 |
| version | 1 以上。問題を差し替えて過去の成績を対象外にするときだけ増やす |
| title / question / explanation | 一覧用タイトル、問題文、解説。問題文と解説は Markdown |
| type / answers | single は正解 ID が 1 つ、multiple は 2 つ以上。順不同の完全一致で正解 |
| choices | 2 件以上。各選択肢に id、text、explanation が必要 |
| categories / tags | カテゴリは 1 つ以上。タグは任意 |
| difficulty | beginner、intermediate、advanced |
| articles / references | 任意。記事 slug、参考リンクの title と url |
| created_at / updated_at | 任意。YYYY-MM-DD 形式。予約公開機能はない |

未定義のフィールド、ID・番号の重複、正解の参照先、日付、URL の形式などを検査する。リンク先の公開状態や解説の正確性までは検証しない。配信 JSON に解答を含むため自習用とする。未公開の問題は入力ディレクトリに置かない。

## 履歴と復習

回答数、正解数、連続正解数、最終回答日時、次の復習日を、同じオリジンの localStorage に ID とバージョン単位で記録する。新しいバージョンで回答すると古い記録を置き換える。誤答の翌日、正答は連続回数に応じて 3、7、14、30 日後を次回とする。画面から未回答、前回不正解、復習日を迎えた問題を選べる。

履歴をサーバーに送らない。履歴の共有・移行は学習履歴画面の JSON 保存と読み込みで行う。読み込みは現在の履歴を置き換える。ブラウザデータを削除すると履歴は失われる。プレビュー用 nginx のアクセスログは無効。外部に配信する際はホスティング側の設定を別途確認する。

## テストと配信

- `./toiforge test` は Go の単体テストと CLI の生成テストを実行する。
- 任意の画面テストは、サンプル全件を生成・配信し、Node.js と Playwright および Chromium がある環境で `node tests/browser.cjs` を実行する。URL は環境変数 URL で変更できる。
- dist/ は HTML、CSS、JS、JSON、Wasm、ToiForge と Go のライセンスで構成される。.wasm を application/wasm で返す HTTP サーバーを使う。file:// 直開きには対応しない。
- 生成したサイトを公開すると、収録した問題と正解も閲覧可能になる。非公開データを含む dist/ を公開しないこと。

## GitHub Actions とリリース

`main`・`release` への PR と push、手動実行でテストし、Linux amd64 用の `toiforge-linux-amd64.tar.gz` を Actions に 7 日間保存する。
`release` への push のみ、先頭コミットの成果物を GitHub Releases の Latest に公開する。タグは `v<コミット SHA>`。
初回はワークフローを main にマージした後、同じコミットから release を作成して push する。以降は main から release に反映する。

配布物には実行ファイル、テンプレート、CSS、JavaScript、Wasm、Go の補助ファイルとライセンスを収録する。問題とサイト設定は利用側で用意する。
Linux amd64 での実行例は以下のとおり。展開先で実行し、生成後に `toiforge/dist/` のみを配信する。

```bash
config="$PWD/toiforge.toml"
tmp=$(mktemp -d)
gh release download --repo ritz-p/toiforge -p toiforge-linux-amd64.tar.gz -D "$tmp"
tar -xzf "$tmp/toiforge-linux-amd64.tar.gz" -C "$tmp"
cd "$tmp/toiforge"
./toiforge validate -config "$config"
./toiforge build -config "$config"
```

ローカルで CI と同じテストとパッケージ作成を行う場合は、ソースのルートで以下を実行する。

```sh
docker compose run --rm -T --user "$(id -u):$(id -g)" go bash .github/scripts/package.sh
```

## ライセンス

[MIT License](LICENSE) © 2026 ritz-p
