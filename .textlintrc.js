// rules は --rules-base-directory (deno.json の textlint task が "$PWD/textlint" を渡す)
// 配下の、textlint の命名規則に従うディレクトリで解決する。キーとディレクトリの対応は次の 5 つ。
//   - "preset-ja-technical-writing" -> textlint/textlint-rule-preset-ja-technical-writing/index.js
//   - "preset-ja-spacing" -> textlint/textlint-rule-preset-ja-spacing/index.js
//   - "preset-jtf-style" -> textlint/textlint-rule-preset-jtf-style/index.js
//   - "@textlint-ja/preset-ai-writing" -> textlint/@textlint-ja/textlint-rule-preset-ai-writing/index.js
//   - "@proofdict/proofdict" -> textlint/@proofdict/textlint-rule-proofdict/index.js
// textlint のローダは Node の require で動き、URL や import map の specifier を直接は
// 解決できない。そのため各 index.js が import map (deno.json) 経由で npm パッケージを
// 再 export する薄いラッパーになっている。
//
// 制約:
//   - --rules-base-directory を渡すと resolver は base dir 配下しか探さない。rule・
//     filter・plugin を後から足すときも、同じ形のラッパーディレクトリを textlint/ に置く。
//   - ラッパーの解決に失敗しても textlint は "No rules found" としか出さない。原因は
//     `DEBUG='textlint:*' deno task textlint --debug <file>` で確認できる。
//   - 上の 5 パッケージは deno.json の import map で npm: 指定にしているため、Dependabot の
//     deno エコシステムが更新を追う。一方 @ansanloms/nord-marp-theme/ は jsDelivr の
//     タグ付き URL 固定で、Dependabot が更新しない。バージョン更新は deno.json の URL を
//     手で書き換え、deno.lock を更新する。
//
// rule の options はこのファイルが持つ。ここに書いた rule の options は preset の既定値と
// マージされず置換される (textlint はユーザ設定側の options をマージではなく置換で適用する)。
// 書いていない rule は各 preset の既定値のまま動く。
module.exports = {
  rules: {
    "preset-ja-technical-writing": {
      "sentence-length": { max: 600 },
      "max-kanji-continuous-len": { max: 15 },
      "no-mix-dearu-desumasu": {
        preferInBody: "である",
        preferInHeader: "である",
        preferInList: "である",
        strict: true,
      },
      "ja-no-weak-phrase": false,
      "no-doubled-joshi": false,
      "ja-no-mixed-period": { forceAppendPeriod: true },
    },
    "preset-ja-spacing": {
      "ja-space-between-half-and-full-width": { space: "always" },
      "ja-space-around-code": { before: true, after: true },
      "ja-space-around-link": { before: true, after: true },
    },
    "preset-jtf-style": {
      // 1.1.2.見出し は有効のままにしている。--fix は見出し末尾の句点を削る。
      // 文体は no-mix-dearu-desumasu が唯一決める。1.1.1.本文 は多数決で敬体を要求し矛盾する指摘を出すため無効化する。
      "1.1.1.本文": false,
      "1.1.3.箇条書き": false,
      // JTF 外来語辞書は「プラットフォーム → プラットホーム」「インタフェース → インターフェイス」
      // のような表記を要求し、一般的な技術文書の表記と合わないため無効のままにする。
      "2.1.5.カタカナ": false,
      "3.1.1.全角文字と半角文字の間": false,
      "4.2.6.ハイフン(-)": false,
      "4.2.7.コロン(：)": false,
      "4.3.1.丸かっこ（）": false,
      "4.3.2.大かっこ［］": false,
      "4.3.7.山かっこ<>": false,
    },
    "@textlint-ja/preset-ai-writing": {
      // 「**ラベル**: 説明」の形の箇条書きを許容するため太字ラベルの検出だけを止める。
      // 装飾絵文字の検出 (ListItem の本文全体を対象にする) は残す。
      "no-ai-list-formatting": { disableBoldListItems: true },
    },
    "@proofdict/proofdict": {
      dictURL: "https://azu.github.io/proof-dictionary/",
      autoUpdateInterval: 1000,
    },
  },
};
