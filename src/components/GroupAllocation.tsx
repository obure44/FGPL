import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';

type SquadPlayer = {
  id: string;
  player: { web_name: string; full_name: string; position_code: string; clubs: { short_name: string } | null };
};

function makeGroups(ids: string[], count: number) {
  const sizes = count === 5 ? [3, 3, 3, 3, 3]
    : count === 6 ? [3, 3, 3, 2, 2, 2]
    : [3, 2, 2, 2, 2, 2, 2];
  let offset = 0;
  return sizes.map(size => {
    const group = ids.slice(offset, offset + size);
    offset += size;
    return group;
  });
}

export default function GroupAllocation() {
  const [players, setPlayers] = useState<SquadPlayer[]>([]);
  const [groups, setGroups] = useState<string[][]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [hasSquad, setHasSquad] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  async function loadAllocation() {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const { data: userData } = await supabase.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) { setError('Please log in to manage your groups.'); setLoading(false); return; }

    const { data: team, error: teamError } = await supabase.from('fantasy_teams')
      .select('id').eq('owner_id', userId).maybeSingle();
    if (teamError || !team) { setError(teamError?.message ?? 'Your fantasy team could not be found.'); setLoading(false); return; }

    const { data: season } = await supabase.from('seasons').select('id').eq('name', '2026/27').maybeSingle();
    if (!season) { setError('The 2026/27 season is not configured.'); setLoading(false); return; }

    const { data: squad, error: squadError } = await supabase.from('squads')
      .select('id,status').eq('team_id', team.id).eq('season_id', season.id).maybeSingle();
    if (squadError || !squad || !['draft', 'submitted'].includes(squad.status)) {
      setHasSquad(false);
      setPlayers([]);
      setGroups([]);
      setError(squadError?.message ?? 'Save your 15-player squad in Squad Builder before allocating groups.');
      setLoading(false);
      return;
    }

    setIsSubmitted(squad.status === 'submitted');

    const { data: rows, error: rowsError } = await supabase.from('squad_players')
      .select('id,player:players(web_name,full_name,position_code,clubs(short_name))')
      .eq('squad_id', squad.id);
    if (rowsError) { setError(rowsError.message); setLoading(false); return; }
    const squadRows = (rows ?? []) as unknown as SquadPlayer[];
    if (squadRows.length !== 15) {
      setError('Your saved squad must contain 15 players before group allocation.');
      setHasSquad(false);
      setLoading(false);
      return;
    }
    setPlayers(squadRows);
    setHasSquad(true);

    const { data: savedGroups, error: groupsError } = await supabase.from('player_groups')
      .select('id,group_number,group_members(squad_player_id)')
      .eq('squad_id', squad.id).order('group_number');
    if (groupsError) { setError(groupsError.message); setGroups(makeGroups(squadRows.map(p => p.id), 5)); setIsEditing(true); }
    else if (savedGroups?.length) {
      const mapped = savedGroups.map((group: any) =>
        (group.group_members ?? []).map((member: { squad_player_id: string }) => member.squad_player_id));
      const assigned = mapped.flat();
      if (assigned.length === 15 && new Set(assigned).size === 15) {
        setGroups(mapped);
        setIsEditing(false);
      } else {
        setGroups(makeGroups(squadRows.map(p => p.id), 5));
        setIsEditing(true);
      }
    } else {
      setGroups(makeGroups(squadRows.map(p => p.id), 5));
      setIsEditing(true);
    }
    setLoading(false);
  }

  useEffect(() => { void loadAllocation(); }, []);

  const playerMap = useMemo(() => new Map(players.map(player => [player.id, player])), [players]);
  const assignedCount = groups.reduce((sum, group) => sum + group.length, 0);
  const valid = hasSquad && groups.length >= 5 && groups.length <= 7
    && groups.every(group => group.length === 2 || group.length === 3)
    && assignedCount === 15 && new Set(groups.flat()).size === 15;

  function changeGroupCount(count: number) {
    setGroups(makeGroups(players.map(player => player.id), count));
    setNotice('');
    setError('');
  }

  function movePlayer(playerId: string, destination: number) {
    setGroups(current => {
      const next = current.map(group => group.filter(id => id !== playerId));
      if (!next[destination].includes(playerId)) next[destination] = [...next[destination], playerId];
      return next;
    });
    setNotice('');
  }

  async function save() {
    if (!supabase || !valid) return;
    setSaving(true); setError(''); setNotice('');
    const { error: saveError } = await supabase.rpc('save_group_allocation', { p_groups: groups });
    if (saveError) setError(saveError.message);
    else {
      setNotice('Squad submitted successfully. Your 15 players and group allocation are now locked and ready for transfers.');
      setIsEditing(false);
      setIsSubmitted(true);
    }
    setSaving(false);
  }

  return <div className="group-allocation">
    <div className="builder-heading">
      <div><p className="eyebrow">2026/27 SEASON</p><h1>Group allocation</h1><p className="intro">Place all 15 squad players into groups of two or three.</p></div>
      <div className="builder-actions">
        {hasSquad && !isEditing && !isSubmitted && <button className="primary-action" onClick={save} disabled={loading || saving || !valid}>{saving ? 'Submitting squad…' : 'Finalize squad'}</button>}
        {hasSquad && !isEditing && !isSubmitted && <button className="secondary-action" onClick={() => { setIsEditing(true); setNotice(''); setError(''); }} disabled={loading || saving}>Edit groups</button>}
      </div>
    </div>
    <div className="group-summary">
      <div><span>Squad players</span><strong>{players.length}/15</strong></div>
      <div><span>Number of groups</span><strong>{groups.length}</strong></div>
      <div><span>Players assigned</span><strong>{assignedCount}/15</strong></div>
    </div>
    {notice && <p className="builder-notice" role="status"><CheckCircle2 size={15}/> {notice}</p>}
    {error && <p className="builder-error" role="alert">{error}</p>}
    {!loading && hasSquad && <>
      {isSubmitted && <p className="builder-notice" role="status">Your squad is submitted. Individual and group transfers can now be made before each Gameweek deadline.</p>}
      {isEditing && <section className="group-controls">
        <div><strong>Choose your group structure</strong><p>You can use five groups of three, or combine groups of two and three.</p></div>
        <select value={groups.length} onChange={event => changeGroupCount(Number(event.target.value))} aria-label="Number of groups">
          <option value={5}>5 groups · 3 players each</option>
          <option value={6}>6 groups · 3 groups of 3 and 3 groups of 2</option>
          <option value={7}>7 groups · 1 group of 3 and 6 groups of 2</option>
        </select>
      </section>}
      <div className="group-grid">
        {groups.map((group, index) => <section className="group-card" key={index}>
          <div className="group-card-heading"><span className="group-number">G{index + 1}</span><div><strong>Group {index + 1}</strong><span>{group.length} / 3 players</span></div><Users size={17}/></div>
          {group.map(playerId => {
            const player = playerMap.get(playerId);
            if (!player) return null;
            return <div className="group-player" key={playerId}>
              <div><strong>{player.player.web_name}</strong><span>{player.player.clubs?.short_name ?? 'Club'} · {player.player.position_code}</span></div>
              {isEditing && <select value={index} onChange={event => movePlayer(playerId, Number(event.target.value))} aria-label={`Move ${player.player.web_name} to group`}>
                {groups.map((_, groupIndex) => <option key={groupIndex} value={groupIndex}>Group {groupIndex + 1}</option>)}
              </select>}
            </div>;
          })}
          {isEditing && <div className={group.length >= 2 && group.length <= 3 ? 'group-size valid' : 'group-size invalid'}>
            {group.length === 2 || group.length === 3 ? 'Valid group size' : group.length < 2 ? 'Needs at least 2 players' : 'Maximum 3 players'}
          </div>}
        </section>)}
      </div>
      {isEditing && <>
        <div className="group-save-row"><p>Players can be from the same club or different clubs. Every player must appear in exactly one group.</p><button className="primary-action" onClick={save} disabled={!valid || saving}>{saving ? 'Submitting squad…' : 'Accept groups and submit squad'}</button></div>
        {!valid && <p className="validation-hint">Each group must contain 2 or 3 players, and all 15 players must be assigned once.</p>}
      </>}
    </>}
    {!loading && !hasSquad && <div className="empty-state"><h3>Squad required</h3><p>Go to Squad Builder, save a complete 15-player draft, then return here.</p></div>}
  </div>;
}
