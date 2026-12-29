// Ghanti: dikkatein aur admin ke message. Padha/hataya restaurant ke Firebase mein, isliye har device par ek jaisa
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getFirestore, doc, collection, getDocs, setDoc, updateDoc, deleteField, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { MAIN_CONFIG } from "./main-config.js";
import { esc, istDay } from "./common.js";

const $ = id => document.getElementById(id);
const SOLVED_FOR = 5 * 60000;
let ref = null, state = {}, ready = false, notices = [];
const now = {}; // key -> { message (null = theek), solved }

const save = (key, value) => {
  if (value) state[key] = value; else delete state[key];
  updateDoc(ref, { ["items." + key]: value || deleteField() }).catch(x => console.warn(x));
};
export function set(key, message, solved) { now[key] = { message, solved }; apply(); }

// abhi ki haalat ko save ki hui haalat se milao
function apply() {
  if (ready) {
    for (const [key, { message, solved }] of Object.entries(now)) {
      const old = state[key];
      if (message) {
        if (!old || !old.open) save(key, { open: true, text: message });
        else if (old.text !== message) save(key, { ...old, text: message });
      } else if (old?.open) save(key, { open: false, text: solved, solvedAt: Date.now() });
    }
    for (const [key, e] of Object.entries(state)) if (e.solvedAt && Date.now() - e.solvedAt > SOLVED_FOR) save(key, null);
  }
  draw();
}
function visible() {
  const t = Date.now(), list = [];
  for (const [key, e] of Object.entries(state)) {
    if (key.startsWith("m_")) continue;
    // X dabaya par dikkat bani hai to agle din phir dikhe
    if (e.open && e.closedAt && istDay(e.closedAt) === istDay(t)) continue;
    list.push({ key, text: e.text, problem: e.open, unread: !e.readAt });
  }
  for (const n of notices) {
    const e = state["m_" + n.id] || {};
    if (e.closedAt || (n.until && n.until.toMillis() < t) || (n.keepDays && e.readAt && t - e.readAt > n.keepDays * 86400000)) continue;
    list.push({ key: "m_" + n.id, text: n.text, unread: !e.readAt });
  }
  return list;
}
function draw() {
  const list = visible(), count = list.filter(x => x.problem || x.unread).length;
  $("bellCount").textContent = count; $("bellCount").classList.toggle("hide", !count);
  $("notes").innerHTML = list.map(x => `<div style="display:flex;gap:8px;align-items:flex-start;border-radius:10px;padding:8px;margin-top:6px;background:${x.problem ? "#fdecec" : "#f3f6f8"}">
    <span style="flex:1;color:inherit">${esc(x.text)}</span><button type="button" data-x="${esc(x.key)}" aria-label="Hatayein" style="background:none;color:#68758b;padding:0 4px;margin:0">✕</button></div>`).join("")
    || `<span>Koi nayi notification nahi.</span>`;
}
const open = show => { $("bellMenu").classList.toggle("hide", !show); $("bellBtn").setAttribute("aria-expanded", show); };
function markRead() {
  if (!ready) return;
  visible().filter(x => x.unread).forEach(x => save(x.key, { ...state[x.key], readAt: Date.now() }));
  draw();
}

export function init(db, projectId) {
  ref = doc(db, "meta", "notify"); $("bell").classList.remove("hide");
  setDoc(ref, {}, { merge: true }).then(() => onSnapshot(ref, s => { state = { ...s.data()?.items }; ready = true; apply(); }))
    .catch(x => console.warn(x));
  const main = getApps().find(a => a.name === "notices") || initializeApp(MAIN_CONFIG, "notices");
  const load = () => getDocs(query(collection(getFirestore(main), "notices"), where("to", "in", ["all", projectId])))
    .then(s => { notices = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.created.toMillis() - a.created.toMillis()); draw(); })
    .catch(x => console.warn(x));
  load(); setInterval(load, 10 * 60000); setInterval(apply, 30000);
  $("bellBtn").onclick = () => { const show = $("bellMenu").classList.contains("hide"); $("accMenu").classList.add("hide"); open(show); if (show) markRead(); };
  $("bellMenu").onclick = e => {
    e.stopPropagation();
    const key = e.target.dataset.x; if (!key || !ready) return;
    const old = state[key];
    // theek ho chuki baat seedha mit jati hai
    save(key, old && old.open === false ? null : { ...old, closedAt: Date.now() }); draw();
  };
  document.addEventListener("click", e => { if (!e.target.closest("#bell")) open(false); });
  $("accBtn").addEventListener("click", () => open(false)); // dono menu ek saath na khulein
}
