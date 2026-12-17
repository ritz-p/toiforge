# ToiForge

静的な問題集サイトを生成する Go 製 CLI。YAML からブラウザだけで動く静的サイトを作る。出題条件の判定、重複しない抽選、選択肢のシャッフル、正誤判定は Go で実装し、ブラウザでは Wasm として動かす。復習日と成績の集計も Go で処理し、画面と履歴の保存は JavaScript が担当する。DB、アカウント、回答送信 API は不要。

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

## タイトルから問題集を選ぶ

サイト設定の `[[sets]]` で、複数の問題をまとめて解くためのタイトルを定義できる。
[サンプル設定](example/sets.toml) の「計算の練習」は全2問なので、既定の10問を選んだままでも足し算と掛け算の両方を解ける。

```toml
[[sets]]
title = "計算の練習"
category = "計算"

[[sets]]
title = "奇数の見分け方"
article = "numbers"
```

- 問題集の `title` は一意にする。個々の問題の YAML の `title` や履歴用の ID はそのまま使える。
- `category`、`article`（記事 slug の文字列）、`tag` のうち1つ以上を指定する。複数指定するとすべての条件に一致する問題を選ぶ。ファイルやディレクトリが違っても同じ条件ならまとめて出題する。
- トップに設定順でタイトル、問題数、現在のバージョンの回答済み件数を表示する。出題数は「10問」（既定）、「20問」、「50問」、「全問」、「指定」から選ぶ。10・20・50問は対象数が少なければ全問、「指定」は入力した正の整数と同じ数を出題できる場合に開始できる。
- 問題集を選ぶと、回答済みも含めた対象から重複なしで抽選し、番号順に出題する。選択肢の順序や想起練習は「学習方法」で変更できる。
- 「条件を指定して解く」では範囲、抽選数、復習などを指定できる。出題数の選択肢は問題集と同じで、リセットすると10問に戻る。条件指定画面と問題集一覧の選択は独立している。
- 元データで0問になる定義は検証エラー。CLI の絞り込みで出力から外れた問題は件数に含めず、空の問題集は表示しない。問題集が未設定、または表示対象がない場合は従来の出題条件画面を開く。

```sh
./toiforge build -config example/sets.toml
./toiforge serve
node tests/sets.cjs  # Playwright と Chromium がある環境で実行
```

### カテゴリで絞り、複数の問題集を混ぜる

一覧の「カテゴリ」で選ぶと該当するタイトルだけが残る。「すべて」で絞り込みを解除できる。
カテゴリは各問題集の `category` を使い、記事やタグだけの問題集では問題ごとのカテゴリを使う。
後者が複数のカテゴリを含む場合、表示件数・進捗・抽選対象を選択中のカテゴリに絞る。

同じカテゴリに2冊以上ある場合は「混ぜて解く」も選べる。出題数と学習方法は個別の問題集と共通。
未出題の問題が残る各冊から1問ずつ抽選し、毎周、冊子の順番をランダムにする。
例えば8冊から10問なら、各冊から1問ずつ、残り2問は抽選で選んだ別々の2冊から出す。
同じ問題IDは全体で一度だけ使い、残りがない冊子を飛ばす。重複や収録数の差があると配分に差が出る。
復習や類題の優先順位は各冊の中で適用する。「全問」の場合も混合出題では各冊の順番を入れ替える。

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

### 解説で通信の順序を示す

全体または選択肢の `explanation` で、2者間のやり取りを `sequence` コードブロックに書ける。
1行が1通で、最初の送信元を左、宛先を右に配置する。メッセージは上から時系列順に並べる。

````yaml
explanation: |
  問い合わせと応答では、送信元と宛先が入れ替わります。

  ```sequence
  端末 -> 受付: 空席照会 | 利用日と人数を指定する
  受付 -> 端末: 空席数を返す
  ```
````

矢印の前後と半角コロンの後に半角スペースを入れる。メッセージの後に ` | ` で区切って補足を付けると次の行に表示する。
3者以上の通信や書式が異なるブロックはコードのまま表示する。図の表示には追加の通信が不要で、
従来のサイトでも同じ解説をテキストとして読める。既定の例題を配信して `node tests/sequence.cjs` で動作を確認できる。

### IPv4 の範囲とビットの境界を図にする

全体または選択肢の解説で `cidr` コードブロックを使う。採点後に「指定値」「マスク」「先頭」「末尾」を切り替えると、
各オクテットの 10 進数とビット列を比較できる。色と下線で固定部分と可変部分を区別する。
範囲上の点は指定したアドレスの位置を示す。総数は両端を含むアドレス数で、ホストへの割り当て可否は用途に応じて本文で説明する。

````yaml
explanation: |
  下位 6 ビットを 0 にそろえると、この範囲の先頭が分かります。

  ```cidr
  203.0.113.99/26
  ```
````

2 行目に `split /28` を加えると、この /26 を 4 個の /28 に分けて、追加で固定する 2 ビットと各区間を一覧表示する。
分割数は 2・4・8・16 のいずれかにする。

最長一致は、1 行目に `match` と宛先、2 行目以降に各経路のネットワークアドレスとプレフィックス長を書く。

````yaml
explanation: |
  宛先を含む経路の中で、最も長く一致するものを選びます。

  ```cidr
  match 203.0.113.65
  0.0.0.0/0
  203.0.113.64/26
  203.0.113.128/28
  ```
````

IPv4 以外、未対応の書式、一致する経路がない場合はコードブロックのまま表示する。
既定の例題を配信して `node tests/cidr.cjs` で表示と操作を確認できる。

## 問題の変化と想起練習

「学習方法」で選択肢の順序と、表示前に考える想起練習を切り替える。待ち時間はなく、表示ボタンを押すまで選択肢は画面やキーボード操作に現れない。順序に意味のある問題には `shuffle_choices: false` を指定する。

[例題](example/content/demo.yaml) の `variants` に問題内で一意の id と kind を定義する。paraphrase は問題文、distractors は誤答のみを元と同数指定する。application と reverse は問題文、全選択肢、解答、解説を指定し、元の正解数を維持する。意味の正しさは作問者が確認する。
同じ ID の変化はその問題の練習として記録する。初見への応用を観察するときは同じ concept_id の別 ID を作る。指定数の抽選では範囲内で指定形式を優先し、不足分は通常の問題に戻す。

## 学習設定

`toiforge.toml` の省略時は従来どおり選択肢と問題順をシャッフルし、表示は縦一列、装飾は固定。以下は表示を変える実験の例。サイト設定を初期値に、各自が「学習方法」で変更できる。出題条件のリセットでサイト設定に戻る。問題数の指定は無作為抽出で、出題順をオフにすると抽出結果を番号順に並べる。

```toml
[learning]
shuffle_questions = true
shuffle_choices = true
shuffle_layout = true
shuffle_decoration = true
retrieval_practice = false
concept_review = true

[learning.layout]
enabled = ["vertical", "grid", "horizontal"]
```

解答内容を参照せず、問題を表示する前に配置と装飾を決める。画面幅 680px 以下、長文やコードは縦一列に戻す。正誤表示・操作順・ボタンの位置関係は固定。配置や色を変える効果は未検証。

## 復習段階に合わせた出題

[設定例](example/learning.toml) と [同じ概念を扱う 2 問](example/practice/primes.yaml) で試せる。

```sh
./toiforge build -config example/learning.toml
./toiforge serve
```

「学習方法」で「復習段階に合わせる」を選ぶ。`adaptive_review` はこの選択の初期値。各段階で利用を許可する機能は下のチェックボックスで個別に選ぶ。未回答や予定日より早い回答は通常表示。通常モードに戻すと段階を使わず、選んだ機能を毎回使う。

「学習履歴」で初見、復習、初見の類題、形式、表示、想起、配置、順序、経過日数、概念ごとの正解数と回答数を比較できる。分類の定義、実験の注意点、移行仕様と参考文献は [学習機能の設計](docs/learning.md) を参照。

## 履歴と復習

`concept_id`（省略可）は id と同じ文字規則。同じ値を持つ別の問題を類題とする。新しい形式では設問別の累計に加えて各回答を保存する。初見はその ID・バージョンでの初回答、初見の類題は同じ概念の別 ID に既に回答している初見問題を指す。未回答で終了した表示は数えない。
旧形式（schema 1）の localStorage と JSON は読み込み可能。初回保存時に schema 2 に移行し、記録のない過去の内訳は推定しない。旧アプリへの逆インポートには対応しない。

回答数、正解数、連続正解数、最終回答日時、次の復習日を、同じオリジンの localStorage に ID とバージョン単位で記録する。バージョンが変わった場合は旧集計を archived に保存し、新しい集計を開始する。既定では誤答の翌日、正答は連続回数に応じて 3、7、14、30 日後を次回とする。画面から未回答、前回不正解、復習日を迎えた問題を選べる。

履歴をサーバーに送らない。履歴の共有・移行は学習履歴画面の JSON 保存と読み込みで行う。読み込みは現在の履歴を置き換える。ブラウザデータを削除すると履歴は失われる。プレビュー用 nginx のアクセスログは無効。外部に配信する際はホスティング側の設定を別途確認する。

### ブラウザでの移動と演習の再開

ブラウザの「戻る」「進む」で一覧、条件指定、学習履歴、問題、結果を行き来できる。
採点しても履歴のページ数は増えない。前の問題へ戻ると採点済みの選択と解説が表示され、
回答回数は変わらない。結果から戻ると最後の解説が開く。新しく回答する場合は解き直しを選ぶ。

- 出題順、選択肢順、未確定の選択と採点結果はタブ内の `sessionStorage` に直近8回の演習まで保存する。
  再読み込み時は問題 ID、版、出題形式に合わせて配信中の問題データから復元する。
  問題の更新や保存期限切れなどで復元できない場合は開始画面に戻る。
- 設定はブラウザ履歴に記録する。URL に解答や条件は含まれないため、リンクを他のタブで開いても演習は共有されない。
- 学習履歴は従来どおり `localStorage` に保存する。演習の途中経過は JSON バックアップに含めない。
  履歴の全削除・読み込み時はこのタブの演習も破棄する。タブ内ストレージを使用できない場合も同じページ内での履歴移動は使える。
- `example/sets.toml` で生成・配信後、`node tests/navigation.cjs` で確認できる。

## テストと配信

- 学習機能のブラウザテストは既定の例題で `node tests/learning.cjs` を実行する。`example/learning.toml` を使った場合は `LEARNING_SAMPLE=1 node tests/learning.cjs` で類題の優先出題を確認する。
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
