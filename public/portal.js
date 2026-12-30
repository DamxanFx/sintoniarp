// Normativas, guías, tienda y Mi cuenta. Los permisos los decide la base de datos.
(() => {
  const $ = (s) => document.querySelector(s);
  const crear = (etiqueta, texto, clase) => {
    const e = document.createElement(etiqueta);
    if (texto) e.textContent = texto;
    if (clase) e.className = clase;
    return e;
  };
  const boton = (texto, clase, accion) => {
    const b = crear("button", texto, clase);
    b.type = "button";
    b.addEventListener("click", accion);
    return b;
  };
  const avisoCarga = (caja, texto) => caja.replaceChildren(crear("p", texto, "nota"));
  const ESTADOS = { abierto: "Abierto", en_proceso: "En proceso", cerrado: "Cerrado" };
  const RANGOS = { dueno: "Dueño", co_owner: "Co-Owner", administrador: "Administrador", moderador: "Moderador", soporte: "Soporte", jugador: "Jugador" };

  let db, perfil = null, usuario = null, admin = false, categoria = "todo";
  const datos = { regla: [], guia: [], productos: [] };

  // Editor común: el mismo formulario crea (sin id) o edita (con id).
  function editor(form, tabla, extra, aviso, recargar) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const { id, ...campos } = Object.fromEntries(new FormData(form));
      const b = form.querySelector("button");
      b.disabled = true;
      const fila = { ...campos, ...extra };
      const { error } = id ? await db.from(tabla).update(fila).eq("id", id) : await db.from(tabla).insert(fila);
      b.disabled = false;
      $(aviso).textContent = error ? "No se pudo guardar. Revisa los campos." : "Guardado.";
      avisar($(aviso).textContent);
      if (error) return;
      form.reset();
      await recargar();
    });
    // reset() no vacía los campos ocultos.
    form.addEventListener("reset", () => (form.elements.id.value = ""));
  }
  function acciones(form, tabla, fila, nombre, aviso, recargar) {
    return [
      boton("Editar", "btn chico", () => {
        for (const campo of form.elements) if (campo.name) campo.value = fila[campo.name] ?? "";
        form.scrollIntoView({ block: "start" });
      }),
      boton("Borrar", "btn chico", async () => {
        if (!confirm(`¿Borrar “${nombre}”?`)) return;
        const { error } = await db.from(tabla).delete().eq("id", fila.id);
        $(aviso).textContent = error ? "No se pudo borrar." : "Borrado.";
        await recargar();
      }),
    ];
  }

  async function cargar(tipo) {
    const { data, error } = await db.from("contenido").select("*").eq("tipo", tipo).order("id");
    if (error) return avisoCarga($("#lista-" + tipo), "No se pudo cargar. Recarga la página.");
    datos[tipo] = data;
    pintar(tipo);
  }
  function pintar(tipo) {
    const busca = $("#buscar-" + tipo).value.trim().toLowerCase();
    const filas = datos[tipo].filter((f) => `${f.categoria} ${f.titulo} ${f.texto}`.toLowerCase().includes(busca));
    const grupos = new Map();
    for (const f of filas) grupos.set(f.categoria, [...(grupos.get(f.categoria) || []), f]);
    const lista = $("#lista-" + tipo), indice = [];
    lista.replaceChildren();
    let n = 0;
    for (const [nombre, entradas] of grupos) {
      n++;
      const titulo = crear("h3", `${n}. ${nombre}`);
      indice.push(boton(nombre, "", () => titulo.scrollIntoView({ block: "center" })));
      lista.append(titulo);
      entradas.forEach((f, i) => {
        const d = crear("details"), cuerpo = crear("div", "", "entrada");
        d.open = !!busca;
        cuerpo.append(crear("p", f.texto));
        if (admin) cuerpo.append(...acciones($("#f-" + tipo), "contenido", f, f.titulo, "#msg-" + tipo, () => cargar(tipo)));
        d.append(crear("summary", `${n}.${i + 1} ${f.titulo}`), cuerpo);
        lista.append(d);
      });
    }
    $("#indice-" + tipo).replaceChildren(...indice);
    if (!filas.length) avisoCarga(lista, busca ? "No hay resultados para esa búsqueda." : "Aún no hay nada publicado.");
  }

  async function cargarProductos() {
    const { data, error } = await db.from("productos").select("*").order("id");
    if (error) return avisoCarga($("#productos"), "No se pudo cargar la tienda. Recarga la página.");
    datos.productos = data;
    pintarProductos();
  }
  function pintarProductos() {
    const filas = datos.productos.filter((p) => categoria === "todo" || p.categoria === categoria);
    if (!filas.length) return avisoCarga($("#productos"), "Aún no hay productos publicados aquí.");
    $("#productos").replaceChildren(
      ...filas.map((p) => {
        const caja = crear("article", "", "tarjeta entrada producto");
        caja.append(crear("b", p.nombre), crear("span", p.precio || "Precio por confirmar"));
        if (p.descripcion) caja.append(crear("p", p.descripcion));
        caja.append(boton("Pedir", "btn chico rosa", (e) => pedir(p, e.currentTarget)));
        if (admin) caja.append(...acciones($("#f-producto"), "productos", p, p.nombre, "#msg-tienda", cargarProductos));
        return caja;
      })
    );
  }
  async function pedir(p, b) {
    if (!usuario) {
      $("#msg-tienda").textContent = "Entra con Discord para pedir.";
      return $("#tienda-entrar").scrollIntoView({ block: "center" });
    }
    const personaje = $("#personaje").value.trim();
    if (!/^[A-Za-z0-9_]{3,24}$/.test(personaje)) {
      $("#msg-tienda").textContent = "Escribe el nombre de tu personaje, como Nombre_Apellido.";
      return $("#personaje").focus();
    }
    if (!confirm(`¿Enviar el pedido de “${p.nombre}” para ${personaje}?`)) return;
    b.disabled = true;
    const { error } = await db.rpc("pedir_producto", { p_producto: p.id, p_personaje: personaje });
    b.disabled = false;
    $("#msg-tienda").textContent = error
      ? error.code === "P0001" ? error.message : "No se pudo enviar el pedido. Inténtalo de nuevo."
      : "Pedido enviado. ";
    if (!error) {
      const ver = crear("a", "Ver mi pedido", "btn chico");
      ver.href = "#cuenta";
      $("#msg-tienda").append(ver);
    }
    $("#msg-tienda").scrollIntoView({ block: "center" });
    if (!error) await miCuenta();
  }

  async function miCuenta() {
    $("#cuenta-fuera").hidden = !!usuario;
    $("#cuenta-dentro").hidden = !usuario || !perfil;
    if (!usuario || !perfil) return;
    const miembro = !!perfil.miembro_en && Date.now() - new Date(perfil.miembro_en) < 30 * 864e5;
    const extra = await db.from("perfiles").select("nombre,creado").eq("id", usuario.id).single();
    $("#c-nombre").textContent = perfil.discord_nombre || "Sin verificar";
    $("#c-datos").textContent = [
      "Rango: " + RANGOS[perfil.rol],
      miembro ? "Discord verificado" : "Discord sin verificar (hazlo en Soporte)",
      extra.data ? "Desde " + new Date(extra.data.creado).toLocaleDateString("es-DO") : null,
    ].filter(Boolean).join(". ");
    if (extra.data?.nombre) $("#f-personaje").elements.nombre.value = $("#personaje").value = extra.data.nombre;
    const { data, error } = await db.from("tickets").select("id,asunto,categoria,estado").eq("autor", usuario.id).order("id", { ascending: false }).limit(50);
    for (const [caja, filas, vacio] of [
      ["#c-pedidos", data?.filter((t) => t.categoria === "pagos"), "Aún no tienes pedidos."],
      ["#c-tickets", data?.filter((t) => t.categoria !== "pagos"), "Aún no tienes tickets."],
    ]) {
      if (error || !filas.length) { avisoCarga($(caja), error ? "No se pudo cargar." : vacio); continue; }
      $(caja).replaceChildren(...filas.map((t) => {
        const c = boton("", "tarjeta", () => dispatchEvent(new CustomEvent("abrir-ticket", { detail: t.id })));
        c.append(crear("b", `#${t.id} ${t.asunto}`), crear("span", ESTADOS[t.estado]));
        return c;
      }));
    }
  }

  function escuchar() {
    for (const tipo of ["regla", "guia"]) {
      $("#buscar-" + tipo).addEventListener("input", () => pintar(tipo));
      editor($("#f-" + tipo), "contenido", { tipo }, "#msg-" + tipo, () => cargar(tipo));
    }
    editor($("#f-producto"), "productos", {}, "#msg-tienda", cargarProductos);
    document.querySelectorAll("[data-cat]").forEach((b) =>
      b.addEventListener("click", () => {
        categoria = b.dataset.cat;
        document.querySelectorAll("[data-cat]").forEach((x) => x.setAttribute("aria-pressed", x === b));
        pintarProductos();
      })
    );
    $("#f-personaje").addEventListener("submit", async (e) => {
      e.preventDefault();
      const nombre = new FormData(e.currentTarget).get("nombre");
      const { error } = await db.from("perfiles").update({ nombre }).eq("id", usuario.id);
      $("#msg-cuenta").textContent = error ? (error.code === "23505" ? "Ese nombre ya lo tiene otra cuenta." : "No se pudo guardar.") : "Nombre guardado.";
      if (!error) $("#personaje").value = nombre;
    });
    $("#c-salir").addEventListener("click", () => $("#salir").click());
    addEventListener("hashchange", () => {
      if (location.hash === "#cuenta") miCuenta();
      if (location.hash === "#tienda") cargarProductos();
    });
  }

  // soporte.js llama aquí al cargar y cada vez que cambia la sesión.
  window.portal = async (cliente, p, u) => {
    if (!db) { db = cliente; escuchar(); }
    perfil = p;
    usuario = u;
    admin = !!u && !!p && ["dueno", "co_owner", "administrador"].includes(p.rol);
    document.querySelectorAll(".editor").forEach((f) => (f.hidden = !admin));
    $("#tienda-entrar").hidden = !!u;
    await Promise.all([cargar("regla"), cargar("guia"), cargarProductos(), miCuenta()]);
  };
})();
