// Research loop milestones, read from the public loop-progress branch.
// Everything fetched is written by a model, so it only ever goes in as text.

const RAW = "https://raw.githubusercontent.com/alutterb/research-evaluation/loop-progress/";
const BLOB = "https://github.com/alutterb/research-evaluation/blob/loop-progress/";
const PASS = 90;

// A path is only turned into a link or fetched if it stays inside the repo.
function isRepoPath(path) {
    return typeof path === "string"
        && /^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/.test(path)
        && !path.split("/").includes("..");
}

function addText(parent, tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    parent.appendChild(el);
    return el;
}

function addLink(parent, label, path) {
    if (!isRepoPath(path)) return;
    const a = document.createElement("a");
    a.href = BLOB + path;
    a.textContent = label;
    parent.appendChild(a);
}

// The score is the reviewer's own: the review file's final line, "SCORE: <0-100>".
async function fetchScore(reviewPath) {
    if (!isRepoPath(reviewPath)) return null;
    const text = await (await fetch(RAW + reviewPath)).text();
    const lines = text.trim().split("\n");
    const match = /^SCORE:\s*(\d{1,3})$/.exec(lines[lines.length - 1].trim());
    if (!match) return null;
    const score = Number(match[1]);
    return score <= 100 ? score : null;
}

async function showMilestones() {
    const list = document.getElementById("loop-milestones");
    const res = await fetch(RAW + "milestones.json");
    if (!res.ok && res.status !== 404) throw new Error("milestones.json: HTTP " + res.status);
    const milestones = res.ok ? await res.json() : [];
    if (milestones.length === 0) {
        document.getElementById("loop-empty").hidden = false;
        return;
    }

    for (const m of milestones) {
        const item = document.createElement("li");
        item.className = "loop-milestone";

        const head = document.createElement("div");
        head.className = "loop-head";
        const badge = addText(head, "span", "loop-score", "…");
        addText(head, "span", "loop-date", m.date);
        addText(head, "h3", "loop-title", m.title);
        item.appendChild(head);

        const meter = document.createElement("div");
        meter.className = "loop-meter";
        meter.setAttribute("aria-hidden", "true");
        const fill = document.createElement("div");
        fill.className = "loop-meter-fill";
        meter.appendChild(fill);
        item.appendChild(meter);

        addText(item, "p", "loop-summary", m.summary);

        const foot = document.createElement("p");
        foot.className = "loop-foot";
        addText(foot, "span", "loop-rounds", m.rounds + (m.rounds === 1 ? " review round" : " review rounds"));
        addLink(foot, "Read the chunk", m.chunk);
        addLink(foot, "Read the review", m.review);
        item.appendChild(foot);

        list.appendChild(item);

        const score = await fetchScore(m.review);
        if (score === null) {
            badge.textContent = "no score";
            continue;
        }
        badge.textContent = score + "/100";
        const result = score >= PASS ? "is-pass" : "is-fail";
        badge.classList.add(result);
        fill.classList.add(result);
        fill.style.width = score + "%";
    }
}

showMilestones();
