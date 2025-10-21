/* ======== Safe storage (works even if localStorage is blocked) ======== */
const safeStore = (() => {
  let memory = {};
  try {
    const k = "__test__";
    window.localStorage.setItem(k, "1");
    window.localStorage.removeItem(k);
    return {
      get: (key) => window.localStorage.getItem(key),
      set: (key, val) => window.localStorage.setItem(key, val),
    };
  } catch {
    return {
      get: (key) => (key in memory ? memory[key] : null),
      set: (key, val) => { memory[key] = String(val); },
    };
  }
})();

/* ======== Keys & helpers ======== */
const KEYS = {
  yes: "sc_votes_yes",
  no: "sc_votes_no",
  voteOfVisitor: "sc_vote_visitor",
  emails: "sc_emails",
  visitorId: "sc_visitor_id",
};
const $ = (s) => document.querySelector(s);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const toInt = (v) => {
  const n = parseInt(v || "0", 10);
  return Number.isFinite(n) ? n : 0;
};
const readCount = (k) => toInt(safeStore.get(k));
const writeCount = (k, v) => safeStore.set(k, Math.max(0, v|0));

/* unique visitor id (best effort) */
if (!safeStore.get(KEYS.visitorId)) {
  const id = (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).replace(/[^a-z0-9-]/gi,"");
  safeStore.set(KEYS.visitorId, id);
}

function getEmails() {
  try {
    const raw = safeStore.get(KEYS.emails);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}
function setEmails(arr) { safeStore.set(KEYS.emails, JSON.stringify(arr)); }

/* ======== UI wiring ======== */
let barYes, barNo, pctYes, pctNo, countYes, countNo, countTotal;
let btnYes, btnNo, emailForm, emailInput, emailFeedback, emailCount, barConv, convValue, exportBtn;

function cacheEls() {
  barYes = $("#bar-yes");
  barNo = $("#bar-no");
  pctYes = $("#pct-yes");
  pctNo = $("#pct-no");
  countYes = $("#count-yes");
  countNo = $("#count-no");
  countTotal = $("#count-total");
  btnYes = $("#btn-yes");
  btnNo = $("#btn-no");
  emailForm = $("#email-form");
  emailInput = $("#email-input");
  emailFeedback = $("#email-feedback");
  emailCount = $("#email-count");
  barConv = $("#bar-conv");
  convValue = $("#conv-value");
  exportBtn = $("#export-csv");
}

function totals() {
  const yes = readCount(KEYS.yes);
  const no = readCount(KEYS.no);
  return { yes, no, total: yes + no };
}

function render() {
  const { yes, no, total } = totals();
  const pYes = total ? Math.round((yes / total) * 100) : 0;
  const pNo = 100 - pYes;

  if (barYes) barYes.style.width = pYes + "%";
  if (barNo) barNo.style.width = pNo + "%";
  if (pctYes) pctYes.textContent = pYes + "%";
  if (pctNo) pctNo.textContent = pNo + "%";
  if (countYes) countYes.textContent = yes;
  if (countNo) countNo.textContent = no;
  if (countTotal) countTotal.textContent = total;

  const emails = getEmails();
  const conv = total ? clamp(Math.round((emails.length / total) * 100), 0, 100) : 0;
  if (barConv) barConv.style.width = conv + "%";
  if (convValue) convValue.textContent = conv + "%";
  if (emailCount) emailCount.textContent = emails.length;

  const myVote = safeStore.get(KEYS.voteOfVisitor);
  btnYes?.classList.toggle("active", myVote === "yes");
  btnNo?.classList.toggle("active", myVote === "no");
}

function vote(newVote) {
  try {
    const prev = safeStore.get(KEYS.voteOfVisitor); // "yes" | "no" | null
    if (prev === newVote) { render(); return; }

    let y = readCount(KEYS.yes);
    let n = readCount(KEYS.no);

    if (!prev) {
      newVote === "yes" ? y++ : n++;
    } else if (prev === "yes" && newVote === "no") {
      y = Math.max(0, y - 1); n++;
    } else if (prev === "no" && newVote === "yes") {
      n = Math.max(0, n - 1); y++;
    }
    writeCount(KEYS.yes, y);
    writeCount(KEYS.no, n);
    safeStore.set(KEYS.voteOfVisitor, newVote);
  } catch (e) {
    // last-ditch in-memory only
    console.warn("Vote fallback", e);
  }
  render(); // force UI update immediately
}

/* ======== Email capture ======== */
function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((s||"").trim()); }
function onEmailSubmit(e) {
  e?.preventDefault?.();
  const email = (emailInput?.value || "").trim().toLowerCase();
  if (!validEmail(email)) {
    if (emailFeedback) { emailFeedback.textContent = "Please enter a valid email address."; emailFeedback.className = "feedback error"; }
    return;
  }
  const list = getEmails();
  if (!list.includes(email)) setEmails([...list, email]);
  if (emailFeedback) { emailFeedback.textContent = "Thanks! You’re on the early access list."; emailFeedback.className = "feedback success"; }
  if (emailInput) emailInput.value = "";
  if (!safeStore.get(KEYS.voteOfVisitor)) vote("yes"); else render();
}

/* ======== Export ======== */
function downloadCSV(name, rows) {
  const csv = rows.map(r => r.map(v => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
  }).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
}
function exportEmails() {
  const rows = [["email"], ...getEmails().map(e => [e])];
  downloadCSV("safecode_early_access_emails.csv", rows);
}

/* ======== Init ======== */
(function init() {
  // If you forgot defer, this still waits for DOM to be ready.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
function start() {
  cacheEls();
  const y = $("#year"); if (y) y.textContent = new Date().getFullYear();

  btnYes?.addEventListener("click", () => { vote("yes"); location.hash = "#notify"; });
  btnNo?.addEventListener("click", () => { vote("no"); location.hash = "#about"; });
  emailForm?.addEventListener("submit", onEmailSubmit);
  exportBtn?.addEventListener("click", exportEmails);

  // Ensure counters are initialized (prevents NaN)
  if (safeStore.get(KEYS.yes) == null) writeCount(KEYS.yes, 0);
  if (safeStore.get(KEYS.no) == null) writeCount(KEYS.no, 0);

  render();
}
