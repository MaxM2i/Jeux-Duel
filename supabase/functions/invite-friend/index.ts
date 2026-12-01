import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Méthode non autorisée." }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";
    const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return new Response(JSON.stringify({ error: "Connecte-toi pour inviter un ami." }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });
    const { email } = await req.json();
    const clean = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return new Response(JSON.stringify({ error: "Adresse e-mail invalide." }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    if (clean === String(user.email || "").toLowerCase()) return new Response(JSON.stringify({ error: "Tu ne peux pas t’inviter toi-même." }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    const admin = createClient(url, service, { auth: { persistSession: false } });
    const { data: profile } = await admin.from("player_profiles").select("display_name").eq("user_id", user.id).maybeSingle();
    const origin = Deno.env.get("SITE_URL") || "https://maxm2i.github.io/Jeux-Duel/";
    // Si l’adresse appartient déjà à un membre, crée directement la demande d’ami.
    let existingUser = null;
    for (let page = 1; page <= 10 && !existingUser; page++) {
      const { data, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (listError) throw listError;
      existingUser = data.users.find((candidate) => (candidate.email || "").toLowerCase() === clean) || null;
      if (data.users.length < 1000) break;
    }
    if (existingUser) {
      const { error: friendError } = await admin.from("friendships").insert({ requester_id: user.id, addressee_id: existingUser.id, status: "pending" });
      if (friendError && friendError.code !== "23505") throw friendError;
      return new Response(JSON.stringify({ message: "Cette personne a déjà un compte : ta demande d’ami lui a été envoyée dans Jeux Créamaxx." }), { headers: { ...cors, "Content-Type": "application/json" } });
    }
    const { error } = await admin.auth.admin.inviteUserByEmail(clean, {
      redirectTo: origin,
      data: { invited_by: user.id, inviter_name: profile?.display_name || user.email || "Un joueur", invitation_kind: "friend" },
    });
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ message: "Invitation envoyée ! Ton ami recevra un e-mail pour rejoindre Jeux Créamaxx. Après son inscription, une demande d’ami apparaîtra dans son profil." }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error?.message || "Erreur inattendue." }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
