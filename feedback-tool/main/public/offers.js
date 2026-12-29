// Offers: banana, customer ka apna link, aur counter par code check
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, writeBatch, query, where, orderBy, limit, serverTimestamp, Timestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { esc, istDay, istEnd } from "./common.js";

const $ = id => document.getElementById(id);
const NAMES = { birthday: "Birthday", anniversary: "Anniversary", festival: "Tyohaar / Other" };
// offers hamesha pehle (home) project mein, taaki storage badalne par purane link na tootein
let ctx, list = null, found = null;
export const types = () => (ctx.sheet()?.offers || Object.keys(NAMES)).filter(t => NAMES[t]);
const date = t => t.toDate().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
// birthday/anniversary offer mein tareekh nahi hoti: har customer ka link uske apne din tak chalta hai
const live = o => !o.expiry || o.expiry.toMillis() > Date.now();
const FIELD = { birthday: "dob", anniversary: "anniversary" };
// aaj ya aage ka pehla din; 29 Feb wale ke liye saadharan saal mein 28 Feb
export function nextDay(value, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return "";
  const today = istDay(now), md = value.slice(5);
  for (let y = +today.slice(0, 4); ; y++) {
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const d = `${y}-${md === "02-29" && !leap ? "02-28" : md}`;
    if (d >= today) return d;
  }
}

async function all() {
  return list ||= (await getDocs(query(collection(ctx.home(), "offers"), orderBy("created", "desc"), limit(50)))).docs.map(d => ({ id: d.id, ...d.data() }));
}
// jo abhi bheje ja sakte hain, naya pehle
export const active = async () => (await all()).filter(o => o.active && live(o) && types().includes(o.type));
export async function fill(select) {
  const now = select.value, items = await active().catch(() => []);
  select.innerHTML = `<option value="">No offer</option>` + items.map(o => `<option value="${esc(o.id)}">${esc(o.title)} (${NAMES[o.type]})</option>`).join("");
  if (items.some(o => o.id === now)) select.value = now;
}

// I, O, 0, 1 nahi: counter par padhne mein galti na ho
const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const random = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => CHARS[b % 32]).join("");
// ek customer ko ek offer ka ek hi link
export async function linkFor(offer, person) {
  const db = ctx.home(), o = (await all()).find(x => x.id === offer), field = FIELD[o.type];
  let expiry = o.expiry, key = person.mobile;
  if (field) {
    const day = nextDay(person[field]);
    if (!day) throw new Error(`Is customer ki ${o.type === "birthday" ? "birthday" : "anniversary"} ki tareekh nahi hai. Edit karke daaliye.`);
    expiry = Timestamp.fromDate(istEnd(day)); key += "_" + day; // agle saal naya link
  }
  const sent = doc(db, "offers", offer, "sent", key);
  let token = (await getDoc(sent)).data()?.token;
  if (!token) {
    token = random(24);
    const b = writeBatch(db);
    b.set(doc(db, "links", token), { offer, name: (person.name || "").slice(0, 80), code: random(6), used: false, expiry });
    b.set(sent, { token });
    await b.commit();
  }
  const c = ctx.config();
  const page = ctx.sheet()?.slug ? new URL("../../restaurant/public/offer.html", location.href) : new URL(`https://${c.projectId}.web.app/offer.html`);
  page.search = new URLSearchParams({ p: c.projectId, k: c.apiKey, o: token });
  return page.href;
}

// photo chhoti karke, taaki Firestore mein aa jaye
async function photo(file) {
  if (!file) return "";
  const img = await createImageBitmap(file);
  for (const [max, q] of [[900, .8], [800, .7], [640, .65], [480, .6]]) {
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * s), height: Math.round(img.height * s) });
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/jpeg", q);
    if (data.length <= 250000) return data;
  }
  throw new Error("Photo bahut badi hai, doosri chuniye.");
}

export async function show() {
  try {
    const items = await all();
    $("offerRows").innerHTML = items.map(o => `<tr><td>${esc(o.title)}</td><td>${NAMES[o.type]}</td><td>${o.expiry ? esc(date(o.expiry)) : "Customer ke din tak"}</td>
      <td>${!live(o) ? "Expired" : `<button type="button" class="alt" data-id="${esc(o.id)}">${o.active ? "Bhejna band karein" : "Chalu karein"}</button>`}</td></tr>`).join("")
      || `<tr><td colspan="4">Abhi koi offer nahi.</td></tr>`;
  } catch (x) { $("offerMsg").textContent = x.code === "permission-denied" ? "Is restaurant ke Firebase mein naye rules publish kijiye." : "Could not load: " + x.message; }
}

export function init(context) {
  ctx = context; list = null;
  $("oType").innerHTML = types().map(t => `<option value="${t}">${NAMES[t]}</option>`).join("");
  $("oExpiry").min = istDay(Date.now());
  const fields = () => { const fixed = $("oType").value === "festival"; $("expiryBox").classList.toggle("hide", !fixed); $("oExpiry").required = fixed; };
  $("oType").onchange = fields; fields();
  $("offerForm").onsubmit = async e => {
    e.preventDefault(); const button = e.submitter; button.disabled = true; $("offerMsg").textContent = "Saving...";
    try {
      await setDoc(doc(collection(ctx.home(), "offers")), {
        type: $("oType").value, title: $("oTitle").value.trim(), note: $("oNote").value.trim(), terms: $("oTerms").value.trim(),
        expiry: $("oType").value === "festival" ? Timestamp.fromDate(istEnd($("oExpiry").value)) : null, photo: await photo($("oPhoto").files[0]), active: true, created: serverTimestamp() });
      $("offerForm").reset(); fields(); list = null; $("offerMsg").textContent = "Offer ban gaya."; await show();
    } catch (x) { $("offerMsg").textContent = "Could not save: " + x.message; }
    button.disabled = false;
  };
  $("offerRows").onclick = async e => {
    const id = e.target.dataset.id; if (!id) return;
    try { const o = list.find(x => x.id === id); await updateDoc(doc(ctx.home(), "offers", id), { active: !o.active }); o.active = !o.active; await show(); }
    catch (x) { $("offerMsg").textContent = "Could not save: " + x.message; }
  };
  const result = (text, canUse) => { $("redeemText").textContent = text; $("useBtn").classList.toggle("hide", !canUse); $("redeemBox").classList.remove("hide"); };
  $("redeem").onsubmit = async e => {
    e.preventDefault(); found = null;
    try {
      const code = $("code").value.trim().toUpperCase();
      const snap = await getDocs(query(collection(ctx.home(), "links"), where("code", "==", code), limit(5)));
      const d = snap.docs.find(x => !x.data().used) || snap.docs[0];
      if (!d) return result("Ye code nahi mila.");
      const link = d.data(), o = (await getDoc(doc(ctx.home(), "offers", link.offer))).data();
      const name = `${o.title}${o.note ? " (" + o.note + ")" : ""}, ${link.name || "guest"}.`;
      if (link.used) return result(`Ye code pehle hi use ho chuka hai: ${name}`);
      if (!live({ expiry: link.expiry || o.expiry })) return result(`Offer expire ho gaya: ${name}`);
      found = d.ref; result(`Sahi code: ${name}`, true);
    } catch (x) { result("Check nahi ho saka: " + x.message); }
  };
  $("useBtn").onclick = async () => {
    if (!found) return;
    try { await updateDoc(found, { used: true, usedAt: serverTimestamp() }); found = null; $("code").value = ""; result("Used mark ho gaya."); }
    catch (x) { result("Mark nahi ho saka (shayad pehle hi use ho chuka hai)."); }
  };
  $("code").oninput = () => { found = null; $("redeemBox").classList.add("hide"); };
}
