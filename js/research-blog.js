(function () {
  "use strict";

  function renderMath(root) {
    if (!window.renderMathInElement || !window.katex) return;
    renderMathInElement(root, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
        { left: "\\(", right: "\\)", display: false },
        { left: "\\[", right: "\\]", display: true },
      ],
      throwOnError: false,
      trust: false,
    });
  }

  function parseMarkdown(markdown) {
    if (!window.marked || !markdown) return "";
    var md = marked;
    if (typeof md.setOptions === "function") {
      md.setOptions({ gfm: true, breaks: true, mangle: false, headerIds: false });
    }
    if (typeof md.parse === "function") return md.parse(markdown);
    if (typeof md === "function") return md(markdown);
    return String(markdown);
  }

  var VIDEO_EXT = /\.(mp4|webm)(?:[?#].*)?$/i;

  // Image syntax pointing at .mp4/.webm becomes a looping muted video.
  // With prefers-reduced-motion it shows controls instead of autoplaying.
  function renderVideos(root) {
    var reduce =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var imgs = root.querySelectorAll("img");
    Array.prototype.forEach.call(imgs, function (img) {
      var src = img.getAttribute("src") || "";
      if (!VIDEO_EXT.test(src)) return;
      var video = document.createElement("video");
      video.className = "post-media";
      video.src = src;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "metadata";
      var label = img.getAttribute("alt") || "";
      if (label) video.setAttribute("aria-label", label);
      if (img.title) video.title = img.title;
      if (reduce) {
        video.controls = true;
      } else {
        video.autoplay = true;
      }
      img.parentNode.replaceChild(video, img);
    });
  }

  function renderMarkdown(htmlContainer, markdown) {
    if (!markdown || !String(markdown).trim()) {
      htmlContainer.innerHTML = "<p><em>(Empty)</em></p>";
      return;
    }
    htmlContainer.innerHTML = parseMarkdown(markdown);
    renderVideos(htmlContainer);
    renderMath(htmlContainer);
  }

  function formatDisplayDate(iso) {
    if (!iso) return "";
    var d = new Date(iso + "T12:00:00");
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }

  function comparePosts(a, b) {
    var da = (a.date || "").localeCompare(b.date || "");
    if (da !== 0) return -da;
    return (b.title || "").localeCompare(a.title || "");
  }

  window.ResearchBlog = {
    renderMarkdown: renderMarkdown,
    renderMath: renderMath,
    formatDisplayDate: formatDisplayDate,
    comparePosts: comparePosts,
  };

  function buildPost(post) {
    var details = document.createElement("details");
    details.className = "blog-post";
    if (post.id) details.id = "post-" + post.id;

    var summary = document.createElement("summary");
    summary.className = "blog-post-summary";

    var titleEl = document.createElement("span");
    titleEl.className = "blog-post-title";
    titleEl.textContent = post.title || "Untitled";

    var meta = document.createElement("span");
    meta.className = "blog-post-meta";
    meta.textContent = formatDisplayDate(post.date);

    summary.appendChild(titleEl);
    summary.appendChild(meta);

    var body = document.createElement("div");
    body.className = "blog-post-body prose";

    details.appendChild(summary);
    details.appendChild(body);
    renderMarkdown(body, post.body || "");
    return details;
  }

  function renderFeed(listEl, data) {
    var posts = ((data && data.posts) || []).slice();
    posts.sort(comparePosts);

    listEl.innerHTML = "";
    if (!posts.length) {
      listEl.innerHTML = '<p class="blog-empty">No posts yet.</p>';
      return;
    }

    posts.forEach(function (post) {
      listEl.appendChild(buildPost(post));
    });
    openForHash();
  }

  // Deep links like #post-<id> should expand that post and scroll to it.
  function openForHash() {
    if (!location.hash) return;
    var target = document.getElementById(location.hash.slice(1));
    if (target && target.tagName === "DETAILS") {
      target.open = true;
      target.scrollIntoView();
    }
  }

  function loadPosts(done) {
    var listEl = document.getElementById("research-posts");
    if (!listEl) return;

    fetch("research-posts.json", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("Could not load research-posts.json (" + res.status + ")");
        return res.json();
      })
      .then(function (data) {
        renderFeed(listEl, data);
        if (typeof done === "function") done(null, data);
      })
      .catch(function (err) {
        listEl.innerHTML =
          '<p class="blog-error">Could not load posts (' + String(err.message || err) + ").</p>";
        if (typeof done === "function") done(err);
      });
  }

  window.ResearchBlog.refresh = function (callback) {
    loadPosts(callback);
  };

  document.addEventListener("DOMContentLoaded", function () {
    loadPosts();
  });
  window.addEventListener("hashchange", openForHash);
})();
