import http from "node:http";

const PORT = parseInt(process.env.PORT || "3000", 10);
const PROXY_TOKEN = (process.env.PROXY_TOKEN || "").trim();
const DEFAULT_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function isAllowedCollapsHost(hostname) {
  const h = (hostname || "").toLowerCase();
  return (
    h === "ortified.ws" ||
    h.endsWith(".ortified.ws") ||
    h === "variyt.ws" ||
    h.endsWith(".variyt.ws") ||
    h.includes("collaps")
  );
}

function patchCollapsHtml(html) {
  let out = html;

  // 1. Полностью убираем рекламную конфигурацию (pre-roll, mid-roll, post-roll, download ads)
  out = out.replace(
    /<script[^>]*data-name=["']ad["'][^>]*>[\s\S]*?<\/script>/i,
    '<script data-name="ad">var adsConfig = {};</script>'
  );
  out = out.replace(/adsConfig\s*=\s*\{[\s\S]+?\};/, "adsConfig = {};");

  // 2. При клике на "Скачать" сразу открываем выбор качества и озвучки (без окна рекламы)
  const dlHook =
    "app = VenomPlayer.make(opts);" +
    "try{if(app&&app.cp&&app.cp.download){" +
    "app.cp.download.onConfirmed=null;" +
    "app.cp.download._action=function(hideFold){" +
    'if(typeof hideFold==="function")hideFold();' +
    "var names=(app.config&&app.config.source&&app.config.source.audio&&app.config.source.audio.names)||[];" +
    "this.startLoad(function(err){if(app.cp&&app.cp.message)app.cp.message.show(err);},names);" +
    "};}}catch(_){}";

  out = out.replace(/app\s*=\s*VenomPlayer\.make\(opts\);/, dlHook);
  return out;
}

async function fetchCollapsHtml(rawUrl, reqHeaders) {
  const target = new URL(rawUrl);
  if (!["http:", "https:"].includes(target.protocol) || !isAllowedCollapsHost(target.hostname)) {
    throw Object.assign(new Error("Forbidden host"), { statusCode: 403 });
  }
  if (!target.searchParams.has("host")) {
    target.searchParams.set("host", "linkpp.ink");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const resp = await fetch(target.toString(), {
      headers: {
        "User-Agent": reqHeaders["user-agent"] || DEFAULT_UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": reqHeaders["accept-language"] || "ru-RU,ru;q=0.9,en;q=0.8",
        "Referer": "https://linkpp.ink/"
      },
      redirect: "follow",
      signal: controller.signal
    });
    const html = await resp.text();
    return { status: resp.status, html, targetUrl: target.toString() };
  } finally {
    clearTimeout(timer);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (url.pathname === "/" || url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, service: "kinote-collaps-proxy" }));
      return;
    }

    // Диагностика: проверяем, принимает ли Collaps IP-адрес Render
    if (url.pathname === "/test") {
      const result = await fetchCollapsHtml("https://api.ortified.ws/embed/movie/180?host=linkpp.ink", req.headers);
      const patched = patchCollapsHtml(result.html);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify(
          {
            ok: result.status === 200 && patched.includes("VenomPlayer"),
            upstreamStatus: result.status,
            hasPlayer: patched.includes("VenomPlayer"),
            hasDownloadBtn: patched.includes("dl.showvid.ws"),
            adsRemoved: !patched.includes("distribrey.com"),
            downloadHookInjected: patched.includes("this.startLoad")
          },
          null,
          2
        )
      );
      return;
    }

    if (url.pathname === "/collaps") {
      if (PROXY_TOKEN && url.searchParams.get("token") !== PROXY_TOKEN) {
        res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Forbidden");
        return;
      }

      const rawUrl = url.searchParams.get("url");
      if (!rawUrl) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Missing url");
        return;
      }

      let fallbackUrl = rawUrl;
      try {
        const u = new URL(rawUrl);
        if (!u.searchParams.has("host")) u.searchParams.set("host", "linkpp.ink");
        fallbackUrl = u.toString();
      } catch (_) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Invalid url");
        return;
      }

      try {
        const result = await fetchCollapsHtml(rawUrl, req.headers);
        // Если Collaps вернул не 200 (например 422), автоматически откатываемся на прямой плеер
        if (result.status !== 200 || !result.html.includes("VenomPlayer")) {
          res.writeHead(302, { Location: fallbackUrl, "Cache-Control": "no-store" });
          res.end();
          return;
        }

        const patched = patchCollapsHtml(result.html);
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Access-Control-Allow-Origin": "*"
        });
        res.end(patched);
      } catch (e) {
        if (e && e.statusCode === 403) {
          res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Forbidden host");
          return;
        }
        // При любой сетевой ошибке — плавный фоллбек на прямой Collaps
        res.writeHead(302, { Location: fallbackUrl, "Cache-Control": "no-store" });
        res.end();
      }
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal error");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`kinote-collaps-proxy listening on port ${PORT}`);
});
