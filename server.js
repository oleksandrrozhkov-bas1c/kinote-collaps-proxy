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

const CLIENT_DL_HELPER = `<script data-name="kinote-dl">
(function(){
  window.__kinoteAudioNames = [];
  window.__kinoteEpisodeAudios = {};
  window.__kinoteSeasons = null;
  window.__kinoteSeriesTitle = '';
  window.__kinoteWantQuality = null;
  window.__kinoteWantAudio = null;
  var isAutoplay = false;
  try {
    var initSp = new URLSearchParams(window.location.search);
    isAutoplay = initSp.get('autoplay') === '1';
    if (initSp.get('q')) window.__kinoteWantQuality = initSp.get('q');
    if (initSp.get('aud')) window.__kinoteWantAudio = initSp.get('aud');
  } catch (_) {}

  function collectAudioNames(opts) {
    try {
      if (opts && isAutoplay) {
        opts.autoplay = true;
      }
      if (opts && window.__kinoteWantQuality && !isNaN(Number(window.__kinoteWantQuality))) {
        opts.quality = Number(window.__kinoteWantQuality);
      }
      if (opts && opts.source && opts.source.audio && Array.isArray(opts.source.audio.names)) {
        window.__kinoteAudioNames = opts.source.audio.names.slice();
      }
      if (opts && opts.playlist && Array.isArray(opts.playlist.seasons)) {
        if (opts.title) window.__kinoteSeriesTitle = String(opts.title);
        var builtSeasons = [];
        opts.playlist.seasons.forEach(function(se) {
          var sNum = Number(se && se.season) || 0;
          var epsArr = [];
          (se.episodes || []).forEach(function(ep) {
            var epAud = (ep && ep.audio && Array.isArray(ep.audio.names)) ? ep.audio.names.slice() : [];
            if (epAud.length) {
              if (ep.hls) {
                var key = ep.hls.split('?')[0];
                window.__kinoteEpisodeAudios[key] = epAud;
              }
              if (!window.__kinoteAudioNames.length) {
                window.__kinoteAudioNames = epAud;
              }
            }
            var eNum = Number(ep && ep.episode) || 0;
            if (eNum > 0 && (ep.download || ep.hls)) {
              epsArr.push({
                episode: eNum,
                title: String((ep && ep.title) || ''),
                download: String((ep && ep.download) || ''),
                hls: String((ep && ep.hls) || ''),
                audioNames: epAud
              });
            }
          });
          if (sNum > 0 && epsArr.length > 0) {
            epsArr.sort(function(a, b) { return a.episode - b.episode; });
            builtSeasons.push({ season: sNum, episodes: epsArr });
          }
        });
        if (builtSeasons.length > 0) {
          builtSeasons.sort(function(a, b) { return a.season - b.season; });
          window.__kinoteSeasons = builtSeasons;
        }
      }
    } catch (_) {}
  }
  window.__kinoteCollectAudio = collectAudioNames;

  function showUnmutePill(app, video) {
    if (document.getElementById('kinote-unmute-btn')) return;
    var btn = document.createElement('button');
    btn.id = 'kinote-unmute-btn';
    btn.type = 'button';
    btn.textContent = '\uD83D\uDD07 \u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0437\u0432\u0443\u043A';
    btn.style.cssText =
      'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483646;' +
      'background:rgba(15,15,20,0.9);color:#ffcc00;border:1px solid rgba(255,204,0,0.7);' +
      'border-radius:999px;padding:9px 18px;font-size:13px;font-weight:800;cursor:pointer;' +
      'font-family:-apple-system,BlinkMacSystemFont,"Inter",sans-serif;' +
      'box-shadow:0 8px 24px rgba(0,0,0,0.75);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
    var hide = function() { if (btn.parentNode) btn.remove(); };
    btn.onclick = function(e) {
      e.stopPropagation();
      try {
        if (video) { video.muted = false; video.volume = 1; }
        if (app && typeof app.mute === 'function') app.mute(false);
        if (app && typeof app.volume === 'function') app.volume(1);
        if (video && video.paused) {
          var rp = video.play();
          if (rp && typeof rp.catch === 'function') rp.catch(function(){});
        }
      } catch (_) {}
      hide();
    };
    if (video) {
      video.addEventListener('volumechange', function() {
        if (!video.muted && video.volume > 0) hide();
      });
    }
    document.body.appendChild(btn);
  }

  window.__kinoteAfterMake = function(app) {
    window.__kinoteApp = app;
    var streamState = {
      qualities: [],
      activeQuality: null,
      audios: [],
      activeAudio: 0,
      changeQualityFn: null
    };

    function emitStreamInfo() {
      try {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({
            type: 'kinote_stream_info',
            qualities: streamState.qualities.slice(),
            activeQuality: streamState.activeQuality,
            audios: streamState.audios.slice(),
            activeAudio: streamState.activeAudio
          }, '*');
        }
      } catch (_) {}
    }
    window.__kinoteEmitStreamInfo = emitStreamInfo;

    function applyQuality(val) {
      if (val === undefined || val === null || val === '') return;
      window.__kinoteWantQuality = val;
      try {
        var list = streamState.qualities;
        var target = val;
        if (list.length) {
          var found = list.find(function(q) { return String(q) === String(val) || Number(q) === Number(val); });
          if (found !== undefined) target = found;
        }
        var setObj = app && app.cp && app.cp.settings;
        if (setObj && typeof setObj.selectQuality === 'function') {
          setObj.selectQuality(target);
        } else if (typeof streamState.changeQualityFn === 'function') {
          streamState.changeQualityFn(target);
          if (app && typeof app.updateQuality === 'function') app.updateQuality(target);
        }
        streamState.activeQuality = target;
        emitStreamInfo();
      } catch (_) {}
    }
    window.__kinoteApplyQuality = applyQuality;

    function applyAudio(idxOrName) {
      if (idxOrName === undefined || idxOrName === null || idxOrName === '') return;
      window.__kinoteWantAudio = idxOrName;
      try {
        var list = (app && app.source && Array.isArray(app.source.audioList) && app.source.audioList.length)
          ? app.source.audioList
          : streamState.audios;
        if (!list || !list.length) return;
        var idx = -1;
        if (typeof idxOrName === 'number' && idxOrName >= 0 && idxOrName < list.length) {
          idx = idxOrName;
        } else {
          idx = list.findIndex(function(nm) { return String(nm) === String(idxOrName); });
          if (idx < 0 && !isNaN(Number(idxOrName))) {
            var n = parseInt(idxOrName, 10);
            if (n >= 0 && n < list.length) idx = n;
          }
        }
        if (idx < 0) return;
        if (app && app.source) {
          app.source.audio = idx;
        }
        var setObj = app && app.cp && app.cp.settings;
        if (setObj && typeof setObj.markSound === 'function') {
          setObj.markSound(idx, list[idx]);
        }
        streamState.activeAudio = idx;
        emitStreamInfo();
      } catch (_) {}
    }
    window.__kinoteApplyAudio = applyAudio;

    function syncFromPlayer() {
      try {
        var setObj = app && app.cp && app.cp.settings;
        if (setObj) {
          if (Array.isArray(setObj.qualities) && setObj.qualities.length) {
            streamState.qualities = setObj.qualities.slice();
          }
          if (setObj.currentQuality && setObj.currentQuality !== '-') {
            streamState.activeQuality = setObj.currentQuality;
          }
          if (typeof setObj.changeQuality === 'function') {
            streamState.changeQualityFn = setObj.changeQuality;
          }
        }
        if (app && app.source && Array.isArray(app.source.audioList) && app.source.audioList.length) {
          streamState.audios = app.source.audioList.slice();
          if (typeof app.source.originalAudio === 'number' && typeof app.source.audioIndexFromOriginal === 'function') {
            var curA = app.source.audioIndexFromOriginal(app.source.originalAudio);
            if (curA >= 0) streamState.activeAudio = curA;
          }
        } else if (!streamState.audios.length && Array.isArray(window.__kinoteAudioNames) && window.__kinoteAudioNames.length) {
          streamState.audios = window.__kinoteAudioNames.filter(function(n) { return n && n !== 'delete'; });
        }
        if (streamState.qualities.length || streamState.audios.length) {
          emitStreamInfo();
        }
      } catch (_) {}
    }

    try {
      if (app && app.source && typeof app.source.on === 'function') {
        app.source.on('quality', function(qObj) {
          if (!qObj) return;
          if (Array.isArray(qObj.list)) streamState.qualities = qObj.list.slice();
          if (qObj.active !== undefined) streamState.activeQuality = qObj.active;
          if (typeof qObj.change === 'function') streamState.changeQualityFn = qObj.change;
          if (window.__kinoteWantQuality !== null) {
            var wq = window.__kinoteWantQuality;
            window.__kinoteWantQuality = null;
            applyQuality(wq);
          } else {
            emitStreamInfo();
          }
        });
        app.source.on('levelSwitch', function(lvlIdx) {
          var setObj = app && app.cp && app.cp.settings;
          if (setObj && setObj.currentQuality && setObj.currentQuality !== '-') {
            streamState.activeQuality = setObj.currentQuality;
          } else if (streamState.qualities[lvlIdx] !== undefined) {
            streamState.activeQuality = streamState.qualities[lvlIdx];
          }
          emitStreamInfo();
        });
        app.source.on('audioList', function(list) {
          if (Array.isArray(list)) streamState.audios = list.slice();
          if (typeof app.source.defaultAudio === 'number' && app.source.defaultAudio >= 0) {
            streamState.activeAudio = app.source.defaultAudio;
          }
          if (window.__kinoteWantAudio !== null) {
            var wa = window.__kinoteWantAudio;
            window.__kinoteWantAudio = null;
            setTimeout(function() { applyAudio(wa); }, 60);
          } else {
            emitStreamInfo();
          }
        });
        app.source.on('audioSwitch', function(idx) {
          if (typeof idx === 'number' && idx >= 0) streamState.activeAudio = idx;
          emitStreamInfo();
        });
      }
    } catch (_) {}

    setTimeout(syncFromPlayer, 250);
    setTimeout(syncFromPlayer, 1000);
    setTimeout(syncFromPlayer, 2500);

    var kicked = false;
    function runPlay(forceNow) {
      if (!forceNow && kicked) return;
      kicked = true;
      setTimeout(function() {
        try {
          var v = document.querySelector('#player video');
          if (!v) return;
          if (!v.paused && !v.muted) return;
          if (!v.paused && v.muted) { showUnmutePill(app, v); return; }
          if (forceNow && typeof app.play === 'function') app.play();
          var p = v.play();
          if (p && typeof p.catch === 'function') {
            p.catch(function() {
              try {
                v.muted = true;
                if (typeof app.play === 'function') app.play();
                var p2 = v.play();
                if (p2 && typeof p2.then === 'function') {
                  p2.then(function() { showUnmutePill(app, v); }).catch(function(){});
                } else {
                  showUnmutePill(app, v);
                }
              } catch (_) {}
            });
          }
        } catch (_) {}
      }, forceNow ? 120 : 450);
    }
    window.__kinoteRunPlay = function() { runPlay(true); };
    if (isAutoplay || window.__kinotePendingPlay) {
      try {
        if (typeof app.once === 'function') app.once('ready', function() { runPlay(false); });
      } catch (_) {}
      setTimeout(function() { runPlay(false); }, 1200);
    }
  };

  window.addEventListener('message', function(ev) {
    try {
      var d = ev && ev.data;
      if (d === 'kinote_play' || (d && d.type === 'kinote_play')) {
        window.__kinotePendingPlay = true;
        if (window.__kinoteRunPlay) window.__kinoteRunPlay();
      } else if (d === 'kinote_pause' || (d && d.type === 'kinote_pause')) {
        window.__kinotePendingPlay = false;
        if (window.__kinoteApp && typeof window.__kinoteApp.pause === 'function') {
          window.__kinoteApp.pause();
        }
        var v = document.querySelector('#player video');
        if (v && !v.paused) v.pause();
      } else if (d && d.type === 'kinote_set_quality') {
        if (window.__kinoteApplyQuality) window.__kinoteApplyQuality(d.value);
      } else if (d && d.type === 'kinote_set_audio') {
        if (window.__kinoteApplyAudio) window.__kinoteApplyAudio(d.index !== undefined ? d.index : d.name);
      } else if (d && d.type === 'kinote_get_stream_info') {
        if (window.__kinoteEmitStreamInfo) window.__kinoteEmitStreamInfo();
      }
    } catch (_) {}
  });

  function ensureStyles() {
    if (document.getElementById('kinote-dl-style')) return;
    var st = document.createElement('style');
    st.id = 'kinote-dl-style';
    st.textContent =
      '#kinote-dl-bg{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.78);' +
      'backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;' +
      'font-family:-apple-system,BlinkMacSystemFont,"Inter",sans-serif;color:#fff;}' +
      '#kinote-dl-box{width:100%;max-width:360px;background:#141419;border:1px solid rgba(255,204,0,0.3);' +
      'border-radius:16px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,0.85);}' +
      '#kinote-dl-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;}' +
      '#kinote-dl-title{font-size:16px;font-weight:800;color:#fff;}' +
      '#kinote-dl-x{background:none;border:none;color:#888;font-size:20px;cursor:pointer;padding:2px 6px;line-height:1;}' +
      '#kinote-dl-x:hover{color:#fff;}' +
      '.kdl-field{margin-bottom:12px;}' +
      '.kdl-label{display:block;font-size:11px;font-weight:700;color:#999;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:5px;}' +
      '.kdl-sel{width:100%;padding:10px 12px;border-radius:10px;background:#0a0a0e;color:#fff;border:1px solid rgba(255,255,255,0.14);font-size:14px;font-weight:700;outline:none;}' +
      '.kdl-sel:focus{border-color:#ffcc00;}' +
      '.kdl-btn{width:100%;padding:12px;border-radius:11px;border:none;background:linear-gradient(135deg,#ffcc00,#e6a800);' +
      'color:#000;font-size:14px;font-weight:900;cursor:pointer;margin-top:4px;}' +
      '.kdl-btn:disabled{opacity:0.6;cursor:wait;}' +
      '.kdl-status{font-size:12px;color:#ffcc00;margin-top:10px;line-height:1.4;text-align:center;min-height:16px;}' +
      '.kdl-sub{font-size:11px;color:#888;margin-top:6px;text-align:center;}';
    document.head.appendChild(st);
  }

  function closeModal() {
    var el = document.getElementById('kinote-dl-bg');
    if (el) el.remove();
  }

  function triggerDownload(finalUrl) {
    // Синхронный переход внутри клика сохраняет user-gesture Chrome и не открывает новую вкладку
    // (при Content-Disposition: attachment браузер остаётся на плеере и сразу запускает загрузку)
    var a = document.createElement('a');
    a.href = finalUrl;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function() { if (a.parentNode) a.remove(); }, 1000);
  }

  function parseM3u8(text) {
    var lines = text.split(/\\r?\\n/);
    var videos = [];
    var audios = [];
    var trackRe = /-([va]\\d+)\\.m3u8/;
    var resRe = /RESOLUTION=(\\d+)x(\\d+)/;
    var seenV = {};
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line.indexOf('#EXT-X-STREAM-INF:') === 0) {
        var rm = line.match(resRe);
        var next = lines[i + 1] || '';
        var tm = next.match(trackRe);
        if (rm && tm && !seenV[tm[1]]) {
          seenV[tm[1]] = true;
          var w = parseInt(rm[1], 10);
          var h = parseInt(rm[2], 10);
          var label = w >= 1800 ? '1080p (Full HD)' : (w >= 1200 ? '720p (HD)' : (w >= 800 ? '480p' : '360p'));
          videos.push({ id: tm[1], width: w, height: h, label: label + ' (' + w + 'x' + h + ')' });
        }
        i++;
      } else if (line.indexOf('#EXT-X-MEDIA:') === 0) {
        var am = line.match(trackRe);
        if (am && audios.indexOf(am[1]) === -1) audios.push(am[1]);
      }
    }
    videos.sort(function(a, b) { return b.width - a.width; });
    return { videos: videos, audios: audios };
  }

  function openDownloadModal(rawDlUrl) {
    ensureStyles();
    closeModal();

    var dlObj;
    try { dlObj = new URL(rawDlUrl); } catch (_) { triggerDownload(rawDlUrl); return; }
    var m3u8Url = dlObj.searchParams.get('m') || '';
    var audioNames = window.__kinoteAudioNames || [];
    if (m3u8Url) {
      var baseKey = m3u8Url.split('?')[0];
      if (window.__kinoteEpisodeAudios && window.__kinoteEpisodeAudios[baseKey]) {
        audioNames = window.__kinoteEpisodeAudios[baseKey];
      }
    }

    var bg = document.createElement('div');
    bg.id = 'kinote-dl-bg';
    bg.innerHTML =
      '<div id="kinote-dl-box">' +
        '<div id="kinote-dl-head">' +
          '<span id="kinote-dl-title">Скачать видео (MP4)</span>' +
          '<button type="button" id="kinote-dl-x">&times;</button>' +
        '</div>' +
        '<div id="kinote-dl-body"><div class="kdl-status">Загрузка списка качеств и озвучек...</div></div>' +
      '</div>';
    bg.onclick = function(e) { if (e.target === bg) closeModal(); };
    document.body.appendChild(bg);
    document.getElementById('kinote-dl-x').onclick = closeModal;

    var body = document.getElementById('kinote-dl-body');
    if (!m3u8Url) {
      body.innerHTML = '<div class="kdl-status">Подготовка MP4... Скачивание начнётся через несколько секунд.</div>';
      triggerDownload(rawDlUrl);
      return;
    }

    fetch(m3u8Url).then(function(r) { return r.text(); }).then(function(text) {
      var parsed = parseM3u8(text);
      var html = '';
      if (parsed.videos.length > 0) {
        html += '<div class="kdl-field"><label class="kdl-label">Качество</label><select id="kdl-v" class="kdl-sel">';
        parsed.videos.forEach(function(v) {
          html += '<option value="' + v.id + '">' + v.label + '</option>';
        });
        html += '</select></div>';
      }
      var validAudios = parsed.audios.map(function(aid, idx) {
        return { id: aid, name: audioNames[idx] || ('Дорожка ' + (idx + 1)) };
      }).filter(function(a) { return a.name !== 'delete'; });

      if (validAudios.length > 0) {
        html += '<div class="kdl-field"><label class="kdl-label">Озвучка</label><select id="kdl-a" class="kdl-sel">';
        validAudios.forEach(function(a) {
          var safe = String(a.name).replace(/</g, '&lt;').replace(/>/g, '&gt;');
          html += '<option value="' + a.id + '">' + safe + '</option>';
        });
        html += '</select></div>';
      }
      html += '<button type="button" class="kdl-btn" id="kdl-go">Скачать MP4</button>';
      html += '<div class="kdl-status" id="kdl-st"></div>';
      html += '<div class="kdl-sub">Без рекламы и лишних вкладок</div>';
      body.innerHTML = html;

      var goBtn = document.getElementById('kdl-go');
      var stEl = document.getElementById('kdl-st');
      goBtn.onclick = function() {
        var u = new URL(rawDlUrl);
        var vs = document.getElementById('kdl-v');
        var as = document.getElementById('kdl-a');
        if (vs && vs.value) u.searchParams.set('video', vs.value);
        if (as && as.value) u.searchParams.set('audio', as.value);
        var finalHref = u.toString();
        goBtn.disabled = true;
        goBtn.textContent = 'Подготовка файла...';
        stEl.innerHTML = 'Сервер собирает MP4 (5–10 сек)...<br><a href="' + finalHref.replace(/"/g, '&quot;') + '" target="_blank" rel="noopener" style="color:#fff;text-decoration:underline;font-size:11px;display:inline-block;margin-top:6px;">Не началось? Открыть напрямую ↗</a>';
        triggerDownload(finalHref);
        setTimeout(function() {
          if (goBtn) { goBtn.disabled = false; goBtn.textContent = 'Скачать ещё раз'; }
        }, 8000);
      };
    }).catch(function() {
      body.innerHTML = '<div class="kdl-status">Подготовка MP4... Скачивание начнётся автоматически через 5–10 сек.</div>';
      triggerDownload(rawDlUrl);
    });
  }

  var origOpen = window.open;
  window.open = function(url, target) {
    if (typeof url === 'string' && url.indexOf('dl.showvid.ws') !== -1) {
      var audioNames = window.__kinoteAudioNames || [];
      try {
        var dlObj = new URL(url);
        var m3 = dlObj.searchParams.get('m') || '';
        var baseKey = m3.split('?')[0];
        if (baseKey && window.__kinoteEpisodeAudios && window.__kinoteEpisodeAudios[baseKey]) {
          audioNames = window.__kinoteEpisodeAudios[baseKey];
        }
        var title = dlObj.searchParams.get('title') || document.title || 'video';
        if (window.top && window.top !== window) {
          var curS = null, curE = null;
          if (window.__kinoteSeasons && baseKey) {
            window.__kinoteSeasons.forEach(function(se) {
              se.episodes.forEach(function(ep) {
                var epKey = ep.hls ? ep.hls.split('?')[0] : '';
                if (epKey && epKey === baseKey) { curS = se.season; curE = ep.episode; }
              });
            });
          }
          window.top.postMessage({
            type: 'kinote_download',
            url: url,
            title: title,
            seriesTitle: window.__kinoteSeriesTitle || title,
            audioNames: audioNames,
            seasons: window.__kinoteSeasons || null,
            currentSeason: curS,
            currentEpisode: curE
          }, '*');
          return null;
        }
      } catch (_) {}
      openDownloadModal(url);
      return null;
    }
    return origOpen ? origOpen.apply(window, arguments) : null;
  };
})();
</script>`;

function patchCollapsHtml(html) {
  let out = html;

  // 1. Полностью убираем рекламную конфигурацию (pre-roll, mid-roll, post-roll, download ads)
  out = out.replace(
    /<script[^>]*data-name=["']ad["'][^>]*>[\s\S]*?<\/script>/i,
    '<script data-name="ad">var adsConfig = {};</script>'
  );
  out = out.replace(/adsConfig\s*=\s*\{[\s\S]+?\};/, "adsConfig = {};");

  // 2. Внедряем наш хелпер скачивания (без новой вкладки + выбор качества/озвучки)
  out = out.replace(/<\/head>/i, CLIENT_DL_HELPER + "\n</head>");

  // 3. Сохраняем названия озвучек и подключаем автозапуск при autoplay=1
  out = out.replace(
    /app\s*=\s*VenomPlayer\.make\(opts\);/,
    "if(window.__kinoteCollectAudio)window.__kinoteCollectAudio(opts); app = VenomPlayer.make(opts); if(window.__kinoteAfterMake)window.__kinoteAfterMake(app);"
  );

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
            downloadModalInjected: patched.includes("kinote-dl")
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
