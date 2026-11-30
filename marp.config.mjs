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
import markdownItFootnotePerSlide from "./plugins/markdown-it-footnote-per-slide.mjs";

// 出力 HTML 末尾に <script> として inline 注入するソースを、ビルド時に文字列として
// 読み込む。
//   - mermaid 公式 UMD bundle (dynamic chunk 込みの単一ファイル)。これにより
//     PNG/PDF 化を担う Chromium がブラウザ実 DOM 上で mermaid を render するため、
//     SSR (jsdom/svgdom) 由来のレイアウト計算ズレを根本回避できる
//   - ブラウザ側で mermaid を制御するスクリプト (Nord パレット / MermaidConfig /
//     sandbox 経由 render を内包)
const mermaidBundleSource = readFileSync(
  fileURLToPath(import.meta.resolve("mermaid/dist/mermaid.min.js")),
  "utf8",
);
const mermaidScriptSource = readFileSync(
  fileURLToPath(import.meta.resolve("./assets/scripts/mermaid.mjs")),
  "utf8",
);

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

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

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
    // Marp.render が返す { html, css, comments } の html に 2 つの <script>
    // を append し、ブラウザ側で mermaid を render させる。markdown-it の
    // core.ruler だと 1 変換中に Marpit が内部で何度も parse pass を回す都合で
    // 注入が複数回走るため、render() 戻り値レベルで 1 回 wrap するのが素直。
    //   1. mermaid 本体 (UMD bundle、globalThis.mermaid を設定)
    //   2. assets/scripts/mermaid.mjs (Nord パレット / MermaidConfig /
    //      sandbox 経由 render を内包)
    const baseRender = marp.render.bind(marp);
    marp.render = (markdown, env) => {
      const result = baseRender(markdown, env);
      result.html +=
        `<script>${mermaidBundleSource}</script>` +
        `<script>${mermaidScriptSource}</script>`;
      return result;
    };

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
          const lang = token.info.trim();

          // mermaid は <div class="mermaid"> として出力する。HTML 末尾に
          // inline 注入される mermaid.run() がこの class を走査して SVG に
          // 置換する。<pre> ではなく <div> なのは、Marp テーマの pre 装飾
          // (背景色 / padding / 枠) が乗らないようにするため。
          if (lang === "mermaid") {
            return `<div class="mermaid">${escapeHtml(token.content)}</div>\n`;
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

          // src は markdown 内に書かれた相対パス。cwd 基準で解決する
          // (絶対パスならそのまま使われる)。これで本 config を外部から
          // import しても、画像は呼び出し元プロジェクトの slides.md 配下
          // から自然に拾える。
          const content = readFileSync(path.resolve(src)).toString("base64");
          const dataUri = `data:${contentType(src)};base64,${content}`;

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
