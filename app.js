const sb = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

let yo = null, carpetas = [], docs = [], carpetaSel = null, etiquetaActiva = null, modoRegistro = false;

// ---------- Autenticación ----------
function mostrarMsg(t, ok) { $("msg").textContent = t; $("msg").className = ok ? "ok" : ""; }

$("aCambio").onclick = () => {
  modoRegistro = !modoRegistro;
  $("authTitulo").textContent = modoRegistro ? "Crear cuenta" : "Iniciar sesión";
  $("aBoton").textContent = modoRegistro ? "Registrarme" : "Entrar";
  $("aCambio").textContent = modoRegistro ? "¿Ya tienes cuenta? Inicia sesión" : "¿No tienes cuenta? Regístrate";
  mostrarMsg("");
};
$("fAuth").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("aEmail").value.trim(), password = $("aPass").value;
  if (modoRegistro) {
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) return mostrarMsg(error.message);
    if (!data.session) mostrarMsg("Cuenta creada. Revisa tu correo y confirma el enlace; después inicia sesión.", true);
  } else {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return mostrarMsg("Correo o contraseña incorrectos.");
  }
});
$("btnSalir").onclick = () => sb.auth.signOut();

sb.auth.onAuthStateChange((_ev, sesion) => {
  yo = sesion ? sesion.user : null;
  $("auth").classList.toggle("hidden", !!yo);
  $("app").classList.toggle("hidden", !yo);
  $("usuario").classList.toggle("hidden", !yo);
  $("buscar").classList.toggle("hidden", !yo);
  if (yo) { $("email").textContent = yo.email; cargar(); } else { carpetas = []; docs = []; }
});

// ---------- Datos ----------
async function cargar() {
  const [c, d] = await Promise.all([
    sb.from("carpetas").select("*").order("nombre"),
    sb.from("documentos").select("*").order("created_at", { ascending: false })
  ]);
  carpetas = c.data || []; docs = d.data || [];
  pintar();
}

const hijosDe = id => carpetas.filter(c => c.padre === id);
function descendientes(id) { const r = [id]; hijosDe(id).forEach(h => r.push(...descendientes(h.id))); return r; }
function rutaDe(id) { const r = []; while (id) { const c = carpetas.find(x => x.id === id); if (!c) break; r.unshift(c.nombre); id = c.padre; } return r.join(" / "); }

// ---------- Pintar ----------
function pintarArbol() {
  const nodo = (id, nombre, n, propia) => `<div class="nodo ${carpetaSel === id ? "sel" : ""}" data-id="${id ?? ""}">
    <span>${id === null ? "📚" : "📁"}</span><span class="n">${esc(nombre)}</span><small>${n}</small>
    ${id && propia ? `<button class="x" data-del="${id}" title="Borrar carpeta">✕</button>` : ""}</div>`;
  const rama = p => hijosDe(p).map(c => {
    const ids = descendientes(c.id);
    return nodo(c.id, c.nombre, docs.filter(d => ids.includes(d.carpeta)).length, c.user_id === yo?.id) + `<div class="hijos">${rama(c.id)}</div>`;
  }).join("");
  $("arbol").innerHTML = nodo(null, "Todos los documentos", docs.length, false) + rama(null);
}

function pintar() {
  pintarArbol();
  const ids = carpetaSel ? descendientes(carpetaSel) : null;
  const base = docs.filter(d => !ids || ids.includes(d.carpeta));
  $("ruta").textContent = carpetaSel ? "📁 " + rutaDe(carpetaSel) : "📚 Todos los documentos";
  const tags = [...new Set(base.flatMap(d => d.etiquetas || []))].sort();
  if (etiquetaActiva && !tags.includes(etiquetaActiva)) etiquetaActiva = null;
  $("etiquetas").innerHTML = tags.map(t => `<button class="tag ${t === etiquetaActiva ? "activa" : ""}" data-tag="${esc(t)}">${esc(t)}</button>`).join("");
  const q = $("buscar").value.toLowerCase();
  const res = base.filter(d => (!etiquetaActiva || (d.etiquetas || []).includes(etiquetaActiva)) &&
    ((d.titulo || "") + " " + (d.descripcion || "") + " " + (d.etiquetas || []).join(" ")).toLowerCase().includes(q));
  $("lista").innerHTML = res.length ? res.map(d => `
    <li>
      ${d.user_id === yo?.id ? `<button class="borrar" data-deldoc="${d.id}" title="Borrar">✕</button>` : ""}
      <h2>${esc(d.titulo)}</h2>
      <p>${esc(d.descripcion)}</p>
      <small>${esc((d.created_at || "").slice(0, 10))} · 📁 ${esc(rutaDe(d.carpeta) || "Sin carpeta")}</small><br>
      ${(d.etiquetas || []).map(t => `<span class="mini">${esc(t)}</span>`).join("")}<br>
      ${d.archivo_path ? `<a href="#" data-abrir="${esc(d.archivo_path)}">Abrir archivo →</a>` : ""}
      ${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">Abrir enlace →</a>` : ""}
    </li>`).join("") : `<li class="vacio">No hay documentos aquí.</li>`;
}

// ---------- Eventos ----------
$("buscar").addEventListener("input", pintar);
$("etiquetas").addEventListener("click", e => { const t = e.target.dataset.tag; if (t) { etiquetaActiva = etiquetaActiva === t ? null : t; pintar(); } });
$("arbol").addEventListener("click", async e => {
  const del = e.target.closest("[data-del]");
  if (del) { await sb.from("carpetas").delete().eq("id", del.dataset.del); if (carpetaSel === del.dataset.del) carpetaSel = null; return cargar(); }
  const n = e.target.closest(".nodo"); if (n) { carpetaSel = n.dataset.id || null; pintar(); }
});
$("lista").addEventListener("click", async e => {
  const del = e.target.closest("[data-deldoc]");
  if (del) {
    const d = docs.find(x => x.id === del.dataset.deldoc);
    if (d?.archivo_path) await sb.storage.from("documentos").remove([d.archivo_path]);
    await sb.from("documentos").delete().eq("id", del.dataset.deldoc); return cargar();
  }
  const ab = e.target.closest("[data-abrir]");
  if (ab) {
    e.preventDefault();
    const { data } = await sb.storage.from("documentos").createSignedUrl(ab.dataset.abrir, 300);
    if (data) window.open(data.signedUrl, "_blank");
  }
});
document.querySelectorAll("[data-cerrar]").forEach(b => b.onclick = () => b.closest("dialog").close());

$("btnCarpeta").onclick = () => {
  $("dentroDe").textContent = carpetaSel ? "Dentro de: " + rutaDe(carpetaSel) : "En la raíz";
  $("nombreCarpeta").value = ""; $("dlgCarpeta").showModal();
};
$("fCarpeta").addEventListener("submit", async () => {
  await sb.from("carpetas").insert({ nombre: $("nombreCarpeta").value.trim(), padre: carpetaSel });
  cargar();
});

$("btnDoc").onclick = () => {
  const ops = carpetas.map(c => ({ id: c.id, n: rutaDe(c.id) })).sort((a, b) => a.n.localeCompare(b.n));
  $("fDoc").reset();
  $("docCarpeta").innerHTML = `<option value="">(Sin carpeta)</option>` + ops.map(o => `<option value="${o.id}">${esc(o.n)}</option>`).join("");
  $("docCarpeta").value = carpetaSel || ""; $("dlgDoc").showModal();
};
$("fDoc").addEventListener("submit", async () => {
  const f = $("docArchivo").files[0];
  let archivo_path = null;
  if (f) {
    const limpio = f.name.replace(/[^\w.\-]+/g, "_");
    archivo_path = `${yo.id}/${crypto.randomUUID()}-${limpio}`;
    const { error } = await sb.storage.from("documentos").upload(archivo_path, f);
    if (error) { alert("Error al subir el archivo: " + error.message); return; }
  }
  await sb.from("documentos").insert({
    titulo: $("docTitulo").value.trim(), descripcion: $("docDesc").value.trim(),
    etiquetas: $("docTags").value.split(",").map(s => s.trim()).filter(Boolean),
    carpeta: $("docCarpeta").value || null, url: $("docUrl").value.trim() || null, archivo_path
  });
  cargar();
});
