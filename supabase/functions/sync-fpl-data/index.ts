import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const positionCodes: Record<number, string> = {
  1: 'GK',
  2: 'DEF',
  3: 'MID',
  4: 'FWD',
};

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authorization = request.headers.get('Authorization');

  if (!supabaseUrl || !serviceRoleKey || !anonKey || !authorization) {
    return Response.json({ error: 'Server configuration or authentication is missing.' }, { status: 500, headers: corsHeaders });
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: 'You must be signed in to sync football data.' }, { status: 401, headers: corsHeaders });
  }

  const db = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: recentRun } = await db
    .from('fpl_sync_runs')
    .select('finished_at')
    .eq('status', 'success')
    .order('finished_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (recentRun?.finished_at && Date.now() - new Date(recentRun.finished_at).getTime() < 4 * 60 * 1000) {
    return Response.json({
      status: 'skipped',
      message: 'Official FPL data was synced recently.',
      lastSyncedAt: recentRun.finished_at,
    }, { headers: corsHeaders });
  }

  const { data: run, error: runError } = await db
    .from('fpl_sync_runs')
    .insert({ status: 'running' })
    .select('id')
    .single();

  if (runError || !run) {
    return Response.json({ error: 'Could not start the data sync.' }, { status: 500, headers: corsHeaders });
  }

  try {
    const response = await fetch('https://fantasy.premierleague.com/api/bootstrap-static/', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-GB,en;q=0.9',
        'Origin': 'https://fantasy.premierleague.com',
        'Referer': 'https://fantasy.premierleague.com/',
        'Cache-Control': 'no-cache',
      },
    });
    if (!response.ok) throw new Error(`Official FPL returned HTTP ${response.status}`);

    const payload = await response.json();
    if (!Array.isArray(payload.teams) || !Array.isArray(payload.elements)) {
      throw new Error('Official FPL returned an unexpected data format.');
    }

    const syncedAt = new Date().toISOString();
    const clubRows = payload.teams.map((team: any) => ({
      provider_code: String(team.id),
      name: team.name,
      short_name: team.short_name,
      code: team.code,
      updated_at: syncedAt,
    }));

    const { data: clubs, error: clubsError } = await db
      .from('clubs')
      .upsert(clubRows, { onConflict: 'provider_code' })
      .select('id,provider_code');
    if (clubsError) throw clubsError;

    const clubIds = new Map((clubs ?? []).map((club: any) => [club.provider_code, club.id]));
    const playerRows = payload.elements.map((player: any) => {
      const clubId = clubIds.get(String(player.team));
      if (!clubId) throw new Error(`Missing club mapping for player ${player.id}`);
      return {
        provider_code: String(player.id),
        club_id: clubId,
        full_name: [player.first_name, player.second_name].filter(Boolean).join(' '),
        first_name: player.first_name,
        second_name: player.second_name,
        web_name: player.web_name,
        position_code: positionCodes[player.element_type] ?? null,
        price_tenths: player.now_cost,
        selected_by_percent: Number(player.selected_by_percent),
        total_points: player.total_points,
        form: Number(player.form),
        points_per_game: Number(player.points_per_game),
        minutes: player.minutes,
        goals_scored: player.goals_scored,
        assists: player.assists,
        clean_sheets: player.clean_sheets,
        goals_conceded: player.goals_conceded,
        saves: player.saves,
        bonus: player.bonus,
        bps: player.bps,
        yellow_cards: player.yellow_cards,
        red_cards: player.red_cards,
        status: player.status,
        chance_of_playing_next_round: player.chance_of_playing_next_round,
        photo: player.photo,
        is_active: player.status !== 'u',
        updated_at: syncedAt,
      };
    });

    for (let offset = 0; offset < playerRows.length; offset += 200) {
      const batch = playerRows.slice(offset, offset + 200);
      const { error } = await db.from('players').upsert(batch, { onConflict: 'provider_code' });
      if (error) throw error;
    }

    const { error: finishError } = await db
      .from('fpl_sync_runs')
      .update({
        status: 'success',
        clubs_synced: clubRows.length,
        players_synced: playerRows.length,
        finished_at: syncedAt,
      })
      .eq('id', run.id);
    if (finishError) throw finishError;

    return Response.json({
      status: 'success',
      clubsSynced: clubRows.length,
      playersSynced: playerRows.length,
      syncedAt,
    }, { headers: corsHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown sync error';
    await db.from('fpl_sync_runs').update({
      status: 'failed',
      error_message: message.slice(0, 1000),
      finished_at: new Date().toISOString(),
    }).eq('id', run.id);
    return Response.json({ error: message }, { status: 502, headers: corsHeaders });
  }
});
