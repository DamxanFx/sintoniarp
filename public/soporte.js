// Soporte por tickets. La clave "publishable" es pública por diseño:
// quién puede ver, responder o cerrar cada ticket lo decide la base de datos.
(() => {
  const URL_BASE = "https://rzoeeeyjpmajpvycymzm.supabase.co";
  const CLAVE = "sb_publishable_tdXKUBzX65zMwvjNTj71kA_Ti0aHFAe";
  const RANGOS = { dueno: "Dueño", co_owner: "Co-Owner", administrador: "Administrador", moderador: "Moderador", soporte: "Soporte", jugador: "Jugador" };
  const ESTADOS = { abierto: "Abierto", en_proceso: "En proceso", cerrado: "Cerrado" };
  const CATEGORIAS = { soporte: "Soporte general", pagos: "Pagos", reportes: "Reportes", apelaciones: "Apelaciones" };
  const $ = (s) => document.querySelector(s);
  const msg = (t) => ($("#soporte-msg").textContent = t);
  const fecha = (f) => new Date(f).toLocaleString("es-DO", { dateStyle: "short", timeStyle: "short" });
  const crear = (etiqueta, texto, clase) => {
    const e = document.createElement(etiqueta);
    if (texto) e.textContent = texto;
    if (clase) e.className = clase;
    return e;
  };
  const recordar = {
    poner: () => { try { sessionStorage.setItem("ir-soporte", location.hash.slice(1) || "soporte"); } catch {} },
    sacar: () => { try { const v = sessionStorage.getItem("ir-soporte"); sessionStorage.removeItem("ir-soporte"); return v; } catch { return null; } },
  };

  // Al volver de Discord, regresar a la pantalla de soporte.
  const regreso = location.search + location.hash;
  const destino = recordar.sacar();
  if (regreso.includes("error_description=")) location.hash = "soporte";
  else if (destino) location.hash = destino;

  if (!window.supabase) return msg("No se pudo cargar el soporte. Recarga la página.");
  const db = window.supabase.createClient(URL_BASE, CLAVE, { auth: { flowType: "pkce" } });
  if (regreso.includes("error_description=")) msg("No se pudo entrar con Discord. Inténtalo de nuevo.");

  let perfil = null, equipo = false, abierto = null, ver = "abiertos", usuario = null, tokenUsado = null;

  // ¿Está activado el acceso con Discord en Supabase?
  fetch(URL_BASE + "/auth/v1/settings", { headers: { apikey: CLAVE } })
    .then((r) => r.json())
    .then((d) => {
      if (d.external?.discord) return;
      document.querySelectorAll(".entrar-discord").forEach((b) => (b.disabled = true));
      msg("El acceso con Discord se está activando. Mientras tanto, escríbenos por Discord.");
      $("#msg-cuenta").textContent = "El acceso con Discord se está activando.";
    })
    .catch(() => {});

  document.querySelectorAll(".entrar-discord").forEach((b) =>
    b.addEventListener("click", async () => {
      recordar.poner();
      const { error } = await db.auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo: location.origin + "/", scopes: "identify email guilds" },
      });
      if (error) msg("No se pudo abrir Discord. Inténtalo de nuevo.");
    })
  );

  const conDiscord = (u) => u?.identities?.some((i) => i.provider === "discord");

  async function iniciar(sesion) {
    if (sesion && !conDiscord(sesion.user)) {
      // Sesión antigua por correo: ya no se usa.
      await db.auth.signOut({ scope: "local" });
      sesion = null;
    }
    usuario = sesion?.user ?? null;
    $("#sin-sesion").hidden = !!usuario;
    if (!usuario) {
      perfil = null;
      $("#panel").hidden = $("#sin-miembro").hidden = true;
      return;
    }
    if (sesion.provider_token && sesion.provider_token !== tokenUsado) {
      tokenUsado = sesion.provider_token;
      msg("Comprobando tu Discord…");
      const { error } = await db.functions.invoke("verificar-discord", { body: { token: tokenUsado } });
      msg(error ? "No se pudo comprobar tu Discord. Toca “Verificar de nuevo”." : "");
    }
    const { data, error } = await db.from("perfiles").select("rol,discord_nombre,miembro_en").eq("id", usuario.id).single();
    if (error) return msg("No se pudo cargar tu perfil. Recarga la página.");
    perfil = data;
    equipo = perfil.rol !== "jugador";
    const miembro = !!perfil.miembro_en && Date.now() - new Date(perfil.miembro_en) < 30 * 864e5;
    $("#sin-miembro").hidden = miembro || equipo;
    $("#panel").hidden = !(miembro || equipo);
    $("#f-ticket").hidden = !miembro;
    // El equipo ve primero los tickets; los jugadores, el formulario.
    if (equipo) $("#lista").after($("#f-ticket"));
    else $("#lista-titulo").before($("#f-ticket"));
    $("#lista-titulo").textContent = equipo ? "Tickets de los jugadores" : "Mis tickets";
    $("#quien").textContent = `${perfil.discord_nombre || "Sin verificar"} (${RANGOS[perfil.rol]})`;
    $("#rangos").hidden = perfil.rol !== "dueno";
    if (!$("#panel").hidden) await listar();
    if (perfil.rol === "dueno") await gente();
  }

  async function listar() {
    let consulta = db.from("tickets").select("*").order("actualizado", { ascending: false }).limit(100);
    consulta = ver === "cerrados" ? consulta.eq("estado", "cerrado") : consulta.neq("estado", "cerrado");
    const { data, error } = await consulta;
    if (error) return msg("No se pudieron cargar los tickets.");
    $("#lista").replaceChildren(
      ...data.map((t) => {
        const b = crear("button", "", "tarjeta");
        b.type = "button";
        b.append(crear("b", `#${t.id} ${t.asunto}`), crear("span", [equipo ? t.autor_nombre : null, CATEGORIAS[t.categoria], ESTADOS[t.estado], fecha(t.actualizado)].filter(Boolean).join(", ")));
        b.addEventListener("click", () => abrirTicket(t.id));
        return b;
      })
    );
    if (!data.length) $("#lista").append(crear("p", ver === "cerrados" ? "No hay tickets cerrados." : "No hay tickets abiertos.", "nota"));
  }

  async function abrirTicket(id) {
    const primera = abierto !== id;
    if (primera) $("#f-respuesta").reset();
    abierto = id;
    const [t, m] = await Promise.all([
      db.from("tickets").select("*").eq("id", id).single(),
      db.from("mensajes").select("*").eq("ticket_id", id).order("id"),
    ]);
    if (abierto !== id) return;
    if (t.error || m.error) return msg("No se pudo abrir el ticket.");
    const d = t.data, cerrado = d.estado === "cerrado";
    $("#t-asunto").textContent = `#${d.id} ${d.asunto}`;
    $("#t-datos").textContent = [CATEGORIAS[d.categoria], ESTADOS[d.estado], "de " + d.autor_nombre, d.atiende ? "atiende " + d.atiende : null].filter(Boolean).join(", ");
    $("#mensajes").replaceChildren(
      ...m.data.map((x) => {
        const caja = crear("div", "", x.del_equipo ? "mensaje-t equipo" : "mensaje-t");
        caja.append(crear("small", `${x.autor_nombre}${x.del_equipo ? " (equipo)" : ""}, ${fecha(x.creado)}`), crear("span", x.texto));
        return caja;
      })
    );
    $("#f-respuesta").hidden = cerrado;
    $('[data-estado="en_proceso"]').hidden = !equipo || d.estado !== "abierto";
    $('[data-estado="cerrado"]').hidden = cerrado;
    $('[data-estado="abierto"]').hidden = !equipo || !cerrado;
    $("#lista-vista").hidden = true;
    $("#ticket").hidden = false;
    if (primera && location.hash === "#soporte") $("#ticket").scrollIntoView({ block: "start" });
  }

  async function gente() {
    const { data, error } = await db.from("perfiles").select("id,rol,discord_nombre,discord_usuario").not("discord_id", "is", null).neq("id", usuario.id).order("discord_nombre");
    if (error) return;
    $("#gente").replaceChildren(
      ...data.map((p) => {
        const fila = crear("label", "", "persona"), sel = crear("select");
        for (const [valor, nombre] of Object.entries(RANGOS)) if (valor !== "dueno") sel.add(new Option(nombre, valor, false, valor === p.rol));
        const quien = `${p.discord_nombre} (@${p.discord_usuario || "sin usuario"})`;
        sel.addEventListener("change", async () => {
          if (!confirm(`¿Dar el rango ${RANGOS[sel.value]} a ${quien}?`)) return (sel.value = p.rol);
          const { error } = await db.rpc("cambiar_rol", { p_usuario: p.id, p_rol: sel.value });
          msg(error ? error.message : "Rango actualizado.");
          await gente();
        });
        fila.append(crear("span", quien), sel);
        return fila;
      })
    );
    if (!data.length) $("#gente").append(crear("p", "Cuando alguien más entre con su Discord, aparecerá aquí."));
  }

  async function noticias() {
    const admin = !!perfil && ["dueno", "co_owner", "administrador"].includes(perfil.rol);
    $("#f-noticia").hidden = !admin;
    const { data, error } = await db.from("noticias").select("id,titulo,texto,creado").order("id", { ascending: false }).limit(30);
    if (error || !data.length) {
      const vacio = crear("div", "", "tarjeta");
      vacio.append(crear("b", error ? "No se pudieron cargar las noticias" : "Sin anuncios por ahora"), crear("span", error ? "Vuelve a intentarlo en un momento." : "Aquí aparecerán las noticias del servidor."));
      return $("#noticias").replaceChildren(vacio);
    }
    $("#noticias").replaceChildren(
      ...data.map((n) => {
        const caja = crear("article", "", "tarjeta noticia");
        caja.append(crear("b", n.titulo), crear("small", new Date(n.creado).toLocaleDateString("es-DO", { dateStyle: "long" })), crear("p", n.texto));
        if (admin) {
          const borrar = crear("button", "Borrar", "btn chico");
          borrar.type = "button";
          borrar.addEventListener("click", async () => {
            if (!confirm(`¿Borrar la noticia “${n.titulo}”?`)) return;
            const { error } = await db.from("noticias").delete().eq("id", n.id);
            $("#noticia-msg").textContent = error ? "No se pudo borrar." : "Noticia borrada.";
            await noticias();
          });
          caja.append(borrar);
        }
        return caja;
      })
    );
  }
  $("#f-noticia").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget, boton = form.querySelector("button");
    boton.disabled = true;
    const { error } = await db.from("noticias").insert(Object.fromEntries(new FormData(form)));
    boton.disabled = false;
    $("#noticia-msg").textContent = error ? "No se pudo publicar. Revisa el título y el texto." : "Noticia publicada.";
    if (error) return;
    form.reset();
    await noticias();
  });
  addEventListener("hashchange", () => location.hash === "#novedades" && noticias());

  // Envía a la base y muestra sus mensajes de error (están escritos en español).
  async function llamar(boton, funcion, datos) {
    boton.disabled = true;
    msg("Un momento…");
    const { data, error } = await db.rpc(funcion, datos);
    boton.disabled = false;
    msg(error ? (error.code === "P0001" ? error.message : "No se pudo completar. Inténtalo de nuevo.") : "");
    return { data, error };
  }

  // Desde "Mi cuenta": abrir ese ticket en Soporte.
  addEventListener("abrir-ticket", (e) => {
    location.hash = "soporte";
    setTimeout(() => abrirTicket(e.detail), 50);
  });

  $("#f-ticket").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget, d = Object.fromEntries(new FormData(form));
    const r = await llamar(form.querySelector("button"), "abrir_ticket", { p_categoria: d.categoria, p_asunto: d.asunto, p_texto: d.texto });
    if (r.error) return;
    form.reset();
    msg("Ticket enviado.");
    await abrirTicket(r.data);
  });
  $("#f-respuesta").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const r = await llamar(form.querySelector("button"), "responder_ticket", { p_ticket: abierto, p_texto: new FormData(form).get("texto") });
    if (r.error) return;
    form.reset();
    await abrirTicket(abierto);
  });
  document.querySelectorAll("[data-estado]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (b.dataset.estado === "cerrado" && !confirm("¿Cerrar este ticket?")) return;
      const r = await llamar(b, "estado_ticket", { p_ticket: abierto, p_estado: b.dataset.estado });
      if (!r.error) await abrirTicket(abierto);
    })
  );
  $("#atras").addEventListener("click", () => {
    abierto = null;
    $("#ticket").hidden = true;
    $("#lista-vista").hidden = false;
    msg("");
    listar();
  });
  document.querySelectorAll("[data-ver]").forEach((b) =>
    b.addEventListener("click", () => {
      ver = b.dataset.ver;
      document.querySelectorAll("[data-ver]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      listar();
    })
  );
  $("#salir").addEventListener("click", async () => {
    await db.auth.signOut();
    abierto = null;
    $("#ticket").hidden = true;
    $("#lista-vista").hidden = false;
    msg("Sesión cerrada.");
  });

  // Traer respuestas nuevas mientras la pantalla de soporte está a la vista.
  setInterval(() => {
    if (document.hidden || location.hash !== "#soporte" || $("#panel").hidden) return;
    abierto ? abrirTicket(abierto) : listar();
  }, 20000);

  let cola = Promise.resolve();
  db.auth.onAuthStateChange((evento, sesion) => {
    if (evento === "TOKEN_REFRESHED") return;
    // Fuera del callback para no bloquear la librería, y de uno en uno.
    setTimeout(() => (cola = cola.then(() => iniciar(sesion)).then(noticias).then(() => window.portal?.(db, perfil, usuario)).catch(() => msg("Sin conexión. Recarga la página."))), 0);
  });
})();
