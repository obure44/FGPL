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
    const upstreamHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept': 'application/json, text/plain, */*',
      'Accept-Language': 'en-GB,en;q=0.9',
      'Origin': 'https://fantasy.premierleague.com',
      'Referer': 'https://fantasy.premierleague.com/',
      'Cache-Control': 'no-cache',
    };

    let payload: any = null;
    let selectedProvider = 'official_fpl';
    const providerErrors: string[] = [];

    // Primary: official FPL public bootstrap endpoint.
    try {
      const response = await fetch('https://fantasy.premierleague.com/api/bootstrap-static/', {
        headers: upstreamHeaders,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      payload = await response.json();
      if (!Array.isArray(payload.teams) || !Array.isArray(payload.elements)) {
        throw new Error('unexpected payload format');
      }
    } catch (error) {
      providerErrors.push(`official_fpl: ${error instanceof Error ? error.message : String(error)}`);
    }

    // Fallback 1: retrieve the same public live feed through an independent proxy network.
    if (!payload) {
      try {
        const response = await fetch('https://proxy.cors.dev/https://fantasy.premierleague.com/api/bootstrap-static/', {
          headers: { 'Accept': 'application/json', 'User-Agent': 'FGPL-data-sync/1.0' },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const candidate = await response.json();
        if (!Array.isArray(candidate.teams) || !Array.isArray(candidate.elements)) {
          throw new Error('unexpected payload format');
        }
        payload = candidate;
        selectedProvider = 'official_fpl_proxy';
      } catch (error) {
        providerErrors.push(`official_fpl_proxy: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    // Fallback 2: latest daily 2026/27 bootstrap snapshot from a public archive.
    if (!payload) {
      try {
        const listingResponse = await fetch('https://api.github.com/repos/eicyer/fpl-snapshots/contents/raw?ref=main', {
          headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'FGPL-data-sync/1.0' },
        });
        if (!listingResponse.ok) throw new Error(`GitHub listing HTTP ${listingResponse.status}`);
        const folders = await listingResponse.json();
        const latestFolder = (folders as any[])
          .filter((item) => item.type === 'dir' && /^2026-/.test(item.name))
          .sort((a, b) => b.name.localeCompare(a.name))[0];
        if (!latestFolder) throw new Error('no 2026/27 snapshot folder found');

        const snapshotTime = Date.parse(latestFolder.name);
        if (!Number.isFinite(snapshotTime) || Date.now() - snapshotTime > 48 * 60 * 60 * 1000) {
          throw new Error('latest archived snapshot is older than 48 hours');
        }

        const filesResponse = await fetch(latestFolder.url, {
          headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'FGPL-data-sync/1.0' },
        });
        if (!filesResponse.ok) throw new Error(`GitHub snapshot listing HTTP ${filesResponse.status}`);
        const files = await filesResponse.json();
        const snapshotFile = (files as any[]).find((item) => item.name === 'bootstrap-static.json.gz');
        if (!snapshotFile?.download_url) throw new Error('bootstrap snapshot file not found');

        const snapshotResponse = await fetch(snapshotFile.download_url);
        if (!snapshotResponse.ok) throw new Error(`snapshot download HTTP ${snapshotResponse.status}`);
        const compressed = new Uint8Array(await snapshotResponse.arrayBuffer());
        const decompressed = new Response(
          new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')),
        );
        const candidate = await decompressed.json();
        if (!Array.isArray(candidate.teams) || !Array.isArray(candidate.elements)) {
          throw new Error('snapshot has an unexpected payload format');
        }
        payload = candidate;
        selectedProvider = 'fpl_daily_snapshot';
      } catch (error) {
        providerErrors.push(`fpl_daily_snapshot: ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    if (!payload) {
      throw new Error(`All FPL data sources failed. ${providerErrors.join(' | ')}`);
    }

    const syncedAt = new Date().toISOString();

    // Keep FGPL's Gameweek deadlines and states aligned with the same
    // official bootstrap payload used for player and club data.
    if (!Array.isArray(payload.events)) {
      throw new Error('The selected FPL data source did not provide Gameweek events.');
    }

    const { data: season, error: seasonError } = await db
      .from('seasons')
      .select('id')
      .eq('name', '2026/27')
      .single();
    if (seasonError || !season) {
      throw new Error('The FGPL 2026/27 season has not been configured.');
    }

    const gameweekRows = payload.events
      .filter((event: any) => Number.isInteger(event.id) && event.id > 0)
      .map((event: any) => ({
        season_id: season.id,
        number: event.id,
        deadline_at: event.deadline_time ?? null,
        status: event.finished ? 'finished' : event.is_current ? 'active' : 'upcoming',
      }));

    if (gameweekRows.length === 0) {
      throw new Error('The selected FPL data source returned no valid Gameweeks.');
    }

    const { error: gameweeksError } = await db
      .from('gameweeks')
      .upsert(gameweekRows, { onConflict: 'season_id,number' });
    if (gameweeksError) throw gameweeksError;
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
        provider: selectedProvider,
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
      gameweeksSynced: gameweekRows.length,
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
