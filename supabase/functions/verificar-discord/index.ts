import { createClient } from "jsr:@supabase/supabase-js@2";

// Comprueba con Discord que quien inició sesión está en el servidor de Sintonia RP.
const INVITACION = "HRPmJtTyhm";
const cors = {
  "Access-Control-Allow-Origin": "https://sintoniarp.netlify.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const responder = (cuerpo: unknown, status = 200) => Response.json(cuerpo, { status, headers: cors });

async function discord(ruta: string, token?: string) {
  const r = await fetch("https://discord.com/api/v10" + ruta, token ? { headers: { Authorization: "Bearer " + token } } : {});
  if (!r.ok) throw new Error("Discord " + r.status);
  return r.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user } } = await admin.auth.getUser(jwt);
    const identidad = user?.identities?.find((i) => i.provider === "discord");
    if (!user || !identidad) return responder({ error: "Inicia sesión con Discord." }, 401);
    const { token } = await req.json();
    const yo = await discord("/users/@me", token);
    // El token debe ser de la misma cuenta con la que se inició sesión.
    if (yo.id !== (identidad.identity_data?.provider_id ?? identidad.identity_data?.sub)) {
      return responder({ error: "La cuenta de Discord no coincide." }, 403);
    }
    const [invitacion, servidores] = await Promise.all([
      discord("/invites/" + INVITACION),
      discord("/users/@me/guilds", token),
    ]);
    const miembro = servidores.some((s: { id: string }) => s.id === invitacion.guild.id);
    const { error } = await admin.from("perfiles").update({
      discord_id: yo.id,
      discord_nombre: yo.global_name || yo.username,
      discord_usuario: yo.username,
      miembro_en: miembro ? new Date().toISOString() : null,
    }).eq("id", user.id);
    if (error) throw error;
    return responder({ miembro });
  } catch (e) {
    console.error(e);
    return responder({ error: "No se pudo verificar. Inténtalo de nuevo." }, 500);
  }
});
