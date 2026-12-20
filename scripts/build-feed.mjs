// Builds feed.xml (Atom) from research-posts.json. Run from the repo root.
import { readFileSync, writeFileSync } from "node:fs";

const SITE = "https://alutterb.github.io";
const AUTHOR = "Austin Lutterbach";

function escapeXml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const posts = JSON.parse(readFileSync("research-posts.json", "utf8")).posts;
posts.sort((a, b) => b.date.localeCompare(a.date));

const entries = posts.map((post) => {
  const link = `${SITE}/blog.html#post-${post.id}`;
  const date = `${post.date}T00:00:00Z`;
  return `  <entry>
    <title>${escapeXml(post.title)}</title>
    <link href="${link}"/>
    <id>${link}</id>
    <published>${date}</published>
    <updated>${date}</updated>
    <author><name>${AUTHOR}</name></author>
    <content type="text">${escapeXml(post.body)}</content>
  </entry>`;
});

const feed = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Blog Posts ~ ${AUTHOR}</title>
  <link href="${SITE}/blog.html"/>
  <link rel="self" href="${SITE}/feed.xml"/>
  <id>${SITE}/blog.html</id>
  <updated>${posts.length ? `${posts[0].date}T00:00:00Z` : "1970-01-01T00:00:00Z"}</updated>
  <author><name>${AUTHOR}</name></author>
${entries.join("\n")}
</feed>
`;

writeFileSync("feed.xml", feed);
