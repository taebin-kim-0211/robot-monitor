import { watchRobotNews } from "./lib/robot-news-feed.js";
import { activeRobotNewsAlerts } from "./lib/robot-news.js";
const STORAGE_KEY = "robot.seen-news-alerts";
const localHost = location.hostname === "127.0.0.1" || location.hostname === "localhost";
const formatTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function stored() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

const activeAlerts = activeRobotNewsAlerts;

function timeLabel(cell, at) {
  cell.dateTime = at;
  cell.textContent = formatTime.format(Date.parse(at)) + " KST";
}

function createWidget() {
  const widget = document.createElement("aside");
  widget.className = "robot-news-alert-widget";
  widget.setAttribute("aria-label", "로봇 알림");
  widget.innerHTML = `
    <section class="robot-news-alert-card robot-news-alert" hidden>
      <div class="robot-news-alert-top">
        <div class="robot-news-alert-heading"><strong>새 로봇 뉴스</strong><time></time></div>
        <button type="button" class="robot-news-alert-close" aria-label="알림 닫기">×</button>
      </div>
      <div class="robot-news-alert-content">
        <div role="status" class="robot-news-alert-announcement">
          <p class="robot-news-alert-title"></p>
          <p class="robot-news-alert-meta"><span class="robot-news-alert-source"></span></p>
        </div>
        <div class="robot-news-alert-actions">
          <a class="robot-news-alert-link" target="_blank" rel="noopener noreferrer">기사 보기 <span aria-hidden="true">↗</span></a>
          <button type="button" class="robot-news-alert-history-button">최근 알림</button>
          <button type="button" class="robot-news-alert-dismiss-all" title="현재 알림과 대기 중인 알림 모두 닫기">모두 닫기</button>
        </div>
      </div>
    </section>
    <section id="robot-news-alert-history" class="robot-news-alert-card robot-news-alert-history" aria-labelledby="security-history-title" hidden>
      <div class="robot-news-alert-top">
        <div><strong id="security-history-title">최근 로봇 알림</strong><span class="robot-news-alert-period">최근 45분</span></div>
        <button type="button" class="robot-news-alert-close" aria-label="최근 알림 닫기">×</button>
      </div>
      <ul class="robot-news-alert-list"></ul>
    </section>
    <button type="button" class="robot-news-alert-launcher" aria-controls="robot-news-alert-history" hidden>로봇 알림<span></span></button>`;

  const notice = widget.querySelector(".robot-news-alert");
  const history = widget.querySelector(".robot-news-alert-history");
  const launcher = widget.querySelector(".robot-news-alert-launcher");
  const closeNotice = notice.querySelector(".robot-news-alert-close");
  const closeHistory = history.querySelector(".robot-news-alert-close");
  const seen = new Set(stored());
  let recent = [], active;

  function remember(alerts) {
    for (const alert of alerts) seen.add(alert.id);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...new Set([...stored(), ...seen])].slice(-100))); }
    catch { /* The current page still remembers alerts if storage is unavailable. */ }
  }

  function showLauncher() {
    launcher.hidden = Boolean(active) || !history.hidden || localHost && recent.length === 0;
    launcher.querySelector("span").textContent = String(recent.length);
    launcher.setAttribute("aria-label", "최근 로봇 알림 " + recent.length + "건");
  }

  function showNext() {
    if (active || !history.hidden || document.hidden) return;
    const past = new Set(stored());
    active = recent.find(alert => !seen.has(alert.id) && !past.has(alert.id));
    if (active) {
      notice.hidden = false;
      notice.querySelector(".robot-news-alert-title").textContent = active.title;
      notice.querySelector(".robot-news-alert-source").textContent = active.source || "";
      timeLabel(notice.querySelector("time"), active.detectedAt);
      notice.querySelector("a").href = active.url;
      remember([active]);
    }
    showLauncher();
  }

  function populateHistory() {
    const rows = recent.map(alert => {
      const row = document.createElement("li");
      const link = document.createElement("a");
      link.href = alert.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = alert.title;
      const meta = document.createElement("p");
      meta.className = "robot-news-alert-meta";
      const source = document.createElement("span");
      source.textContent = alert.source || "";
      const time = document.createElement("time");
      timeLabel(time, alert.detectedAt);
      meta.append(source, time);
      row.append(link, meta);
      return row;
    });
    history.querySelector("ul").replaceChildren(...rows);
    if (!rows.length) {
      const empty = document.createElement("li");
      empty.textContent = "최근 45분 새 알림 없음";
      history.querySelector("ul").append(empty);
    }
    remember(recent);
  }

  function openHistory() {
    active = null;
    notice.hidden = true;
    history.hidden = false;
    populateHistory();
    showLauncher();
    closeHistory.focus();
  }

  function dismiss() {
    if (!history.hidden) history.hidden = true;
    else {
      active = null;
      notice.hidden = true;
    }
    showNext();
    if (active) closeNotice.focus();
    else if (!launcher.hidden) launcher.focus();
  }

  function dismissAll() {
    remember(recent);
    active = null;
    notice.hidden = true;
    history.hidden = true;
    showLauncher();
    if (!launcher.hidden) launcher.focus();
  }

  launcher.addEventListener("click", openHistory);
  notice.querySelector(".robot-news-alert-history-button").addEventListener("click", openHistory);
  notice.querySelector(".robot-news-alert-dismiss-all").addEventListener("click", dismissAll);
  closeNotice.addEventListener("click", dismiss);
  closeHistory.addEventListener("click", dismiss);
  widget.addEventListener("keydown", event => {
    if (event.key === "Escape" && (active || !history.hidden)) {
      event.preventDefault();
      dismiss();
    }
  });
  document.body.append(widget);

  showLauncher();
  watchRobotNews(data=>{
    const next=activeAlerts(data.alerts);
    if(!history.hidden){recent=next;populateHistory();}else recent=next;
    if(active&&!recent.some(a=>a.id===active.id)){active=null;notice.hidden=true;}
    showNext();showLauncher();
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)showNext();});
}
createWidget();

