import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Info, Plus, Search } from 'lucide-react';
import { supabase } from '../lib/supabase';

type Player = {
  id: string; squadPlayerId?: string; full_name: string; web_name: string;
  position_code: 'GK' | 'DEF' | 'MID' | 'FWD'; price_tenths: number;
  total_points: number; form: number | null; club_id: string; purchase_price_tenths: number;
  clubs: { name: string; short_name: string } | null;
};
type Group = { id: string; group_number: number; members: Player[] };

const money = (value: number) => `£${(value / 10).toFixed(1)}m`;
const positions = ['GK', 'DEF', 'MID', 'FWD'] as const;

export default function Transfers() {
  const [tab, setTab] = useState<'individual' | 'group'>('individual');
  const [players, setPlayers] = useState<Player[]>([]);
  const [availablePlayers, setAvailablePlayers] = useState<Player[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailPlayer, setDetailPlayer] = useState<Player | null>(null);
  const [detailGroup, setDetailGroup] = useState<Group | null>(null);
  const [infoGroup, setInfoGroup] = useState<Group | null>(null);
  const [memberIndex, setMemberIndex] = useState(0);
  const [replacingPlayer, setReplacingPlayer] = useState<Player | null>(null);
  const [replacingGroup, setReplacingGroup] = useState<Group | null>(null);
  const [candidateMode, setCandidateMode] = useState<'tailor' | 'create'>('tailor');
  const [candidateIds, setCandidateIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [touchX, setTouchX] = useState<number | null>(null);
  const [transferStatus, setTransferStatus] = useState<any>(null);
  const [selectedReplacement, setSelectedReplacement] = useState<Player | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);

  async function load() {
    if (!supabase) return;
    setLoading(true); setError('');
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) { setError('Sign in to view your squad.'); setLoading(false); return; }
    const { data: team } = await supabase.from('fantasy_teams').select('id').eq('owner_id', auth.user.id).maybeSingle();
    const { data: season } = await supabase.from('seasons').select('id').eq('name', '2026/27').maybeSingle();
    if (!team || !season) { setError('Your FGPL team or season could not be found.'); setLoading(false); return; }
    const { data: squad, error: squadError } = await supabase.from('squads').select('id,status')
      .eq('team_id', team.id).eq('season_id', season.id).maybeSingle();
    if (squadError || !squad) { setError(squadError?.message ?? 'Save your squad and allocate your groups before making transfers.'); setLoading(false); return; }
    const { data: rows, error: rowsError } = await supabase.from('squad_players')
      .select('id,purchase_price_tenths,player:players(id,full_name,web_name,position_code,price_tenths,total_points,form,club_id,clubs(name,short_name))')
      .eq('squad_id', squad.id);
    if (rowsError) { setError(rowsError.message); setLoading(false); return; }
    const mapped = (rows ?? []).map((row: any) => ({ ...row.player, squadPlayerId: row.id, purchase_price_tenths: row.purchase_price_tenths })) as Player[];
    setPlayers(mapped);
    const { data: statusData, error: statusError } = await supabase.rpc('get_individual_transfer_status');
    if (statusError) setError(statusError.message);
    else setTransferStatus(statusData);
    const { data: groupRows, error: groupError } = await supabase.from('player_groups')
      .select('id,group_number,group_members(squad_player_id)')
      .eq('squad_id', squad.id).order('group_number');
    if (groupError) setError(groupError.message);
    else {
      const bySquadPlayer = new Map(mapped.map(player => [player.squadPlayerId, player]));
      setGroups((groupRows ?? []).map((group: any) => ({
        id: group.id, group_number: group.group_number,
        members: (group.group_members ?? []).map((member: any) => bySquadPlayer.get(member.squad_player_id)).filter(Boolean),
      })));
    }
    setLoading(false);
  }
  useEffect(() => { void load(); }, []);

  const squadIds = useMemo(() => new Set(players.map(player => player.id)), [players]);
  const outgoingGroupValue = replacingGroup?.members.reduce((sum, player) => sum + player.price_tenths, 0) ?? 0;
  const outgoingSalePrice = replacingPlayer ? replacingPlayer.purchase_price_tenths + Math.max(0, Math.floor((replacingPlayer.price_tenths - replacingPlayer.purchase_price_tenths) / 2)) : 0;
  const individualBudget = outgoingSalePrice + (transferStatus?.bankTenths ?? 0);
  const candidatePool = useMemo(() => {
    const term = search.trim().toLowerCase();
    return availablePlayers.filter(player => !squadIds.has(player.id)
      && player.price_tenths > 0
      && (!term || player.web_name.toLowerCase().includes(term) || player.full_name.toLowerCase().includes(term)
        || (player.clubs?.name ?? '').toLowerCase().includes(term)));
  }, [search, squadIds, availablePlayers]);
  // The player catalogue is loaded separately from the current squad.
  useEffect(() => {
    if (!supabase) return;
    supabase.from('players').select('id,full_name,web_name,position_code,price_tenths,total_points,form,club_id,clubs(name,short_name)')
      .eq('is_active', true).order('web_name').then(({ data }) => setAvailablePlayers((data ?? []) as unknown as Player[]));
  }, []);

  async function confirmIndividualTransfer() {
    if (!supabase || !replacingPlayer || !selectedReplacement || transferBusy || !transferStatus?.canTransfer) return;
    setTransferBusy(true); setError(''); setNotice('');
    const { data, error: transferError } = await supabase.rpc('make_individual_transfer', {
      p_outgoing_player_id: replacingPlayer.id,
      p_incoming_player_id: selectedReplacement.id,
    });
    if (transferError) setError(transferError.message);
    else {
      const cost = data?.pointsCost ?? 0;
      setNotice(cost > 0 ? 'Transfer completed for GW' + data.gameweekNumber + '. 4 points deducted.' : 'Transfer completed for GW' + data?.gameweekNumber + '. No points deducted.');
      setSelectedReplacement(null); setReplacingPlayer(null); setDetailPlayer(null);
      await load();
    }
    setTransferBusy(false);
  }

  function showGroupInfo(group: Group) { setInfoGroup(group); setMemberIndex(0); }
  function moveMember(direction: number) {
    if (!infoGroup) return;
    setMemberIndex(index => (index + direction + infoGroup.members.length) % infoGroup.members.length);
  }
  function startGroupReplacement(group: Group) {
    setReplacingGroup(group); setDetailGroup(null); setCandidateMode('tailor'); setCandidateIds([]); setSearch('');
  }
  function toggleCandidate(id: string) {
    setCandidateIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }
  const selectedCandidateValue = candidateIds.reduce((sum, id) => sum + (availablePlayers.find(player => player.id === id)?.price_tenths ?? 0), 0);
  const selectedCandidateValid = Boolean(replacingGroup && candidateIds.length === replacingGroup.members.length
    && selectedCandidateValue <= outgoingGroupValue);
  const clubCounts = useMemo(() => players.reduce<Record<string, number>>((acc, player) => {
    acc[player.club_id] = (acc[player.club_id] ?? 0) + 1; return acc;
  }, {}), [players]);
  const candidateClubValid = candidateIds.every(id => {
    const player = availablePlayers.find(item => item.id === id);
    if (!player) return false;
    const chosenSameClub = candidateIds.filter(candidateId => availablePlayers.find(item => item.id === candidateId)?.club_id === player.club_id).length;
    return (clubCounts[player.club_id] ?? 0) - (replacingGroup?.members.filter(member => member.club_id === player.club_id).length ?? 0) + chosenSameClub <= 3;
  });

  if (loading) return <div className="transfer-page"><p className="eyebrow">2026/27 SEASON</p><h1>Transfers</h1><p className="empty-state">Loading your squad…</p></div>;
  if (error && players.length === 0) return <div className="transfer-page"><p className="eyebrow">2026/27 SEASON</p><h1>Transfers</h1><p className="builder-error">{error}</p></div>;

  return <div className="transfer-page">
    <div className="builder-heading"><div><p className="eyebrow">2026/27 SEASON</p><h1>Transfers</h1><p className="intro">Manage your individual players and FGPL groups.</p></div></div>
    <div className="transfer-tabs" role="tablist">
      <button className={tab === 'individual' ? 'selected' : ''} onClick={() => { setTab('individual'); setDetailPlayer(null); setReplacingPlayer(null); }} role="tab">Individual transfer</button>
      <button className={tab === 'group' ? 'selected' : ''} onClick={() => { setTab('group'); setDetailGroup(null); setReplacingGroup(null); setInfoGroup(null); }} role="tab">Group transfer</button>
    </div>
    {transferStatus && <section className="transfer-status-panel">
      <div><span>Next Gameweek</span><strong>{transferStatus.gameweekNumber ? 'GW' + transferStatus.gameweekNumber : 'Unavailable'}</strong></div>
      <div><span>Free transfers</span><strong>{transferStatus.freeTransfers ?? (transferStatus.available ? 'Unlimited' : '—')}</strong></div>
      <div><span>Bank</span><strong>{money(transferStatus.bankTenths ?? 0)}</strong></div>
      <div><span>Points deducted</span><strong>{transferStatus.pointsDeducted ?? 0}</strong></div>
      {transferStatus.deadlineAt && <p>Deadline: {new Date(transferStatus.deadlineAt).toLocaleString()}</p>}
      {transferStatus.squadStatus !== 'submitted' && <p className="builder-error">Finalize your squad and accept your groups before making transfers.</p>}
    </section>}
    {notice && <p className="builder-notice">{notice}</p>}
    {error && <p className="builder-error">{error}</p>}

    {tab === 'individual' && !replacingPlayer && !detailPlayer && <section className="transfer-board">
      <div className="transfer-board-heading"><div><strong>My squad</strong><span>Tap a player to view details and replacement options.</span></div><span>{players.length}/15 players</span></div>
      <div className="transfer-pitch">
        {positions.map(position => <div className={`pitch-line ${position.toLowerCase()}`} key={position}>
          {players.filter(player => player.position_code === position).map(player => <button className="pitch-player" key={player.id} onClick={() => setDetailPlayer(player)}>
            <strong>{player.web_name}</strong><span>{money(player.price_tenths)}</span>
          </button>)}
        </div>)}
      </div>
      <p className="pitch-hint">Player cards show name and current price. Select a player to open their details.</p>
    </section>}

    {tab === 'individual' && detailPlayer && !replacingPlayer && <section className="transfer-detail">
      <button className="back-link" onClick={() => setDetailPlayer(null)}><ArrowLeft size={15}/> Back to squad</button>
      <div className="detail-hero"><span className="detail-position">{detailPlayer.position_code}</span><div><p className="eyebrow">PLAYER DETAILS</p><h2>{detailPlayer.web_name}</h2><span>{detailPlayer.clubs?.name} · {detailPlayer.full_name}</span></div><strong>{money(detailPlayer.price_tenths)}</strong></div>
      <div className="detail-stats"><div><span>Price</span><strong>{money(detailPlayer.price_tenths)}</strong></div><div><span>Total points</span><strong>{detailPlayer.total_points}</strong></div><div><span>Form</span><strong>{detailPlayer.form ?? '—'}</strong></div></div>
      <button className="primary-action" onClick={() => { setReplacingPlayer(detailPlayer); setSearch(''); }}>Remove and replace</button>
    </section>}

    {tab === 'individual' && replacingPlayer && <section className="transfer-candidates">
      <button className="back-link" onClick={() => setReplacingPlayer(null)}><ArrowLeft size={15}/> Back to {replacingPlayer.web_name}</button>
      <div className="transfer-board-heading"><div><strong>Replace {replacingPlayer.web_name}</strong><span>Choose a player in the same position. Available: {money(individualBudget)} including bank.</span></div><strong>{money(replacingPlayer.price_tenths)}</strong></div>
      <label className="player-search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search players or clubs"/></label>
      <div className="transfer-candidate-list">{candidatePool.filter(player => player.position_code === replacingPlayer.position_code && player.price_tenths <= individualBudget).map(player => <div className="player-row" key={player.id}><div className="player-position">{player.position_code}</div><div className="player-info"><strong>{player.web_name}</strong><span>{player.clubs?.short_name} · {player.total_points} pts</span></div><div className="player-stats"><strong>{money(player.price_tenths)}</strong></div><button className={selectedReplacement?.id === player.id ? 'player-action remove' : 'player-action'} onClick={() => setSelectedReplacement(player)} aria-label={`Select ${player.web_name}`}><Plus size={16}/></button></div>)}</div>
      {selectedReplacement && <div className="transfer-confirm-panel"><div><strong>Confirm replacement</strong><span>{replacingPlayer.web_name} → {selectedReplacement.web_name}</span><span>Incoming price: {money(selectedReplacement.price_tenths)}</span></div><button className="primary-action" onClick={confirmIndividualTransfer} disabled={transferBusy || !transferStatus?.canTransfer}>{transferBusy ? 'Processing…' : 'Confirm transfer'}</button></div>}
    </section>}

    {tab === 'group' && !replacingGroup && !detailGroup && !infoGroup && <section className="transfer-board">
      <div className="transfer-board-heading"><div><strong>My groups</strong><span>Select a group card to replace it. Use ⓘ to inspect its members.</span></div><span>{groups.length} groups</span></div>
      {groups.length === 0 ? <p className="empty-state">Allocate your 15 players into groups before making group transfers.</p> : <div className="transfer-group-grid">
        {[...groups].sort((a, b) => a.group_number - b.group_number).map(group => <article className="transfer-group-card" key={group.id} onClick={() => setDetailGroup(group)}>
          <button className="group-info-button" aria-label={`View Group ${group.group_number} members`} onClick={event => { event.stopPropagation(); showGroupInfo(group); }}><Info size={16}/></button>
          <span className="transfer-group-number">{group.group_number}</span><strong>Group {group.group_number}</strong>
          <span className="transfer-group-value">{money(group.members.reduce((sum, player) => sum + player.price_tenths, 0))}</span>
          <span className="transfer-group-count">{group.members.length} players</span>
        </article>)}
      </div>}
    </section>}

    {tab === 'group' && infoGroup && <section className="transfer-detail">
      <button className="back-link" onClick={() => setInfoGroup(null)}><ArrowLeft size={15}/> Back to groups</button>
      <div className="detail-hero"><span className="detail-position">G{infoGroup.group_number}</span><div><p className="eyebrow">GROUP MEMBERS</p><h2>Group {infoGroup.group_number}</h2><span>{infoGroup.members.length} players · {money(infoGroup.members.reduce((sum, player) => sum + player.price_tenths, 0))}</span></div></div>
      <div className="member-swipe" onTouchStart={event => setTouchX(event.touches[0].clientX)} onTouchEnd={event => { if (touchX === null) return; const delta = event.changedTouches[0].clientX - touchX; if (Math.abs(delta) > 35) moveMember(delta < 0 ? 1 : -1); setTouchX(null); }}>
        <button className="member-nav" onClick={() => moveMember(-1)} aria-label="Previous member"><ChevronLeft/></button>
        <div className="member-profile"><span>{infoGroup.members[memberIndex]?.position_code}</span><h2>{infoGroup.members[memberIndex]?.web_name}</h2><p>{infoGroup.members[memberIndex]?.clubs?.name}</p><strong>{money(infoGroup.members[memberIndex]?.price_tenths ?? 0)}</strong><small>{infoGroup.members[memberIndex]?.total_points} points · Form {infoGroup.members[memberIndex]?.form ?? '—'}</small><div className="member-dots">{infoGroup.members.map((member, index) => <i className={index === memberIndex ? 'active' : ''} key={member.id}/>)}</div></div>
        <button className="member-nav" onClick={() => moveMember(1)} aria-label="Next member"><ChevronRight/></button>
      </div>
      <p className="pitch-hint">Swipe left for the next member or right for the previous member.</p>
    </section>}

    {tab === 'group' && detailGroup && !replacingGroup && <section className="transfer-detail">
      <button className="back-link" onClick={() => setDetailGroup(null)}><ArrowLeft size={15}/> Back to groups</button>
      <div className="detail-hero"><span className="detail-position">G{detailGroup.group_number}</span><div><p className="eyebrow">GROUP DETAILS</p><h2>Group {detailGroup.group_number}</h2><span>{detailGroup.members.length} players</span></div><strong>{money(detailGroup.members.reduce((sum, player) => sum + player.price_tenths, 0))}</strong></div>
      <div className="detail-member-list">{detailGroup.members.map(player => <div key={player.id}><span>{player.web_name}</span><strong>{money(player.price_tenths)}</strong></div>)}</div>
      <div className="group-detail-actions"><button className="secondary-action" onClick={() => setDetailGroup(null)}>Remove</button><button className="primary-action" onClick={() => startGroupReplacement(detailGroup)}>Replace</button></div>
    </section>}

    {tab === 'group' && replacingGroup && <section className="transfer-candidates">
      <button className="back-link" onClick={() => setReplacingGroup(null)}><ArrowLeft size={15}/> Back to Group {replacingGroup.group_number}</button>
      <div className="transfer-board-heading"><div><strong>Replace Group {replacingGroup.group_number}</strong><span>Maximum incoming group value: {money(outgoingGroupValue)}</span></div><strong>{replacingGroup.members.length} players</strong></div>
      <div className="transfer-tabs inner-tabs"><button className={candidateMode === 'tailor' ? 'selected' : ''} onClick={() => { setCandidateMode('tailor'); setCandidateIds([]); }}>Tailor made</button><button className={candidateMode === 'create' ? 'selected' : ''} onClick={() => { setCandidateMode('create'); setCandidateIds([]); }}>Self create</button></div>
      <label className="player-search"><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search players or clubs"/></label>
      {candidateMode === 'tailor' ? <div className="tailored-groups">
        <p className="pitch-hint">Suggested groups use the same number of players and stay within the outgoing group's value.</p>
        {(() => {
          const suggestions = candidatePool.filter(player => player.price_tenths <= outgoingGroupValue)
            .sort((a, b) => b.total_points - a.total_points);
          const size = replacingGroup.members.length;
          const sets: Player[][] = [];
          for (let i = 0; i + size <= suggestions.length && sets.length < 8; i += size) {
            const set = suggestions.slice(i, i + size);
            if (set.reduce((sum, player) => sum + player.price_tenths, 0) <= outgoingGroupValue) sets.push(set);
          }
          return sets.map((set, index) => <div className="tailored-option" key={index}><div><strong>Suggested group {index + 1}</strong><span>{set.map(player => player.web_name).join(' · ')}</span></div><strong>{money(set.reduce((sum, player) => sum + player.price_tenths, 0))}</strong><button className="player-action" onClick={() => { setCandidateIds(set.map(player => player.id)); setCandidateMode('create'); }}><Plus size={16}/></button></div>);
        })()}
      </div> : <><p className="pitch-hint">Select exactly {replacingGroup.members.length} players. The combined price must not exceed {money(outgoingGroupValue)}.</p>
        <div className="transfer-candidate-list">{candidatePool.map(player => <div className="player-row" key={player.id}><div className="player-position">{player.position_code}</div><div className="player-info"><strong>{player.web_name}</strong><span>{player.clubs?.short_name} · {player.total_points} pts</span></div><div className="player-stats"><strong>{money(player.price_tenths)}</strong></div><button className={candidateIds.includes(player.id) ? 'player-action remove' : 'player-action'} onClick={() => toggleCandidate(player.id)}><Plus size={16}/></button></div>)}</div>
      </>}
      <div className="group-build-footer"><span>{candidateIds.length}/{replacingGroup.members.length} selected · {money(selectedCandidateValue)}</span><button className="primary-action" disabled={!selectedCandidateValid || !candidateClubValid} onClick={() => { setNotice('Group replacement preview is valid. Final confirmation will be connected to the FGPL transfer rules engine.'); setReplacingGroup(null); setDetailGroup(null); setCandidateIds([]); }}>Build group</button></div>
      {!candidateClubValid && candidateIds.length > 0 && <p className="builder-error">This selection would exceed the maximum of three players from one club.</p>}
    </section>}
  </div>;
}
