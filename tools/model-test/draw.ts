// Draws the pictures of the model test and writes down what is where. Usage: node tools/model-test/draw.ts [path of Chromium]
// Needs the Noto fonts for Chinese, Japanese and Korean. Everything here is made up for this project; use no pictures or texts of real games.
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ContextPayload } from "../../src/core/context.ts";
import { fitForClaude } from "../../src/core/image-size.ts";
import type { Truth } from "../../src/core/score.ts";
import { FOLDER } from "./pictures.ts";

interface Drawing {
  width: number;
  height: number;
  language: "ja" | "zh-Hant" | "ko";
  html: string;
  context?: Partial<ContextPayload>;
  /** Drawn this much smaller, in hard pixels, and then enlarged like an old console game. */
  pixels?: number;
}

const FONTS = { ja: "JP", "zh-Hant": "TC", ko: "KR" };
const SKY = "background:linear-gradient(#142042,#41518a 45%,#2c4a34 46%,#16281c)";
const BOX = "position:absolute;background:#101838e8;border:4px solid #d8d8f0;border-radius:10px;color:#fff;";
/** Text that the answer is compared with. */
const t = (text: string, css = ""): string => `<span data-text style="${css}">${text}</span>`;
const person = (x: number, y: number, color: string): string => `<div style="position:absolute;left:${String(x)}px;top:${String(y)}px">
  <div style="width:80px;height:80px;border-radius:50%;background:#e8c39e;margin:auto;border-top:22px solid ${color}"></div>
  <div style="width:130px;height:300px;background:${color};border-radius:40px 40px 0 0"></div></div>`;

/** Always the same leaves and lights. */
function forest(width: number, height: number, count: number): string {
  let seed = 7;
  const next = (most: number): number => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed % most;
  };
  return Array.from({ length: count }, () => {
    const size = 20 + next(90);
    const color = `hsl(${String(60 + next(90))} ${String(30 + next(50))}% ${String(18 + next(50))}%)`;
    return `<div style="position:absolute;left:${String(next(width) - 40)}px;top:${String(next(height) - 40)}px;width:${String(size)}px;height:${String(Math.round(size / 2))}px;
      background:${color};border-radius:0 100% 0 100%;transform:rotate(${String(next(360))}deg)"></div>`;
  }).join("");
}

const COMMANDS = ["移動", "攻擊", "計策", "查看", "休息", "徵兵", "訓練", "築城", "交易", "商人", "外交", "登用", "賞賜", "情報", "存檔", "結束"];
const OUTLINE = "color:#fff;-webkit-text-stroke:6px #1a1a1a;paint-order:stroke fill;font-weight:700;";
const drawings: Record<string, Drawing> = {
  dialogue: {
    width: 1280, height: 960, language: "ja",
    context: {
      recent: [{ source: "村長「この三日、誰もあの洞窟から戻っておらん。」", translation: "Village chief: No one has returned from that cave these past three days." }],
      facts: [{ id: "f1", text: "Yuki is the village chief's daughter.", locked: false }],
    },
    html: `<div style="${SKY};height:100%">${person(260, 240, "#6b4a2b")}${person(860, 260, "#3b6fb0")}
      <div style="${BOX}left:60px;top:650px;width:1160px;height:260px;padding:20px 26px;font-size:36px;line-height:54px"><span style="color:#ffd76a">村長</span><br>
      ${t("娘のユキが北の洞窟へ薬草を採りに行ったきり、<br>まだ帰ってこないのだ。あいつのことだから、<br>無茶をしていなければよいのだが……")}</div></div>`,
  },
  menu: {
    width: 1440, height: 1080, language: "zh-Hant",
    html: `<div style="background:#2b3326;height:100%"><div style="position:absolute;left:40px;top:40px;width:1070px;height:760px;${SKY}"></div>
      ${COMMANDS.map((name, i) => `<div style="position:absolute;left:${String(1130 + (i % 2) * 155)}px;top:${String(40 + Math.floor(i / 2) * 92)}px;width:145px;height:46px;background:#7a5a30;
        border:3px outset #d9b36c;display:flex;align-items:center;justify-content:center;color:#ffe9b0;font-size:24px">${t(name)}</div>`).join("")}
      <div style="${BOX}left:40px;top:830px;width:1070px;height:150px;padding:16px 24px;font-size:28px;line-height:50px">${t("主公，北方的敵軍正在集結，城中的糧草只夠支撐兩個月。")}<br>
      <span style="display:flex;gap:90px">${t("金：1250", "color:#ffe082")}${t("糧草：3400", "color:#a5d6a7")}${t("兵力：820", "color:#90caf9")}</span></div></div>`,
  },
  small: {
    width: 1600, height: 900, language: "ja",
    html: `<div style="background:#1a1a22;height:100%;font-size:19px;line-height:30px"><div style="${BOX}left:50px;top:40px;width:520px;height:560px;padding:20px">
      ${["銀の短剣", "旅人の外套", "傷薬 ×12", "解毒草 ×3", "古びた手紙", "王家の印章", "火打ち石 ×5", "錆びた鍵"].map((name) => `<div style="height:62px">${t(name)}</div>`).join("")}</div>
      <div style="${BOX}left:640px;top:40px;width:880px;height:300px;padding:24px">${t("古びた手紙を読む", "font-size:26px;color:#ffd76a")}<br><br>
      ${t("「この手紙を読んでいるということは、私はもうこの世にいないのだろう。<br>書庫の三番目の棚の裏に、隠し扉がある。鍵は井戸の底だ。<br>決して兄には知らせるな。」")}</div>
      <div style="position:absolute;left:640px;top:820px">${t("決定ボタンで使う　／　取消ボタンで戻る", "color:#9a9aa8;font-size:17px")}</div>
      <div style="position:absolute;left:60px;top:820px">${t("所持金　３４０", "color:#ddd")}</div></div>`,
  },
  title: {
    width: 1280, height: 960, language: "ja",
    html: `<div style="background:linear-gradient(#5a2020 0 30%,#3a1626 30% 65%,#120812 65%);height:100%;text-align:center;color:#fff"><div style="padding-top:180px">
      ${t("月影の剣", "font:900 110px 'Noto Serif CJK JP';color:#ffd76a;text-shadow:0 0 12px #f60,4px 4px 0 #400;letter-spacing:12px")}</div>
      <div style="padding-top:20px">${t("〜失われた王国の継承者〜", "font-size:34px")}</div>
      <div style="padding-top:170px;font-size:34px;line-height:64px">${t("はじめから")}<br>${t("つづきから", "color:#ffd76a")}<br>${t("設定")}</div></div>`,
  },
  pixel: {
    width: 1280, height: 960, language: "ja", pixels: 4,
    html: `<div style="background:#285028;height:100%;font-size:14px;line-height:20px;color:#fff">
      <div style="position:absolute;left:8px;top:8px;width:92px;height:88px;background:#101860;border:2px solid #fff;padding:4px 8px">${["たたかう", "まほう", "どうぐ", "にげる"].map((name) => `<div>${t(name)}</div>`).join("")}</div>
      <div style="position:absolute;left:150px;top:50px;width:60px;height:50px;background:#883030;border-radius:30px 30px 8px 8px"></div>
      <div style="position:absolute;left:8px;top:170px;width:288px;height:46px;background:#101860;border:2px solid #fff;padding:4px 6px">${t("スライムが　あらわれた！<br>ゆうしゃは　みがまえている。")}</div></div>`,
  },
  busy: {
    width: 1600, height: 900, language: "ja",
    html: `<div style="background:#3c5a2c;height:100%;overflow:hidden">${forest(1600, 900, 420)}
      <div style="position:absolute;left:70px;top:50px;font-size:30px">${t("精霊の森　入口", OUTLINE)}</div>
      <div style="position:absolute;right:70px;top:50px;font-size:26px">${t("目的地まで　３２０歩", OUTLINE)}</div>
      <div style="position:absolute;left:0;width:100%;top:730px;text-align:center;font-size:38px;line-height:58px">${t("足元に気をつけて。この森は、<br>迷い込んだ者を二度と帰さないと言われているわ。", OUTLINE)}</div></div>`,
  },
  korean: {
    width: 1280, height: 720, language: "ko",
    html: `<div style="background:#20242e;height:100%;font-size:24px;color:#fff"><div style="${BOX}left:40px;top:40px;width:340px;height:420px;padding:20px 26px;line-height:64px">
      ${["진행 중인 임무", "사라진 상인", "왕의 부름", "낡은 등대", "완료한 임무"].map((name) => `<div>${t(name)}</div>`).join("")}</div>
      <div style="${BOX}left:440px;top:40px;width:780px;height:420px;padding:20px 30px;line-height:44px">${t("사라진 상인", "font-size:32px;color:#ffd76a")}<br><br>
      ${t("항구 마을의 상인이 사흘째 돌아오지 않았다.<br>마지막으로 본 사람은 등대지기라고 한다.<br>해가 지기 전에 등대로 가서 물어보자.")}<br><br>${t("보상: 은화 150닢", "color:#a5d6a7")}</div>
      <div style="${BOX}left:40px;top:540px;width:1180px;height:110px;padding:16px 26px;line-height:44px">${t("촌장: 서두르게. 오늘 밤에는 폭풍이 온다네.")}</div></div>`,
  },
  empty: {
    width: 1280, height: 960, language: "ja",
    html: `<div style="${SKY};height:100%;overflow:hidden">${person(560, 380, "#3b6fb0")}<div style="position:absolute;top:660px;left:0;width:100%;height:300px;overflow:hidden">${forest(1280, 300, 120)}</div>
      <div style="position:absolute;left:1000px;top:90px;width:110px;height:110px;border-radius:50%;background:#f5efc8"></div></div>`,
  },
};

/** Where the characters are. A line of text is higher than the characters of these fonts: 1.16 above the base line and 0.29 below, for 0.88 and 0.12. */
function findTexts(): Truth["texts"] {
  return [...document.querySelectorAll<HTMLElement>("[data-text]")].map((element) => {
    const size = Number.parseFloat(getComputedStyle(element).fontSize);
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = [...range.getClientRects()].filter((line) => line.width > 0);
    return { text: element.innerText.replaceAll(/\s*\n\s*/g, "\n"), box: {
      x1: Math.min(...lines.map((line) => line.left)), y1: Math.min(...lines.map((line) => line.top)) + size * 0.28,
      x2: Math.max(...lines.map((line) => line.right)), y2: Math.max(...lines.map((line) => line.bottom)) - size * 0.17,
    } };
  });
}

/** Turns soft edges into hard ones and enlarges the picture. */
async function toPixels({ png, scale }: { png: string; scale: number }): Promise<string> {
  const image = new Image();
  image.src = `data:image/png;base64,${png}`;
  await image.decode();
  const small = new OffscreenCanvas(image.width, image.height).getContext("2d");
  const large = document.createElement("canvas");
  large.width = image.width * scale;
  large.height = image.height * scale;
  const context = large.getContext("2d");
  if (!small || !context) throw new Error("No canvas");
  small.drawImage(image, 0, 0);
  const pixels = small.getImageData(0, 0, image.width, image.height);
  pixels.data.forEach((value, i) => { pixels.data[i] = Math.round(value / 85) * 85; });
  small.putImageData(pixels, 0, 0);
  context.imageSmoothingEnabled = false;
  context.drawImage(small.canvas, 0, 0, large.width, large.height);
  return large.toDataURL("image/png").slice("data:image/png;base64,".length);
}

const [executablePath] = process.argv.slice(2);
const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
await mkdir(FOLDER, { recursive: true });
for (const [name, { width, height, language, html, context, pixels: scale = 1 }] of Object.entries(drawings)) {
  if (fitForClaude(width, height).width !== width) throw new Error(`${name} is larger than what the app sends`);
  const page = await browser.newPage({ viewport: { width: width / scale, height: height / scale } });
  await page.setContent(`<html lang="${language}"><style>* { box-sizing: border-box; } body { margin: 0; font-family: "Noto Sans CJK ${FONTS[language]}"; }</style><body>${html}`);
  const texts = (await page.evaluate(findTexts)).map(({ text, box: { x1, y1, x2, y2 } }) => {
    const [left = 0, top = 0, right = 0, bottom = 0] = [x1, y1, x2, y2].map((value) => Math.round(value * scale));
    return { text, box: { x1: left, y1: top, x2: right, y2: bottom } };
  });
  let png = await page.screenshot();
  if (scale > 1) png = Buffer.from(await page.evaluate(toPixels, { png: png.toString("base64"), scale }), "base64");
  await writeFile(join(FOLDER, `${name}.png`), png);
  const description = { width, height, context: { targetLanguage: "English", sourceLanguage: null, facts: [], recent: [], condenseFacts: false, ...context }, texts };
  await writeFile(join(FOLDER, `${name}.json`), `${JSON.stringify(description, null, 1)}\n`);
  console.log(name, texts.length);
  await page.close();
}
await browser.close();
