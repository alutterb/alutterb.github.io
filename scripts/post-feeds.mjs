// Posts new items from the feeds listed in feeds.txt to Discord. Run from the repo root.
// Items already shared are recorded in feed-state.json so each is posted once.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
if (!webhookUrl) {
  console.error("DISCORD_WEBHOOK_URL is not set. Add it as a GitHub Actions repository secret.");
  process.exit(1);
}

const FIRST_RUN_DAYS = 7;
const SUMMARY_LENGTH = 300;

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

function itemLink(item) {
  const atomLink = item.match(/<link\b[^>]*\bhref="([^"]+)"/);
  return atomLink ? decodeEntities(atomLink[1]) : tagText(item, "link");
}

function plainText(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

// Handles RSS 2.0 (<item>) and Atom (<entry>).
function parseFeed(xml) {
  const itemTag = xml.includes("<entry") ? "entry" : "item";
  const itemPattern = new RegExp(`<${itemTag}[\\s>][\\s\\S]*?</${itemTag}>`, "g");
  const feedHead = xml.split(`<${itemTag}`)[0];
  const feedTitle = plainText(tagText(feedHead, "title"));

  const items = (xml.match(itemPattern) || []).map((item) => {
    const link = itemLink(item);
    const date = new Date(
      tagText(item, "published") || tagText(item, "pubDate") || tagText(item, "updated")
    );
    const author = tagText(item, "name") || tagText(item, "dc:creator") || tagText(item, "author");
    const text = tagText(item, "content") || tagText(item, "description") || tagText(item, "summary");
    return {
      id: tagText(item, "guid") || tagText(item, "id") || link,
      title: plainText(tagText(item, "title")),
      link,
      date,
      author: plainText(author) || feedTitle,
      summary: plainText(text).slice(0, SUMMARY_LENGTH),
    };
  });
  return items;
}

async function postToDiscord(item) {
  const embed = {
    title: item.title,
    url: item.link,
    author: { name: item.author },
    description: item.summary,
    timestamp: item.date.toISOString(),
  };
  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }),
  });
  if (!response.ok) {
    throw new Error(`Discord webhook returned ${response.status}`);
  }
}

for (const feedUrl of feedUrls) {
  try {
    const response = await fetch(feedUrl);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const items = parseFeed(await response.text());
    if (items.length === 0) {
      throw new Error("no items found in feed");
    }

    const isFirstCheck = !(feedUrl in state);
    const seen = state[feedUrl] || [];
    const cutoff = Date.now() - FIRST_RUN_DAYS * 24 * 60 * 60 * 1000;
    const unseen = items.filter((item) => !seen.includes(item.id));
    unseen.sort((a, b) => a.date - b.date);

    state[feedUrl] = seen;
    for (const item of unseen) {
      const tooOld = isFirstCheck && item.date.getTime() < cutoff;
      if (tooOld) {
        seen.push(item.id);
        continue;
      }
      await postToDiscord(item);
      console.log(`Posted: ${item.title}`);
      seen.push(item.id);
      // The state file is only written after a post, so the workflow commits only then.
      writeFileSync("feed-state.json", JSON.stringify(state, null, 2) + "\n");
    }
    console.log(`${feedUrl}: ${unseen.length} new item(s)`);
  } catch (error) {
    console.log(`::warning::Feed failed, skipping ${feedUrl}: ${error.message}`);
  }
}
