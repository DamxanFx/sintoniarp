// Pega aquí el enlace de invitación y todos los botones de Discord funcionarán.
const DISCORD_URL = "";
const IP = "162.35.51.99:7002";

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const nav = $("#nav"), abrir = $("#abrir");

let reloj;
function avisar(texto) {
  const a = $("#aviso");
  a.textContent = texto;
  a.classList.add("ver");
  clearTimeout(reloj);
  reloj = setTimeout(() => a.classList.remove("ver"), 2500);
}

function menu(abierto) {
  nav.classList.toggle("abierto", abierto);
  abrir.setAttribute("aria-expanded", abierto);
  abrir.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
}
abrir.addEventListener("click", () => menu(!nav.classList.contains("abierto")));
nav.addEventListener("click", () => menu(false));
addEventListener("keydown", (e) => e.key === "Escape" && menu(false));

function ver() {
  let el = document.getElementById(location.hash.slice(1));
  if (!el || !el.classList.contains("view")) el = $("#inicio");
  $$(".view").forEach((v) => v.classList.toggle("on", v === el));
  $$("#nav a").forEach((a) =>
    a.getAttribute("href") === "#" + el.id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")
  );
  scrollTo({ top: 0, behavior: "instant" });
}
addEventListener("hashchange", ver);
ver();

async function copiar() {
  try {
    await navigator.clipboard.writeText(IP);
  } catch {
    const t = document.createElement("textarea");
    t.value = IP;
    document.body.append(t);
    t.select();
    const ok = document.execCommand("copy");
    t.remove();
    if (!ok) return avisar("No se pudo copiar. La IP es " + IP);
  }
  avisar("IP copiada: " + IP);
}
$$(".copiar").forEach((b) => b.addEventListener("click", copiar));

$$(".discord").forEach((b) =>
  b.addEventListener("click", () =>
    DISCORD_URL ? window.open(DISCORD_URL, "_blank", "noopener") : avisar("El enlace del Discord se publicará pronto")
  )
);
if (DISCORD_URL) $(".discord-nota").hidden = true;

$$("[data-cat][aria-pressed]").forEach((b) =>
  b.addEventListener("click", () => {
    $$("[data-cat][aria-pressed]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $$(".producto").forEach((p) => (p.hidden = b.dataset.cat !== "todo" && p.dataset.cat !== b.dataset.cat));
  })
);

async function estado() {
  const caja = $("#estado"), texto = $("#estado-texto");
  try {
    const r = await fetch("/api/status");
    if (!r.ok) throw 0;
    const d = await r.json();
    caja.className = "estado " + (d.online ? "on" : "off");
    texto.textContent = d.online ? `En línea: ${d.jugadores} de ${d.maximo} jugadores` : "El servidor no respondió";
  } catch {
    caja.className = "estado";
    texto.textContent = "Estado no disponible";
  }
}
estado();
setInterval(estado, 60000);

let paso = 0;
const pasos = $$(".paso");
function mostrarPaso(n) {
  paso = Math.max(0, Math.min(pasos.length - 1, n));
  pasos.forEach((p, i) => (p.hidden = i !== paso));
  $("#paso-n").textContent = paso + 1;
  $("#paso-barra").style.width = ((paso + 1) / pasos.length) * 100 + "%";
  $("#paso-antes").disabled = paso === 0;
  $("#paso-despues").disabled = paso === pasos.length - 1;
}
$("#paso-antes").addEventListener("click", () => mostrarPaso(paso - 1));
$("#paso-despues").addEventListener("click", () => mostrarPaso(paso + 1));
