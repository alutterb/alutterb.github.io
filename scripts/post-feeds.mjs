// Posts new items from the feeds listed in feeds.txt to Discord. Run from the repo root.
// Items shared, rejected by Discord (HTTP 400), or older than FIRST_RUN_DAYS on a feed's first
// check are recorded in feed-state.json and never tried again; other failures retry next run.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
if (!webhookUrl) {
  console.error("DISCORD_WEBHOOK_URL is not set. Add it as a GitHub Actions repository secret.");
  process.exit(1);
}

const FIRST_RUN_DAYS = 7;
const SUMMARY_LENGTH = 300;
// Spaces posts out to stay under Discord's webhook rate limits.
const POST_INTERVAL_MS = 2000;

const feedUrls = readFileSync("feeds.txt", "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

const state = existsSync("feed-state.json")
  ? JSON.parse(readFileSync("feed-state.json", "utf8"))
  : {};

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

// Text inside the first <tag>, with CDATA unwrapped and entities decoded.
function tagText(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  if (!match) return "";
  const cdata = match[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return cdata ? cdata[1].trim() : decodeEntities(match[1]).trim();
}

// RSS gives the link as element text; Atom gives it as the href of the rel="alternate" (or rel-less) <link>.
function itemLink(item, isAtom) {
  if (!isAtom) return tagText(item, "link");
  const alternate = (item.match(/<link\b[^>]*>/g) || []).find(
    (tag) => !/\brel=/.test(tag) || /\brel=("|')alternate\1/.test(tag)
  );
  const href = alternate && alternate.match(/\bhref=("|')(.*?)\1/);
  return href ? decodeEntities(href[2]) : "";
}

// Text of the first <tag> on one line. RSS fields may hold HTML; Atom fields hold HTML only with type="html" or "xhtml".
function plainText(xml, tag, isAtom) {
  const match = xml.match(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  if (!match) return "";
  const type = isAtom ? (match[1] || "").match(/\btype=("|')(x?html)\1/)?.[2] : "html";
  const text = type === "xhtml" ? match[2] : tagText(xml, tag);
  return (type ? decodeEntities(text.replace(/<[^>]*>/g, " ")) : text).replace(/\s+/g, " ").trim();
}

// Handles RSS 2.0 (<item>) and Atom (<entry>).
function parseFeed(xml, feedUrl) {
  const isAtom = xml.includes("<entry");
  const itemTag = isAtom ? "entry" : "item";
  const itemPattern = new RegExp(`<${itemTag}[\\s>][\\s\\S]*?</${itemTag}>`, "g");
  const feedHead = xml.split(`<${itemTag}`)[0];
  const feedTitle = plainText(feedHead, "title", isAtom);

  const items = (xml.match(itemPattern) || []).map((item) => {
    const href = itemLink(item, isAtom);
    const link = href && URL.canParse(href, feedUrl) ? new URL(href, feedUrl).href : href;
    const date = new Date(
      tagText(item, "published") || tagText(item, "pubDate") || tagText(item, "updated")
    );
    const author =
      plainText(item, "name", isAtom) || plainText(item, "dc:creator", isAtom) || plainText(item, "author", isAtom);
    const text =
      plainText(item, "content", isAtom) || plainText(item, "description", isAtom) || plainText(item, "summary", isAtom);
    return {
      id: tagText(item, "guid") || tagText(item, "id") || link,
      title: plainText(item, "title", isAtom),
      link,
      date,
      author: author || feedTitle,
      summary: text.slice(0, SUMMARY_LENGTH),
    };
  });
  return items;
}

async function postToDiscord(item) {
  const embed = {
    title: item.title.slice(0, 256),
    url: item.link,
    author: item.author ? { name: item.author.slice(0, 256) } : undefined,
    description: item.summary,
    timestamp: isNaN(item.date) ? undefined : item.date.toISOString(),
  };
  await sleep(POST_INTERVAL_MS);
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }),
  });
  if (!response.ok) {
    throw new Error(`Discord webhook returned ${response.status}`, { cause: response.status });
  }
}

for (const feedUrl of feedUrls) {
  try {
    const response = await fetch(feedUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const items = parseFeed(await response.text(), feedUrl);
    if (items.length === 0) {
      throw new Error("no items found in feed");
    }

    const isFirstCheck = !(feedUrl in state);
    const seen = state[feedUrl] || [];
    const cutoff = Date.now() - FIRST_RUN_DAYS * 24 * 60 * 60 * 1000;
    const unseen = items.filter((item) => !seen.includes(item.id));
    unseen.sort((a, b) => (a.date.getTime() || 0) - (b.date.getTime() || 0));

    for (const item of unseen) {
      const tooOld = isFirstCheck && !(item.date.getTime() >= cutoff);
      if (!tooOld) {
        try {
          await postToDiscord(item);
          console.log(`Posted: ${item.title}`);
        } catch (error) {
          console.log(`::error::Could not post ${item.link} to Discord: ${error.message}`);
          process.exitCode = 1;
          if (error.cause !== 400) continue;
        }
      }
      seen.push(item.id);
      state[feedUrl] = seen;
      writeFileSync("feed-state.json", JSON.stringify(state, null, 2) + "\n");
    }
    console.log(`${feedUrl}: ${unseen.length} new item(s)`);
  } catch (error) {
    console.log(`::warning::Feed failed, skipping ${feedUrl}: ${error.message}`);
  }
}
