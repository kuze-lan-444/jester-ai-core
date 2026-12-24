"use strict";

const SETTINGS_COLUMNS = "guild_id,enabled,ticket_enabled,staff_assistant_enabled,guardian_enabled,guardian_auto_timeout,language,updated_at";
async function loadSettings(pool, guildId) {
  const read = () => pool.query("SELECT " + SETTINGS_COLUMNS + " FROM ai_guild_settings WHERE guild_id=$1", [guildId]);
  let result = await read();
  if (!result.rows[0]) {
    await pool.query("INSERT INTO ai_guild_settings(guild_id) VALUES($1) ON CONFLICT(guild_id) DO NOTHING", [guildId]);
    result = await read();
  }
  if (!result.rows[0]) throw Object.assign(new Error("AI guild settings missing"), { code: "settings_not_found" });
  return result.rows[0];
}
function settingsError(error) {
  if (error?.code === "42P01" || error?.code === "42703") return "ai_schema_unavailable";
  if (error?.code === "42501") return "ai_database_permission_denied";
  return "guild_settings_unavailable";
}
async function loadPremiumData(pool, guildId, onMetricsError = () => {}) {
  const settings = await loadSettings(pool, guildId);
  // Optional reporting must not block owner/staff/ticket switches.
  const [usage, knowledge] = await Promise.allSettled([
    pool.query(`WITH monthly AS (
      SELECT usage_type,input_tokens,output_tokens,to_jsonb(u)->'model_usage' AS details
      FROM ai_usage u WHERE guild_id=$1 AND created_at>=date_trunc('month',NOW())
    ), breakdown AS (
      SELECT item->>'provider' AS provider,item->>'model' AS model,
        SUM(COALESCE((item->>'input')::bigint,input_tokens)) AS input,
        SUM(COALESCE((item->>'output')::bigint,output_tokens)) AS output
      FROM monthly LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(details)='array' THEN details ELSE '[]'::jsonb END) AS item ON true
      GROUP BY 1,2
    )
    SELECT COUNT(*) FILTER (WHERE usage_type='message')::int AS messages,
      COALESCE(SUM(input_tokens),0)::bigint AS input,
      COALESCE(SUM(output_tokens),0)::bigint AS output,
      COALESCE(SUM(input_tokens+output_tokens),0)::bigint AS tokens,
      (SELECT json_agg(b ORDER BY b.input+b.output DESC) FROM breakdown b WHERE b.input+b.output>0) AS models
    FROM monthly`, [guildId]),
    pool.query("SELECT COUNT(*) FILTER (WHERE status='approved')::int AS approved, COUNT(*) FILTER (WHERE status='pending')::int AS pending FROM ai_knowledge_documents WHERE scope_type='guild' AND scope_id=$1", [guildId])
  ]);
  if (usage.status === "rejected") onMetricsError("usage", usage.reason);
  if (knowledge.status === "rejected") onMetricsError("knowledge", knowledge.reason);
  return {
    settings,
    usage: usage.status === "fulfilled" ? usage.value.rows[0] : null,
    knowledge: knowledge.status === "fulfilled" ? knowledge.value.rows[0] : null
  };
}
async function savePremiumSettings(pool, guildId, actorId, body) {
  const fields = Object.keys(body);
  const values = [guildId];
  const assignments = fields.map((key, index) => {
    values.push(body[key]);
    return key + "=$" + (index+2);
  });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query("UPDATE ai_guild_settings SET " + assignments.join(",") + ",updated_at=NOW() WHERE guild_id=$1 RETURNING " + SETTINGS_COLUMNS, values);
    if (!result.rows[0]) throw Object.assign(new Error("AI guild settings missing"), { code: "settings_not_found" });
    await client.query("INSERT INTO ai_action_audit(guild_id,actor_id,action,authorized,reason) VALUES($1,$2,'premium.guild.settings.update',TRUE,$3)", [guildId,actorId,fields.join(",")]);
    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(()=>{});
    throw error;
  } finally { client.release(); }
}
module.exports = { loadSettings, loadPremiumData, savePremiumSettings, settingsError };
