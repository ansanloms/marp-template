// rule は node_modules から名前で解決する。キーと npm パッケージの対応は次の 5 つ。
//   - "preset-ja-technical-writing" -> textlint-rule-preset-ja-technical-writing
//   - "preset-ja-spacing" -> textlint-rule-preset-ja-spacing
//   - "preset-jtf-style" -> textlint-rule-preset-jtf-style
//   - "@textlint-ja/preset-ai-writing" -> @textlint-ja/textlint-rule-preset-ai-writing
//   - "@proofdict/proofdict" -> @proofdict/textlint-rule-proofdict
//
// rule の options はこのファイルが持つ。ここに書いた rule の options は preset の既定値と
// マージされず置換される (textlint はユーザ設定側の options をマージではなく置換で適用する)。
// 書いていない rule は各 preset の既定値のまま動く。
//
// nord-marp-theme は npm 未公開の git 依存で、Dependabot が tag を追う。手で更新する
// 場合は package.json の tag を書き換え、npm install で package-lock.json を更新する。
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
