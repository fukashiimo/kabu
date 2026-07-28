/* 投資判断チェックリスト — 静的サイト版（GitHub Pages 想定）
 *
 * データは localStorage にのみ保存される。サーバーには何も送らないので、
 * 他人がこの URL を開いても空の雛形が見えるだけ。ログインは置いていない。
 */
(function () {
  "use strict";

  var STORE_KEY = "kabu.checklist.v1";

  // ── デフォルトの評価軸 ────────────────────────────────────
  // 米国株を自分で吟味するときの一般的な観点。中身は「評価軸」タブで自由に変更できる。
  var DEFAULT_CRITERIA = [
    { name: "事業の理解度", weight: 5, hint: "この会社が誰から何で儲けているかを、他人に1分で説明できるか。できないなら他が良くても5は付けない。" },
    { name: "売上・利益の成長", weight: 4, hint: "直近数年の売上/EPSの推移。一過性か継続的か。伸びが鈍化しているなら理由は説明できるか。" },
    { name: "利益率と質", weight: 4, hint: "粗利率・営業利益率の水準と方向。営業CFが利益に伴っているか（会計上の利益だけ増えていないか）。" },
    { name: "財務の健全性", weight: 4, hint: "有利子負債とキャッシュ、金利上昇や景気後退に耐えられるか。希薄化（株式発行）の履歴。" },
    { name: "競争優位（堀）", weight: 5, hint: "高い利益率を守っているものは何か。ブランド/スイッチングコスト/ネットワーク効果/コスト優位。値上げしても客が離れない会社か。" },
    { name: "バリュエーション", weight: 5, hint: "PER/PSR/FCF利回りが成長率とリスクに見合うか。「良い会社」と「良い投資先」は別物。" },
    { name: "経営陣と資本配分", weight: 3, hint: "過去のM&Aや自社株買いは株主のためになったか。経営陣の発言と実績は一致しているか。" },
    { name: "今後の材料", weight: 3, hint: "1年以内に想定される具体的なイベント。既に株価に織り込まれていないか。" },
    { name: "リスクの把握度", weight: 4, hint: "何が起きたら損をするかを具体的に列挙でき、その最悪ケースを許容できるか。「リスクが小さい」ではなく「分かっている」が高得点。" },
    { name: "自分のポートフォリオとの整合", weight: 3, hint: "既存の保有と同じリスクに賭けていないか。この1銘柄に置く金額は、ゼロになっても生活が変わらない額か。" },
  ];

  var SCALE_LABELS = { 1: "かなり悪い", 2: "やや悪い", 3: "普通", 4: "良い", 5: "非常に良い" };

  var DECISIONS = [
    { value: "watch", label: "様子見", cls: "" },
    { value: "buy", label: "買い候補", cls: "badge-good" },
    { value: "hold", label: "保有中", cls: "badge-good" },
    { value: "pass", label: "見送り", cls: "badge-bad" },
  ];

  // ── ユーティリティ ────────────────────────────────────────
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function el(id) { return document.getElementById(id); }

  // ── ストレージ ────────────────────────────────────────────
  var state = null;

  function defaultState() {
    return {
      version: 1,
      criteria: DEFAULT_CRITERIA.map(function (c) {
        return { id: uid(), name: c.name, hint: c.hint, weight: c.weight };
      }),
      stocks: [],
    };
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.criteria) || !Array.isArray(parsed.stocks)) {
        return defaultState();
      }
      return parsed;
    } catch (e) {
      console.warn("保存データを読めませんでした。初期状態で起動します。", e);
      return defaultState();
    }
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      alert("保存に失敗しました: " + e.message);
    }
  }

  // ── スコア計算 ────────────────────────────────────────────
  // 未評価(0)の項目は分母から除く。「まだ何も見ていない銘柄」が高得点にならないように、
  // 評価済み件数も一緒に返す。
  function computeScore(stock) {
    var sumW = 0, sumWV = 0, rated = 0, total = 0;
    state.criteria.forEach(function (c) {
      var w = Number(c.weight) || 0;
      if (w <= 0) return;
      total++;
      var entry = stock.scores && stock.scores[c.id];
      var v = entry && Number(entry.value);
      if (v >= 1 && v <= 5) {
        sumW += w;
        sumWV += w * v;
        rated++;
      }
    });
    return {
      score: sumW > 0 ? sumWV / sumW : null,
      rated: rated,
      total: total,
    };
  }

  function scoreClass(score) {
    if (score == null) return "";
    if (score >= 4) return "badge-good";
    if (score >= 3) return "badge-warn";
    return "badge-bad";
  }

  // ── 描画 ──────────────────────────────────────────────────
  var view = { name: "list", stockId: null };

  function render() {
    document.querySelectorAll(".tab").forEach(function (t) {
      t.classList.toggle("is-active", t.dataset.view === view.name);
    });
    var main = el("main");
    if (view.name === "list") main.innerHTML = renderList();
    else if (view.name === "criteria") main.innerHTML = renderCriteria();
    else if (view.name === "data") main.innerHTML = renderData();
    else if (view.name === "stock") main.innerHTML = renderStock();
    main.scrollTop = 0;
  }

  function renderList() {
    var sorted = state.stocks.slice().sort(function (a, b) {
      var sa = computeScore(a).score, sb = computeScore(b).score;
      if (sa == null && sb == null) return 0;
      if (sa == null) return 1;
      if (sb == null) return -1;
      return sb - sa;
    });

    var rows = sorted.map(function (s) {
      var r = computeScore(s);
      var d = DECISIONS.filter(function (x) { return x.value === s.decision; })[0] || DECISIONS[0];
      var pct = r.score ? (r.score / 5) * 100 : 0;
      return '' +
        '<div class="stock-row" data-open="' + s.id + '">' +
          '<div class="stock-main">' +
            '<div><span class="stock-ticker">' + esc(s.ticker || "(未入力)") + '</span>' +
              (s.name ? '<span class="stock-name">' + esc(s.name) + '</span>' : '') + '</div>' +
            (s.thesis ? '<div class="stock-thesis">' + esc(s.thesis) + '</div>' : '') +
          '</div>' +
          '<div class="stock-meta">' +
            '<span class="badge ' + d.cls + '">' + esc(d.label) + '</span>' +
            '<div class="bar"><span style="width:' + pct.toFixed(0) + '%"></span></div>' +
            '<div class="score-box">' +
              '<div class="score-num">' + (r.score ? r.score.toFixed(1) : "—") + '</div>' +
              '<div class="score-den">' + r.rated + " / " + r.total + " 項目</div>" +
            '</div>' +
          '</div>' +
        '</div>';
    }).join("");

    return '' +
      '<div class="section-head">' +
        '<h2>銘柄一覧</h2>' +
        '<span class="sub">総合スコア順。スコアは「自分がどれだけ納得しているか」の集計であって、上昇確率ではありません。</span>' +
        '<button class="btn btn-primary" data-action="new-stock">＋ 銘柄を追加</button>' +
      '</div>' +
      (rows
        ? '<div class="stock-grid">' + rows + "</div>"
        : '<div class="card empty">まだ銘柄がありません。<br>気になっている銘柄を1つ追加して、評価軸に沿って埋めてみてください。</div>');
  }

  function renderStock() {
    var s = state.stocks.filter(function (x) { return x.id === view.stockId; })[0];
    if (!s) { view.name = "list"; return renderList(); }
    var r = computeScore(s);

    var items = state.criteria.map(function (c) {
      var entry = (s.scores && s.scores[c.id]) || {};
      var v = Number(entry.value) || 0;
      var buttons = [1, 2, 3, 4, 5].map(function (n) {
        return '<button data-score="' + c.id + '" data-value="' + n + '" class="' + (v === n ? "is-on" : "") + '">' + n + "</button>";
      }).join("");
      var w = Number(c.weight) || 0;
      return '' +
        '<div class="score-item">' +
          '<div class="score-item-head">' +
            '<span class="c-name">' + esc(c.name) + "</span>" +
            '<span class="badge">重み ' + w + (w === 0 ? "（集計対象外）" : "") + "</span>" +
            (v ? '<span class="badge">' + esc(SCALE_LABELS[v]) + "</span>" : '<span class="badge">未評価</span>') +
          "</div>" +
          (c.hint ? '<div class="c-hint">' + esc(c.hint) + "</div>" : "") +
          '<div class="scale">' + buttons +
            '<button class="scale-clear" data-score="' + c.id + '" data-value="0">クリア</button>' +
            '<span class="scale-legend">1=かなり悪い / 3=普通 / 5=非常に良い</span>' +
          "</div>" +
          '<textarea data-note="' + c.id + '" placeholder="なぜその点数にしたのか。数字や出典があれば具体的に。">' + esc(entry.note || "") + "</textarea>" +
        "</div>";
    }).join("");

    var decisionOpts = DECISIONS.map(function (d) {
      return '<option value="' + d.value + '"' + (s.decision === d.value ? " selected" : "") + ">" + esc(d.label) + "</option>";
    }).join("");

    return '' +
      '<div class="section-head">' +
        '<h2>' + esc(s.ticker || "新しい銘柄") + "</h2>" +
        '<span class="sub">最終更新: ' + esc(s.updatedAt || "—") + "</span>" +
        '<button class="btn" data-action="back">← 一覧へ</button>' +
      "</div>" +

      '<div class="summary-card">' +
        '<div class="score-box" style="text-align:left">' +
          '<div class="score-num">' + (r.score ? r.score.toFixed(1) : "—") + '<span class="score-den"> / 5.0</span></div>' +
          '<div class="score-den">' + r.rated + " / " + r.total + " 項目を評価済み</div>" +
        "</div>" +
        '<div class="summary-note">重み付き平均です。閾値を超えたら買い、という使い方はできません。低い項目の理由を読み返すための入口として使ってください。</div>' +
      "</div>" +

      '<div class="card" style="margin-bottom:20px">' +
        '<div class="row">' +
          '<div class="field"><label>ティッカー</label>' +
            '<input type="text" data-field="ticker" value="' + esc(s.ticker) + '" placeholder="AAPL"></div>' +
          '<div class="field"><label>会社名</label>' +
            '<input type="text" data-field="name" value="' + esc(s.name) + '" placeholder="Apple Inc."></div>' +
          '<div class="field"><label>セクター</label>' +
            '<input type="text" data-field="sector" value="' + esc(s.sector) + '" placeholder="情報技術"></div>' +
          '<div class="field"><label>現時点の判断</label>' +
            '<select data-field="decision">' + decisionOpts + "</select></div>" +
        "</div>" +
        '<div class="field"><label>投資仮説 <span class="help">— この会社の株価が上がるとしたら、その理由は何か。1〜3文で。</span></label>' +
          '<textarea data-field="thesis" placeholder="例: サブスク移行で粗利率が改善し続けるが、市場はまだハード会社として評価している。">' + esc(s.thesis) + "</textarea></div>" +
        '<div class="field"><label>この仮説が間違いだと判断する条件 <span class="help">— 先に決めておくと、後から都合よく理由を書き換えずに済みます。</span></label>' +
          '<textarea data-field="invalidation" placeholder="例: 2四半期連続でサブスク収益の伸びが前年比10%を下回ったら、仮説は崩れたとみなす。">' + esc(s.invalidation) + "</textarea></div>" +
        '<div class="field"><label>反対意見 <span class="help">— この銘柄を売っている人・買わない人は、何を根拠にそう考えているか。</span></label>' +
          '<textarea data-field="bearCase" placeholder="強気材料だけ書いてある欄は、たいてい調べ足りていないサインです。">' + esc(s.bearCase) + "</textarea></div>" +
      "</div>" +

      '<div class="section-head"><h2>評価軸ごとの採点</h2>' +
        '<span class="sub">点数より、その下のメモのほうが後で効いてきます。</span></div>' +
      items +

      '<div class="actions">' +
        '<button class="btn btn-primary" data-action="back">保存して一覧へ</button>' +
        '<button class="btn btn-danger spacer" data-action="delete-stock">この銘柄を削除</button>' +
      "</div>";
  }

  function renderCriteria() {
    var items = state.criteria.map(function (c, i) {
      var opts = [0, 1, 2, 3, 4, 5].map(function (n) {
        return '<option value="' + n + '"' + (Number(c.weight) === n ? " selected" : "") + ">" + n + (n === 0 ? "（無効）" : "") + "</option>";
      }).join("");
      return '' +
        '<div class="criterion-item">' +
          "<div>" +
            '<input type="text" class="c-name-input" data-crit-name="' + c.id + '" value="' + esc(c.name) + '" ' +
              'style="width:100%;padding:6px 9px;border:1px solid var(--border);border-radius:7px;background:var(--bg);font-weight:600">' +
            '<textarea data-crit-hint="' + c.id + '" placeholder="どう見れば高得点なのか、自分向けの覚え書き" ' +
              'style="width:100%;margin-top:6px;padding:6px 9px;border:1px solid var(--border);border-radius:7px;background:var(--bg);min-height:52px;font-size:13px;resize:vertical">' + esc(c.hint || "") + "</textarea>" +
          "</div>" +
          '<div class="weight-pick"><label>重み</label>' +
            '<select data-crit-weight="' + c.id + '" style="padding:6px 9px;border:1px solid var(--border);border-radius:7px;background:var(--bg)">' + opts + "</select></div>" +
          "<div style='display:grid;gap:4px'>" +
            '<button class="btn btn-sm" data-crit-move="' + c.id + '" data-dir="-1"' + (i === 0 ? " disabled" : "") + ">↑</button>" +
            '<button class="btn btn-sm" data-crit-move="' + c.id + '" data-dir="1"' + (i === state.criteria.length - 1 ? " disabled" : "") + ">↓</button>" +
            '<button class="btn btn-sm btn-danger" data-crit-del="' + c.id + '">削除</button>' +
          "</div>" +
        "</div>";
    }).join("");

    return '' +
      '<div class="section-head">' +
        "<h2>評価軸</h2>" +
        '<span class="sub">最初から入っているのは一般的な観点の例です。自分が本当に見ている点に書き換えてください。重み0は集計から除外されます。</span>' +
        '<button class="btn btn-primary" data-action="new-criterion">＋ 評価軸を追加</button>' +
      "</div>" +
      (items || '<div class="card empty">評価軸がありません。</div>') +
      '<div class="actions"><button class="btn" data-action="reset-criteria">初期の評価軸に戻す</button></div>';
  }

  function renderData() {
    var bytes = 0;
    try { bytes = new Blob([localStorage.getItem(STORE_KEY) || ""]).size; } catch (e) { /* noop */ }
    return '' +
      '<div class="section-head"><h2>データ</h2>' +
        '<span class="sub">保存先はこのブラウザの localStorage だけです。サーバーには送信されません。</span></div>' +
      '<div class="card">' +
        "<p>銘柄 " + state.stocks.length + " 件 / 評価軸 " + state.criteria.length + " 件 / 約 " + (bytes / 1024).toFixed(1) + " KB</p>" +
        '<div class="data-actions">' +
          '<button class="btn btn-primary" data-action="export">JSON を書き出す</button>' +
          '<button class="btn" data-action="import">JSON を読み込む</button>' +
          '<button class="btn btn-danger" data-action="wipe">すべて削除</button>' +
        "</div>" +
        '<p style="margin-top:16px;font-size:12.5px;color:var(--muted);line-height:1.7">' +
          "ブラウザのデータを消したり別の端末で開いたりすると内容は引き継がれません。<br>" +
          "残しておきたい記録は定期的に書き出して、手元に保管しておいてください。" +
        "</p>" +
      "</div>";
  }

  // 採点ボタンの選択状態と「未評価/かなり悪い…」バッジだけを差し替える
  function updateScoreItem(item, cid, val) {
    if (!item) return;
    item.querySelectorAll("[data-score]").forEach(function (b) {
      b.classList.toggle("is-on", !b.classList.contains("scale-clear") && Number(b.dataset.value) === val);
    });
    var badge = item.querySelectorAll(".score-item-head .badge")[1];
    if (badge) badge.textContent = val ? SCALE_LABELS[val] : "未評価";
  }

  // 総合スコア欄の再計算
  function updateSummary(stock) {
    var r = computeScore(stock);
    var box = document.querySelector(".summary-card .score-num");
    if (!box) return;
    box.innerHTML = (r.score ? r.score.toFixed(1) : "—") + '<span class="score-den"> / 5.0</span>';
    var den = document.querySelector(".summary-card .score-box > .score-den");
    if (den) den.textContent = r.rated + " / " + r.total + " 項目を評価済み";
  }

  // ── 操作 ──────────────────────────────────────────────────
  function touch(stock) {
    stock.updatedAt = todayISO();
    save();
  }

  function currentStock() {
    return state.stocks.filter(function (x) { return x.id === view.stockId; })[0];
  }

  function openStock(id) {
    view = { name: "stock", stockId: id };
    render();
  }

  function newStock() {
    var s = {
      id: uid(), ticker: "", name: "", sector: "",
      decision: "watch", thesis: "", invalidation: "", bearCase: "",
      scores: {}, createdAt: todayISO(), updatedAt: todayISO(),
    };
    state.stocks.push(s);
    save();
    openStock(s.id);
  }

  function exportJSON() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kabu-checklist-" + todayISO() + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function importJSON() {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(reader.result);
          if (!data || !Array.isArray(data.criteria) || !Array.isArray(data.stocks)) {
            throw new Error("このアプリの書き出しファイルではないようです");
          }
          if (!confirm("現在の内容（銘柄 " + state.stocks.length + " 件）を置き換えます。よろしいですか？")) return;
          state = data;
          save();
          view = { name: "list", stockId: null };
          render();
        } catch (e) {
          alert("読み込めませんでした: " + e.message);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  // クリック処理（イベント委譲）
  document.addEventListener("click", function (ev) {
    var t = ev.target.closest("[data-action], [data-open], [data-score], [data-crit-move], [data-crit-del], .tab");
    if (!t) return;

    if (t.classList.contains("tab")) {
      view = { name: t.dataset.view, stockId: null };
      render();
      return;
    }

    if (t.dataset.open) { openStock(t.dataset.open); return; }

    if (t.dataset.score) {
      var s = currentStock();
      if (!s) return;
      var cid = t.dataset.score;
      var val = Number(t.dataset.value);
      s.scores = s.scores || {};
      s.scores[cid] = s.scores[cid] || {};
      s.scores[cid].value = val;
      touch(s);
      // 全体を描き直すと入力中のメモからフォーカスが外れるので、
      // 押された項目と合計欄だけを更新する
      updateScoreItem(t.closest(".score-item"), cid, val);
      updateSummary(s);
      return;
    }

    if (t.dataset.critMove) {
      var idx = state.criteria.findIndex(function (c) { return c.id === t.dataset.critMove; });
      var to = idx + Number(t.dataset.dir);
      if (idx < 0 || to < 0 || to >= state.criteria.length) return;
      var moved = state.criteria.splice(idx, 1)[0];
      state.criteria.splice(to, 0, moved);
      save();
      render();
      return;
    }

    if (t.dataset.critDel) {
      if (!confirm("この評価軸を削除します。各銘柄に入力済みの点数とメモも消えます。")) return;
      state.criteria = state.criteria.filter(function (c) { return c.id !== t.dataset.critDel; });
      state.stocks.forEach(function (st) { if (st.scores) delete st.scores[t.dataset.critDel]; });
      save();
      render();
      return;
    }

    switch (t.dataset.action) {
      case "new-stock": newStock(); break;
      case "back": view = { name: "list", stockId: null }; render(); break;
      case "delete-stock": {
        var cur = currentStock();
        if (!cur) break;
        if (!confirm((cur.ticker || "この銘柄") + " を削除します。よろしいですか？")) break;
        state.stocks = state.stocks.filter(function (x) { return x.id !== cur.id; });
        save();
        view = { name: "list", stockId: null };
        render();
        break;
      }
      case "new-criterion":
        state.criteria.push({ id: uid(), name: "新しい評価軸", hint: "", weight: 3 });
        save();
        render();
        break;
      case "reset-criteria":
        if (!confirm("評価軸を初期状態に戻します。各銘柄の点数とメモも失われます。")) break;
        state.criteria = defaultState().criteria;
        state.stocks.forEach(function (st) { st.scores = {}; });
        save();
        render();
        break;
      case "export": exportJSON(); break;
      case "import": importJSON(); break;
      case "wipe":
        if (!confirm("すべてのデータを削除します。元に戻せません。よろしいですか？")) break;
        state = defaultState();
        save();
        view = { name: "list", stockId: null };
        render();
        break;
    }
  });

  // テキスト入力（銘柄フィールド・メモ・評価軸）
  document.addEventListener("input", function (ev) {
    var t = ev.target;

    if (t.dataset.field) {
      var s = currentStock();
      if (!s) return;
      s[t.dataset.field] = t.value;
      touch(s);
      return;
    }

    if (t.dataset.note) {
      var st = currentStock();
      if (!st) return;
      st.scores = st.scores || {};
      st.scores[t.dataset.note] = st.scores[t.dataset.note] || {};
      st.scores[t.dataset.note].note = t.value;
      touch(st);
      return;
    }

    if (t.dataset.critName || t.dataset.critHint) {
      var id = t.dataset.critName || t.dataset.critHint;
      var c = state.criteria.filter(function (x) { return x.id === id; })[0];
      if (!c) return;
      if (t.dataset.critName) c.name = t.value; else c.hint = t.value;
      save();
    }
  });

  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.dataset.critWeight) {
      var c = state.criteria.filter(function (x) { return x.id === t.dataset.critWeight; })[0];
      if (c) { c.weight = Number(t.value); save(); }
    }
    if (t.dataset.field === "decision") {
      var s = currentStock();
      if (s) { s.decision = t.value; touch(s); }
    }
  });

  // ── 起動 ──────────────────────────────────────────────────
  state = load();
  render();
})();
