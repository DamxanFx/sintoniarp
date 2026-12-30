// Cuentas de jugadores (Supabase). La clave "publishable" es pública por diseño:
// lo que cada usuario puede ver o cambiar lo decide la base de datos.
(() => {
  const hashInicial = location.hash;
  const $ = (s) => document.querySelector(s);
  const msg = (t, id = "#cuenta-msg") => ($(id).textContent = t);
  const RANGOS = { dueno: "Dueño", co_owner: "Co-Owner", administrador: "Administrador", moderador: "Moderador", soporte: "Soporte", jugador: "Jugador" };
  if (!window.supabase) return msg("No se pudo cargar el sistema de cuentas. Recarga la página.");

  const db = window.supabase.createClient(
    "https://rzoeeeyjpmajpvycymzm.supabase.co",
    "sb_publishable_tdXKUBzX65zMwvjNTj71kA_Ti0aHFAe"
  );
  const volver = location.origin + "/";

  const ERRORES = {
    invalid_credentials: "Correo o contraseña incorrectos.",
    email_not_confirmed: "Primero confirma tu correo con el enlace que te enviamos.",
    over_email_send_rate_limit: "Se enviaron demasiados correos. Inténtalo más tarde.",
    email_address_not_authorized: "El envío de correos aún no está activado para esta dirección.",
    user_already_exists: "Ese correo ya tiene una cuenta.",
    weak_password: "Usa una contraseña más larga o difícil.",
    same_password: "La contraseña nueva debe ser distinta.",
    23505: "Ese nombre de jugador ya está en uso.",
  };
  const explicar = (e) => ERRORES[e.code] || "No se pudo completar. Inténtalo de nuevo.";

  async function pintar(sesion) {
    $("#sin-sesion").hidden = !!sesion;
    $("#con-sesion").hidden = !sesion;
    $("#nav-cuenta").textContent = sesion ? "Mi cuenta" : "Iniciar sesión";
    if (!sesion) return;
    const { data, error } = await db.from("perfiles").select("nombre,rol,creado").eq("id", sesion.user.id).single();
    if (error) return msg("No se pudo cargar tu perfil. Recarga la página.");
    $("#p-nombre").textContent = data.nombre || "Sin nombre de jugador";
    $("#p-correo").textContent = sesion.user.email;
    $("#p-rol").textContent = RANGOS[data.rol] || data.rol;
    $("#p-fecha").textContent = new Date(data.creado).toLocaleDateString("es-DO");
  }

  db.auth.onAuthStateChange((evento, sesion) => {
    // Fuera del callback para no bloquear la librería.
    setTimeout(() => {
      if (evento === "PASSWORD_RECOVERY") location.hash = "nueva-clave";
      pintar(sesion);
    }, 0);
  });
  if (hashInicial.includes("error_code=")) {
    location.hash = "cuenta";
    msg("El enlace venció o ya se usó. Pide uno nuevo.");
  }

  function enviar(id, accion, salida = "#cuenta-msg") {
    $(id).addEventListener("submit", async (e) => {
      e.preventDefault();
      const form = e.currentTarget, boton = form.querySelector("button");
      const datos = Object.fromEntries(new FormData(form));
      boton.disabled = true;
      msg("Un momento…", salida);
      try {
        const { error, texto } = await accion(datos);
        msg(error ? explicar(error) : texto, salida);
        if (!error) form.reset();
      } catch {
        msg("Sin conexión. Inténtalo de nuevo.", salida);
      }
      boton.disabled = false;
    });
  }

  enviar("#f-entrar", async (d) => {
    const { error } = await db.auth.signInWithPassword({ email: d.correo, password: d.clave });
    return { error, texto: "Sesión iniciada." };
  });
  enviar("#f-registro", async (d) => {
    const { data, error } = await db.auth.signUp({
      email: d.correo,
      password: d.clave,
      options: { data: { nombre: d.nombre }, emailRedirectTo: volver },
    });
    return { error, texto: data?.session ? "Cuenta creada." : "Revisa tu correo y toca el enlace para confirmar la cuenta." };
  });
  enviar("#f-recuperar", async (d) => {
    const { error } = await db.auth.resetPasswordForEmail(d.correo, { redirectTo: volver });
    return { error, texto: "Si ese correo tiene cuenta, recibirás un enlace para cambiar la contraseña." };
  });
  enviar("#f-clave", async (d) => {
    const { error } = await db.auth.updateUser({ password: d.clave });
    return { error, texto: "Contraseña guardada. Ya puedes ir a Mi cuenta." };
  }, "#clave-msg");
  enviar("#f-nombre", async (d) => {
    const { data } = await db.auth.getUser();
    const { error } = await db.from("perfiles").update({ nombre: d.nombre }).eq("id", data.user.id);
    if (!error) $("#p-nombre").textContent = d.nombre;
    return { error, texto: "Nombre guardado." };
  });

  $("#salir").addEventListener("click", async () => {
    await db.auth.signOut();
    msg("Sesión cerrada.");
  });
  document.querySelectorAll("[data-form]").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("[data-form]").forEach((x) => {
        x.setAttribute("aria-pressed", x === b);
        $("#" + x.dataset.form).hidden = x !== b;
      });
      msg("");
    })
  );
})();
