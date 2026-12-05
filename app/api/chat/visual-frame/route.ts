export async function GET(request: Request) {
  const url = new URL(request.url);
  const theme = url.searchParams.get("theme") === "dark" ? "dark" : "light";
  const bg = theme === "dark" ? "hsl(240 2% 24%)" : "#ffffff";
  const fg = theme === "dark" ? "hsl(0 0% 95%)" : "hsl(240 6% 10%)";
  const muted = theme === "dark" ? "hsl(0 0% 65%)" : "hsl(240 4% 46%)";
  const grid = theme === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)";

  const html = `<!doctype html>
<html lang="en" class="${theme}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>GeoRetina Visual Frame</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: ${bg}; color: ${fg}; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; overflow: hidden; }
    #root { width: 100%; height: 100%; padding: 12px 16px; display: flex; flex-direction: column; justify-content: center; }
    .title { font-size: 13px; font-weight: 600; margin-bottom: 8px; }
    .rows { display: flex; flex-direction: column; gap: 8px; width: 100%; }
    .row { display: grid; grid-template-columns: 140px 1fr 64px; align-items: center; gap: 10px; font-size: 12px; }
    .label { color: ${fg}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: right; }
    .track { height: 18px; background: ${grid}; border-radius: 4px; overflow: hidden; }
    .fill { height: 100%; border-radius: 4px; transition: width 0.35s ease; }
    .val { color: ${muted}; font-variant-numeric: tabular-nums; font-size: 11px; }
    .axis { margin-top: 8px; text-align: center; font-size: 11px; color: ${muted}; }
    svg.line { width: 100%; height: calc(100% - 26px); display: block; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    (function () {
      var root = document.getElementById("root");
      function esc(s) {
        return String(s == null ? "" : s)
          .replace(/&/g, "&amp;").replace(/</g, "&lt;")
          .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      }
      function render(payload) {
        if (!payload || typeof payload !== "object") return;
        var bars = Array.isArray(payload.bars) ? payload.bars : [];
        var maxV = Math.max(1, Number(payload.maxValue || 0) || Math.max.apply(null, bars.map(function (b) { return Number(b.value) || 0; }).concat([1])));
        var unit = payload.unitSuffix != null ? String(payload.unitSuffix) : ((payload.xAxisLabel || "").indexOf("%") >= 0 ? "%" : "");
        var html = "";
        if (payload.title) html += '<div class="title">' + esc(payload.title) + '</div>';
        if (payload.chartType === "line" && bars.length > 1) {
          var w = 640, h = 210, pl = 42, pr = 16, pt = 14, pb = 28;
          var pts = bars.map(function (b, idx) {
            var x = pl + (idx / Math.max(1, bars.length - 1)) * (w - pl - pr);
            var y = pt + (1 - Math.max(0, Math.min(1, (Number(b.value) || 0) / maxV))) * (h - pt - pb);
            return x.toFixed(1) + "," + y.toFixed(1);
          }).join(" ");
          html += '<svg class="line" viewBox="0 0 ' + w + ' ' + h + '">';
          html += '<polyline fill="none" stroke="' + esc(bars[0].color || "#397D49") + '" stroke-width="2.5" points="' + pts + '" />';
          bars.forEach(function (b, idx) {
            var x = pl + (idx / Math.max(1, bars.length - 1)) * (w - pl - pr);
            var y = pt + (1 - Math.max(0, Math.min(1, (Number(b.value) || 0) / maxV))) * (h - pt - pb);
            html += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.5" fill="' + esc(b.color || "#397D49") + '"><title>' + esc(b.label + ": " + (b.displayValue || (b.value + unit))) + '</title></circle>';
          });
          html += '</svg>';
        } else {
          html += '<div class="rows">';
          bars.forEach(function (b) {
            var pct = Math.max(2, Math.min(100, ((Number(b.value) || 0) / maxV) * 100));
            var txt = b.displayValue || (Number(b.value).toFixed(1) + unit);
            html += '<div class="row"><div class="label" title="' + esc(b.label) + '">' + esc(b.label) + '</div><div class="track"><div class="fill" style="width:' + pct.toFixed(2) + '%;background:' + esc(b.color || "#397D49") + '"></div></div><div class="val">' + esc(txt) + '</div></div>';
          });
          html += '</div>';
        }
        if (payload.xAxisLabel) html += '<div class="axis">' + esc(payload.xAxisLabel) + '</div>';
        root.innerHTML = html;
      }
      window.addEventListener("message", function (ev) {
        if (ev && ev.data && ev.data.type === "georetina:render-visual") {
          render(ev.data.payload);
        }
      });
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "georetina:visual-frame-ready" }, "*");
      }
    })();
  </script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, max-age=300",
      "X-Frame-Options": "SAMEORIGIN",
    },
  });
}
