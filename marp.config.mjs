import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@marp-team/marp-cli";
import Shiki from "@shikijs/markdown-it";
import {
  transformerMetaHighlight,
  transformerMetaWordHighlight,
  transformerNotationFocus,
} from "@shikijs/transformers";
import MarkdownItGitHubAlerts from "markdown-it-github-alerts";
import MarkdownItTaskLists from "markdown-it-task-lists";
import MarkdownItFootnote from "markdown-it-footnote";
import { theme } from "nord-marp-theme";
import { render } from "pele";
import markdownItFootnotePerSlide from "./plugins/markdown-it-footnote-per-slide.mjs";

const contentTypes = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".ico": "image/vnd.microsoft.icon",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".apng": "image/apng",
};

function contentType(src) {
  const type = contentTypes[path.extname(src).toLowerCase()];
  if (type === undefined) {
    throw new Error(`Unsupported image extension: ${src}`);
  }
  return type;
}

// 画像の src から、ファイルパスの候補を優先順に作る (重複は除く)。
// markdown-it は src を percent-encode する (空白や非 ASCII など) ので、
// ファイルパスとして使う前に復号する。不正な % で復号が失敗する場合は、
// 復号せず元の値を使う。
//   1. decodeURI(src): 従来と同じ解釈。a#b.png のような名前もここで読める。
//   2. decodeURIComponent(src): %23・%3F など予約文字の percent-encode も戻す。
//   3. 4. 最初の ? または # より前に対する 1. 2.: ./a.png?v=2 のような
//      query・fragment 付きの src を、ファイル名だけにして探す。
// 空文字の候補 (src が ? や # で始まる場合) は cwd を指すので除く。
function localPathCandidates(src) {
  const decode = (decoder, value) => {
    try {
      return decoder(value);
    } catch (error) {
      if (!(error instanceof URIError)) {
        throw error;
      }
      return value;
    }
  };
  const head = src.split(/[?#]/, 1)[0];
  return [
    ...new Set([
      decode(decodeURI, src),
      decode(decodeURIComponent, src),
      decode(decodeURI, head),
      decode(decodeURIComponent, head),
    ]),
  ].filter((candidate) => candidate !== "");
}

// 図の拡大率。pele の自然サイズは図中の文字が 16px で、本文 (29px) に対して
// 小さい。CSS の zoom で全図を同じ比率で拡大する (Chromium で効く)。
const peleZoom = 1.5;

// 拡大後の図の高さの上限 (px)。スライド 720px から上下 padding と h1 の占有を
// 引いた値で、「見出し 1 つ + 図 1 つ」のスライドを前提にする。超える図は
// 縦横比を保って縮める。
const maxDiagramHeight = 440;

// pele の配色・フォントは `--pele-*` の CSS 変数で決まる。図を包む <div> の
// inline style で Nord の役割トークン (section 上で定義) へ写像する。役割トークン
// は継承で解決されるので、`section.light` にも追従する。
const peleStyle = [
  "--pele-bg: var(--bg)",
  "--pele-fg: var(--text)",
  "--pele-muted: var(--text-muted)",
  "--pele-surface: var(--surface)",
  "--pele-surface-alt: var(--surface-active)",
  "--pele-border: var(--line)",
  "--pele-line: var(--text-faint)",
  "--pele-accent: var(--accent)",
  "--pele-critical: var(--alert-caution)",
  "--pele-error: var(--alert-caution)",
  "--pele-font: var(--font-default)",
  "--pele-font-mono: var(--font-code)",
].join("; ");

// custom.css を marp.config.mjs 自身の位置基準で絶対パス解決する。これにより
// 本ファイルを外部プロジェクトから import しても custom.css の位置が崩れない。
const customThemePath = fileURLToPath(
  import.meta.resolve("./assets/styles/custom.css"),
);

export default defineConfig({
  // nord-marp-theme の CSS を themeSet に登録する。custom.css の
  // `@import-theme "nord"` がこれを名前で解決する。
  themeSet: [theme],
  theme: customThemePath,
  html: true,
  // 第 1 引数は Marpit constructor options に加えて `marp` getter を持つ
  // 拡張オブジェクト。`marp` は Marp CLI が defineConfig (html: true 等) を
  // 反映済みで構築した Marp Core インスタンスを返すため、こちらで new せず
  // pre-configured 版にそのまま乗る。
  engine: async ({ marp }) => {
    return marp
      .use(
        await Shiki({
          theme: "nord",
          langAlias: { quote: "markdown" },
          // @shikijs/transformers の組み込み transformer:
          //   - transformerMetaHighlight: ```ts {1,3-4} で行ハイライト
          //   - transformerMetaWordHighlight: ```ts /word/ で語ハイライト
          //   - transformerNotationFocus: // [!code focus] で行フォーカス
          // 装飾 (.highlighted / .highlighted-word / .focused / .has-focused) は
          // assets/styles/custom.css 側に閉じる。
          transformers: [
            transformerMetaHighlight(),
            transformerMetaWordHighlight(),
            transformerNotationFocus(),
          ],
        }),
      )
      .use((md) => {
        const defaultRender = md.renderer.rules.fence;

        md.renderer.rules.fence = (tokens, idx, options, env, renderer) => {
          const token = tokens[idx];
          // info string は先頭の語だけを言語として扱う (```mermaid title 等)。
          const lang = token.info.trim().split(/\s+/)[0];

          // mermaid はビルド時に pele で SVG に描画して埋め込む。構文エラーは
          // PeleError として throw され、ビルドが失敗する。<pre> ではなく <div>
          // なのは、Marp テーマの pre 装飾 (背景色 / padding / 枠) が乗らない
          // ようにするため。idPrefix は 1 つの HTML 内で SVG の ID が衝突しない
          // ようにする (idx は文書内で一意)。
          if (lang === "mermaid") {
            // 構文エラーの行番号は図の中の相対位置なので、slides.md 上の
            // フェンス開始行を足して投げ直す (ビルドは失敗のまま)。
            let rendered;
            try {
              rendered = render(token.content, { idPrefix: `pele-${idx}-` });
            } catch (error) {
              const where =
                token.map === null || token.map === undefined
                  ? "mermaid フェンス"
                  : `${token.map[0] + 1} 行目の mermaid フェンス`;
              throw new Error(`${where}の描画に失敗した: ${error.message}`, {
                cause: error,
              });
            }
            const { svg, width, height } = rendered;
            // 拡大後の高さが上限を超える図は、縦横比を保って縮める。max-width は
            // zoom の内側の座標 (拡大前の px) で指定する。
            const fit = Math.min(1, maxDiagramHeight / (height * peleZoom));
            const maxWidth = Math.round(width * fit);
            return `<div class="pele-diagram" style="${peleStyle}; zoom: ${peleZoom}; max-width: ${maxWidth}px; margin-inline: auto">${svg}</div>\n`;
          }

          // quote は中身を Markdown インラインとして再レンダリングし、
          // <div class="quote"> で wrap する。引用元クレジット用途 (右寄せ
          // 斜体・「―――」プレフィックス。assets/styles/custom.css の .quote)
          // を想定し、リンク・強調・インラインコードだけ生かす。renderInline
          // を使うのは、<p> を生成しないことで p::before の字下げ (全角スペース)
          // が .quote 内に入り込むのを防ぐため。
          if (lang === "quote") {
            return `<div class="quote">${md.renderInline(
              token.content,
              env,
            )}</div>\n`;
          }

          // デフォルトの処理。
          return defaultRender(tokens, idx, options, env, renderer);
        };
      })
      .use((md) => {
        const defaultRender = md.renderer.rules.image;

        md.renderer.rules.image = (tokens, idx, options, env, renderer) => {
          const token = tokens[idx];
          const srcIndex = token.attrIndex("src");
          const src = token.attrs[srcIndex][1];

          // スキーム付き URL (https:// 等)・data: / blob:・プロトコル相対
          // (//host/...) の src はファイルではないので、埋め込まずそのまま
          // 出力する。fig:1.png のようなコロン入りの相対パスは対象外とする。
          // スキームは 2 文字以上を要求し、Windows のドライブレター (C:) と区別する。
          if (
            /^[a-z][a-z0-9+.-]+:\/\//i.test(src) ||
            /^(data|blob):/i.test(src) ||
            src.startsWith("//")
          ) {
            return defaultRender(tokens, idx, options, env, renderer);
          }

          // src は markdown 内に書かれた相対パス。cwd 基準で解決する
          // (絶対パスならそのまま使われる)。これで本 config を外部から
          // import しても、画像は呼び出し元プロジェクトの slides.md 配下
          // から自然に拾える。候補を順に試し、最初に読めたものを使う。
          // ENOENT 以外のエラーは握りつぶさない。
          const candidates = localPathCandidates(src);
          let localPath;
          let buffer;
          let lastError;
          for (const candidate of candidates) {
            try {
              buffer = readFileSync(path.resolve(candidate));
              localPath = candidate;
              break;
            } catch (error) {
              if (error.code !== "ENOENT") {
                throw error;
              }
              lastError = error;
            }
          }
          if (buffer === undefined) {
            const tried = candidates
              .map((candidate) => path.resolve(candidate))
              .join(", ");
            throw new Error(
              `画像 ${src} の読み込みに失敗した: 試したパス: ${tried === "" ? "候補なし" : tried}`,
              { cause: lastError },
            );
          }

          const content = buffer.toString("base64");
          const dataUri = `data:${contentType(localPath)};base64,${content}`;

          token.attrs[srcIndex][1] = dataUri;

          return defaultRender(tokens, idx, options, env, renderer);
        };
      })
      .use(MarkdownItGitHubAlerts)
      .use(MarkdownItTaskLists)
      .use(MarkdownItFootnote)
      .use(markdownItFootnotePerSlide);
  },
});
