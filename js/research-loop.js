// The auto research loops, each with its milestones read from a public repo branch.
// Everything fetched is written by a model, so it only ever goes in as text.
// To show another loop, add one entry here.

const LOOPS = [
    {
        title: "Research in the AI world",
        summary: "This loop asks how research should be conducted in the age of AI to maximize human prestige and economic viability. "
            + "Fable 5.2 (max effort) writes the research one chunk at a time, and Gemini 4 Neon (xhigh) scores each chunk out of 100: "
            + "90 or higher passes, anything lower goes back for revision.",
        repoUrl: "https://github.com/alutterb/research-evaluation",
        raw: "https://raw.githubusercontent.com/alutterb/research-evaluation/loop-progress/",
        blob: "https://github.com/alutterb/research-evaluation/blob/loop-progress/",
    },
    {
        title: "The solution space of LLMs",
        summary: "This loop asks whether there are problems in math and machine learning that humans can solve but LLMs cannot. "
            + "Fable 5.2 (max effort) writes the research one chunk at a time, and Gemini 4 Neon (xhigh) scores each chunk out of 100: "
            + "90 or higher passes, anything lower goes back for revision.",
        repoUrl: "https://github.com/alutterb/llm-solution-space",
        raw: "https://raw.githubusercontent.com/alutterb/llm-solution-space/loop-progress/",
        blob: "https://github.com/alutterb/llm-solution-space/blob/loop-progress/",
    },
    {
        title: "The manifold hypothesis",
        summary: "This loop asks whether the manifold hypothesis can be stated precisely and then proved or disproved, with every mathematical step checked in Lean. "
            + "Fable 5.2 (max effort) writes the research one chunk at a time, and Opus 5.5 (max effort) scores each chunk out of 100: "
            + "90 or higher passes, anything lower goes back for revision.",
        repoUrl: "https://github.com/alutterb/manifold-hypothesis",
        raw: "https://raw.githubusercontent.com/alutterb/manifold-hypothesis/loop-progress/",
        blob: "https://github.com/alutterb/manifold-hypothesis/blob/loop-progress/",
    },
    {
        title: "Amplifier or equalizer",
        summary: "This loop asks whether frontier AI models amplify research expertise or equalize who can contribute, using a small model checked in Lean and public publication data. "
            + "Fable 5.2 (max effort) writes the research one chunk at a time, and Gemini 4 Neon (xhigh effort) scores each chunk out of 100: "
            + "90 or higher passes, anything lower goes back for revision.",
        repoUrl: "https://github.com/alutterb/amplify-or-equalize",
        raw: "https://raw.githubusercontent.com/alutterb/amplify-or-equalize/loop-progress/",
        blob: "https://github.com/alutterb/amplify-or-equalize/blob/loop-progress/",
    },
];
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

function addLink(parent, label, blob, path) {
    if (!isRepoPath(path)) return;
    const a = document.createElement("a");
    a.href = blob + path;
    a.textContent = label;
    parent.appendChild(a);
}

// The score is the reviewer's own: the review file's final line, "SCORE: <0-100>".
async function fetchScore(raw, reviewPath) {
    if (!isRepoPath(reviewPath)) return null;
    const text = await (await fetch(raw + reviewPath)).text();
    const lines = text.trim().split("\n");
    const match = /^SCORE:\s*(\d{1,3})$/.exec(lines[lines.length - 1].trim());
    if (!match) return null;
    const score = Number(match[1]);
    return score <= 100 ? score : null;
}

async function showMilestones(loop, list, empty, historySummary) {
    const res = await fetch(loop.raw + "milestones.json");
    if (!res.ok && res.status !== 404) throw new Error("milestones.json: HTTP " + res.status);
    const milestones = res.ok ? await res.json() : [];
    if (milestones.length === 0) {
        empty.hidden = false;
        return;
    }
    historySummary.textContent = "History (" + milestones.length + (milestones.length === 1 ? " milestone)" : " milestones)");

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
        addLink(foot, "Read the chunk", loop.blob, m.chunk);
        addLink(foot, "Read the review", loop.blob, m.review);
        item.appendChild(foot);

        list.appendChild(item);

        const score = await fetchScore(loop.raw, m.review);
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

// One collapsible section per loop; the milestone history is a collapsible section inside it.
for (const loop of LOOPS) {
    const project = document.createElement("details");
    project.className = "loop-project";
    project.open = true;
    addText(project, "summary", "loop-project-summary", loop.title);

    addText(project, "p", "loop-project-text", loop.summary);
    const repo = addText(project, "p", "loop-project-text", "Repo: ");
    const repoLink = document.createElement("a");
    repoLink.href = loop.repoUrl;
    repoLink.textContent = loop.repoUrl.replace("https://github.com/", "");
    repo.appendChild(repoLink);

    const history = document.createElement("details");
    history.className = "loop-history";
    const historySummary = addText(history, "summary", "loop-history-summary", "History");
    const empty = addText(history, "p", "blog-empty", "The loop has not published a milestone yet.");
    empty.hidden = true;
    const list = addText(history, "ol", "loop-timeline", "");
    project.appendChild(history);

    document.getElementById("loops").appendChild(project);
    showMilestones(loop, list, empty, historySummary);
}
