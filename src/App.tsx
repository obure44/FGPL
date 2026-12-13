import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  Activity, Award, CalendarDays, House, ListChecks, LogOut, Plus, RefreshCw,
  Search, Shield, Users, Wallet, X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import GroupAllocation from './components/GroupAllocation';
import Transfers from './components/Transfers';

type Mode = 'register' | 'login' | 'reset';
type Page = 'Home' | 'My Team' | 'Squad Builder' | 'Groups' | 'Transfers' | 'Leagues' | 'Fixtures' | 'Points';
type Player = {
  id: string;
  full_name: string;
  web_name: string;
  position_code: 'GK' | 'DEF' | 'MID' | 'FWD';
  price_tenths: number;
  total_points: number;
  form: number | null;
  points_per_game: number | null;
  status: string | null;
  is_active: boolean;
  club_id: string;
  clubs: { name: string; short_name: string } | null;
};

const positionLabels = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward' };
const positionLimits = { GK: 2, DEF: 5, MID: 5, FWD: 3 };
const navigation: { label: Page; icon: typeof House }[] = [
  { label: 'Home', icon: House }, { label: 'My Team', icon: Shield },
  { label: 'Squad Builder', icon: ListChecks }, { label: 'Groups', icon: Users },
  { label: 'Transfers', icon: Wallet }, { label: 'Leagues', icon: Award },
  { label: 'Fixtures', icon: CalendarDays }, { label: 'Points', icon: Activity },
];

function AuthScreen() {
  const [mode, setMode] = useState<Mode>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [teamName, setTeamName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(''); setMessage('');
    if (mode === 'reset') {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/` });
      if (resetError) setError(resetError.message);
      else setMessage('If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.');
    } else if (mode === 'register') {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { username: username.trim().toLowerCase(), team_name: teamName.trim(), display_name: displayName.trim() || null } },
      });
      if (authError) setError(authError.message);
      else if (!data.session) setMessage('Account created. Check your email to confirm your address, then log in.');
      else setMessage('Your FGPL account has been created.');
    } else {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) setError(authError.message);
    }
    setBusy(false);
  }

  return <main className="auth-page"><section className="auth-card">
    <a className="brand auth-brand" href="/"><span className="brand-mark">F</span><span>FGPL</span></a>
    <p className="eyebrow">FANTASY GROUP PREMIER LEAGUE</p>
    <h1>{mode === 'register' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : 'Welcome back'}</h1>
    <p className="auth-subtitle">{mode === 'register' ? 'Join FGPL and prepare to build your fantasy team.' : mode === 'reset' ? 'Enter your account email and we will send you a reset link.' : 'Log in to continue to your FGPL team.'}</p>
    <div className="auth-tabs"><button type="button" className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setError(''); setMessage(''); }}>Register</button><button type="button" className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); setMessage(''); }}>Log in</button></div>
    <form className="auth-form" onSubmit={submit}>
      {mode === 'register' && <>
        <label>Username<input value={username} onChange={e => setUsername(e.target.value)} minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username" placeholder="e.g. fantasy_manager" required /></label>
        <span className="field-hint">3–24 characters. Letters, numbers and underscores only.</span>
        <label>Fantasy team name<input value={teamName} onChange={e => setTeamName(e.target.value)} minLength={3} maxLength={32} placeholder="Your team name" required /></label>
        <label>Display name <span className="optional">(optional)</span><input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={50} placeholder="Your display name" /></label>
      </>}
      <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required /></label>
      {mode !== 'reset' && <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" required /></label>}
      {mode === 'login' && <button className="text-action" type="button" onClick={() => { setMode('reset'); setError(''); setMessage(''); }}>Forgot password?</button>}
      {error && <p className="auth-alert error" role="alert">{error}</p>}
      {message && <p className="auth-alert success" role="status">{message}</p>}
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Log in'}</button>
    </form>
    {mode === 'reset' && <button className="text-action" type="button" onClick={() => { setMode('login'); setError(''); setMessage(''); }}>Back to log in</button>}
    <p className="auth-footnote">Your account and team details are stored securely in FGPL.</p>
  </section></main>;
}


function RecoveryScreen({ onComplete }: { onComplete: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setError('');
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) { setError(updateError.message); setBusy(false); } else onComplete();
  }
  return <main className="auth-page"><section className="auth-card">
    <a className="brand auth-brand" href="/"><span className="brand-mark">F</span><span>FGPL</span></a>
    <p className="eyebrow">ACCOUNT SECURITY</p><h1>Choose a new password</h1>
    <p className="auth-subtitle">Enter a new password for your FGPL account.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>New password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} autoComplete="new-password" placeholder="At least 8 characters" required /></label>
      {error && <p className="auth-alert error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
    </form>
  </section></main>;
}

function SquadBuilder() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [selected, setSelected] = useState<Player[]>([]);
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('draft');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function loadPlayers() {
    if (!supabase) return;
    setLoading(true);
    setError('');
    const { data, error: loadError } = await supabase
      .from('players')
      .select('id,full_name,web_name,position_code,price_tenths,total_points,form,points_per_game,status,is_active,club_id,clubs(name,short_name)')
      .eq('is_active', true)
      .order('web_name');
    if (loadError) {
      setError(loadError.message);
      setLoading(false);
      return;
    }
    const list = (data ?? []) as unknown as Player[];
    setPlayers(list);

    const { data: userData } = await supabase.auth.getUser();
    if (userData.user) {
      const [{ data: team }, { data: season }] = await Promise.all([
        supabase.from('fantasy_teams').select('id').eq('owner_id', userData.user.id).maybeSingle(),
        supabase.from('seasons').select('id').eq('name', '2026/27').maybeSingle(),
      ]);
      if (team && season) {
        const { data: squad } = await supabase.from('squads').select('id,status')
          .eq('team_id', team.id).eq('season_id', season.id).maybeSingle();
        if (squad) {
          setStatus(squad.status);
          const { data: entries } = await supabase.from('squad_players').select('player_id').eq('squad_id', squad.id);
          const savedIds = new Set((entries ?? []).map((entry: { player_id: string }) => entry.player_id));
          setSelected(list.filter(player => savedIds.has(player.id)));
        } else {
          setStatus('draft');
          setSelected([]);
        }
      }
    }
    setLoading(false);
  }

  useEffect(() => { void loadPlayers(); }, []);

  const filteredPlayers = useMemo(() => players.filter(player => {
    const matchesPosition = position === 'ALL' || player.position_code === position;
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || player.web_name.toLowerCase().includes(term)
      || player.full_name.toLowerCase().includes(term)
      || (player.clubs?.name ?? '').toLowerCase().includes(term);
    return matchesPosition && matchesSearch;
  }), [players, position, search]);

  const positionCounts = useMemo(() => ({
    GK: selected.filter(p => p.position_code === 'GK').length,
    DEF: selected.filter(p => p.position_code === 'DEF').length,
    MID: selected.filter(p => p.position_code === 'MID').length,
    FWD: selected.filter(p => p.position_code === 'FWD').length,
  }), [selected]);
  const clubCounts = useMemo(() => selected.reduce<Record<string, number>>((counts, player) => {
    counts[player.club_id] = (counts[player.club_id] ?? 0) + 1;
    return counts;
  }, {}), [selected]);
  const spent = selected.reduce((total, player) => total + (player.price_tenths ?? 0), 0);
  const isComplete = selected.length === 15
    && positionCounts.GK === 2 && positionCounts.DEF === 5
    && positionCounts.MID === 5 && positionCounts.FWD === 3 && spent <= 1000;

  function canAdd(player: Player) {
    return !selected.some(p => p.id === player.id)
      && selected.length < 15
      && positionCounts[player.position_code] < positionLimits[player.position_code]
      && (clubCounts[player.club_id] ?? 0) < 3
      && spent + (player.price_tenths ?? 0) <= 1000
      && player.is_active && player.status !== 'u';
  }

  function addPlayer(player: Player) {
    if (!canAdd(player)) return;
    setSelected(current => [...current, player]);
    setNotice('');
  }

  function removePlayer(playerId: string) {
    if (status === 'submitted') return;
    setSelected(current => current.filter(player => player.id !== playerId));
    setNotice('');
  }

  function autoPickSquad() {
    if (status === 'submitted') return;
    const chosen: Player[] = [];
    const clubTotals: Record<string, number> = {};
    let remainingBudget = 1000;
    const slots: Player['position_code'][] = [
      'GK', 'GK', 'DEF', 'DEF', 'DEF', 'DEF', 'DEF',
      'MID', 'MID', 'MID', 'MID', 'MID', 'FWD', 'FWD', 'FWD',
    ];
    const available = players.filter(player =>
      player.is_active && player.status !== 'u' && player.price_tenths > 0
    );
    const cheapestByPosition = (code: Player['position_code'], excluded: Set<string>) =>
      available.filter(player => player.position_code === code && !excluded.has(player.id))
        .map(player => player.price_tenths).sort((a, b) => a - b);

    for (let index = 0; index < slots.length; index += 1) {
      const code = slots[index];
      const usedIds = new Set(chosen.map(player => player.id));
      const candidates = available
        .filter(player => player.position_code === code
          && !usedIds.has(player.id)
          && (clubTotals[player.club_id] ?? 0) < 3)
        .sort((a, b) => {
          const scoreA = (a.total_points + (a.form ?? 0) * 2 + (a.points_per_game ?? 0) * 3) / a.price_tenths;
          const scoreB = (b.total_points + (b.form ?? 0) * 2 + (b.points_per_game ?? 0) * 3) / b.price_tenths;
          return scoreB - scoreA;
        });

      const remainingSlots = slots.slice(index + 1);
      const cheapestReserve = remainingSlots.reduce((sum, nextCode) => {
        const costs = cheapestByPosition(nextCode, usedIds);
        return sum + (costs[0] ?? 1001);
      }, 0);

      const pick = candidates.find(player => {
        if (player.price_tenths > remainingBudget) return false;
        const nextClubCount = (clubTotals[player.club_id] ?? 0) + 1;
        if (nextClubCount > 3) return false;
        return remainingBudget - player.price_tenths >= cheapestReserve;
      });

      if (!pick) {
        setError('The available player data could not produce a valid 15-player squad within £100m. Sync player data and try again.');
        setNotice('');
        return;
      }
      chosen.push(pick);
      remainingBudget -= pick.price_tenths;
      clubTotals[pick.club_id] = (clubTotals[pick.club_id] ?? 0) + 1;
    }

    setSelected(chosen);
    setError('');
    setNotice('Auto-pick selected a 15-player squad using points, form, value and FGPL squad rules. Review it, then save your draft.');
  }

  async function syncPlayers() {
    if (!supabase) return;
    setSyncing(true); setError(''); setNotice('');
    const { data, error: syncError } = await supabase.functions.invoke('sync-fpl-data', { body: {} });
    if (syncError) setError(syncError.message);
    else if (data?.error) setError(data.error);
    else {
      setNotice(data?.status === 'skipped' ? 'Player data is already up to date.' : `Updated ${data?.playersSynced ?? 0} players from the official FPL data feed.`);
      await loadPlayers();
    }
    setSyncing(false);
  }

  async function saveDraft() {
    if (!supabase || !isComplete || status === 'submitted') return;
    setSaving(true); setError(''); setNotice('');
    const { error: saveError } = await supabase.rpc('save_squad_draft', {
      p_player_ids: selected.map(player => player.id),
    });
    if (saveError) setError(saveError.message);
    else {
      setStatus('draft');
      setNotice('Your 15-player squad has been saved. You can still edit it before submitting.');
    }
    setSaving(false);
  }

  return <div className="builder-page">
    <div className="builder-heading"><div><p className="eyebrow">2026/27 SEASON</p><h1>Squad Builder</h1><p className="intro">Choose 15 players and organise them into FGPL groups in the next step.</p></div>
      <div className="builder-actions"><button className="secondary-action" onClick={autoPickSquad} disabled={loading || syncing || status === 'submitted' || players.length === 0}>Auto-pick squad</button><button className="secondary-action" onClick={syncPlayers} disabled={syncing || loading}><RefreshCw size={15} className={syncing ? 'spin' : ''}/>{syncing ? 'Updating players…' : 'Sync player data'}</button></div>
    </div>
    <div className="squad-summary">
      <div><span>Players</span><strong>{selected.length}/15</strong></div>
      <div><span>Budget spent</span><strong>£{(spent / 10).toFixed(1)}m</strong></div>
      <div><span>Budget remaining</span><strong>£{((1000 - spent) / 10).toFixed(1)}m</strong></div>
      <div><span>Squad status</span><strong className="status-value">{status === 'submitted' ? 'Submitted' : 'Draft'}</strong></div>
    </div>
    <div className="position-progress">
      {(['GK', 'DEF', 'MID', 'FWD'] as const).map(code => <div className="position-progress-item" key={code}>
        <span>{code}</span><strong>{positionCounts[code]}/{positionLimits[code]}</strong>
        <div className="progress-track"><i style={{ width: `${positionCounts[code] / positionLimits[code] * 100}%` }}/></div>
      </div>)}
    </div>
    {notice && <p className="builder-notice" role="status">{notice}</p>}
    {error && <p className="builder-error" role="alert">{error}</p>}
    <div className="builder-columns">
      <section className="player-browser">
        <div className="section-heading compact"><div><p className="eyebrow">OFFICIAL FPL DATA</p><h2>Player list <span className="count-label">{players.length}</span></h2></div></div>
        <div className="player-filters"><label className="player-search"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search players or clubs"/></label>
          <select value={position} onChange={e => setPosition(e.target.value)} aria-label="Filter by position">
            <option value="ALL">All positions</option><option value="GK">Goalkeepers</option><option value="DEF">Defenders</option><option value="MID">Midfielders</option><option value="FWD">Forwards</option>
          </select>
        </div>
        {loading ? <p className="empty-state">Loading players…</p> : players.length === 0 ? <div className="empty-state"><h3>No player data loaded yet</h3><p>Sync the latest player and club information from the official FPL feed.</p><button className="primary-action" onClick={syncPlayers} disabled={syncing}><RefreshCw size={15}/>{syncing ? 'Syncing…' : 'Load official players'}</button></div> :
          <div className="player-list">{filteredPlayers.map(player => {
            const added = selected.some(p => p.id === player.id);
            const allowed = canAdd(player);
            return <div className={`player-row ${added ? 'player-added' : ''}`} key={player.id}>
              <div className="player-position">{player.position_code}</div>
              <div className="player-info"><strong>{player.web_name}</strong><span>{player.clubs?.short_name ?? player.clubs?.name ?? 'Club'} · {positionLabels[player.position_code]}</span></div>
              <div className="player-stats"><strong>£{(player.price_tenths / 10).toFixed(1)}m</strong><span>{player.total_points} pts</span></div>
              <button className={added ? 'player-action remove' : 'player-action'} onClick={() => added ? removePlayer(player.id) : addPlayer(player)} disabled={status === 'submitted' || (!added && !allowed)} aria-label={added ? `Remove ${player.web_name}` : `Add ${player.web_name}`}>
                {added ? <X size={16}/> : <Plus size={16}/>}
              </button>
            </div>;
          })}{filteredPlayers.length === 0 && <p className="empty-state">No players match your search.</p>}</div>}
      </section>
      <aside className="selected-panel">
        <div className="section-heading compact"><div><p className="eyebrow">YOUR SELECTION</p><h2>My squad</h2></div></div>
        {selected.length === 0 ? <p className="empty-state">Your selected players will appear here.</p> : <div className="selected-list">
          {(['GK', 'DEF', 'MID', 'FWD'] as const).map(code => <div className="selected-position" key={code}>
            <div className="selected-position-title"><strong>{positionLabels[code]}s</strong><span>{positionCounts[code]}/{positionLimits[code]}</span></div>
            {selected.filter(player => player.position_code === code).map(player => <div className="selected-player" key={player.id}>
              <span>{player.web_name}</span><strong>£{(player.price_tenths / 10).toFixed(1)}m</strong>
              <button onClick={() => removePlayer(player.id)} disabled={status === 'submitted'} aria-label={`Remove ${player.web_name}`}><X size={13}/></button>
            </div>)}
          </div>)}
        </div>}
        <div className="squad-rules"><strong>Squad rules</strong><span>2 GK · 5 DEF · 5 MID · 3 FWD</span><span>£100.0m budget · Max 3 per club</span><span>Group allocation comes after saving.</span></div>
        <button className="primary-action save-squad" onClick={saveDraft} disabled={!isComplete || saving || status === 'submitted'}>
          {saving ? 'Saving squad…' : status === 'submitted' ? 'Squad submitted' : 'Save 15-player draft'}
        </button>
        {!isComplete && <p className="validation-hint">Complete all position slots and stay within the £100.0m budget to save.</p>}
      </aside>
    </div>
  </div>;
}

function HomePage({ onBuildSquad }: { onBuildSquad: () => void }) {
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');

  async function syncFootballData() {
    if (!supabase || syncing) return;
    setSyncing(true);
    setSyncMessage('');
    setSyncError('');
    const { data, error } = await supabase.functions.invoke('sync-fpl-data', { body: {} });
    if (error) setSyncError(error.message);
    else if (data?.error) setSyncError(data.error);
    else setSyncMessage(data?.status === 'skipped'
      ? 'Football data is already up to date.'
      : `Sync complete: ${data?.playersSynced ?? 0} players and ${data?.gameweeksSynced ?? 0} gameweeks updated.`);
    setSyncing(false);
  }

  return <><section className="homepage-sync">
      <div className="homepage-sync-copy"><strong>Football data</strong><span>Refresh the official player, club and Gameweek information.</span></div>
      <button className="primary-action homepage-sync-button" onClick={syncFootballData} disabled={syncing || !supabase}>
        <RefreshCw size={15} className={syncing ? 'spin' : ''}/>{syncing ? 'Syncing football data…' : 'Sync football data'}
      </button>
      {syncMessage && <p className="homepage-sync-message" role="status">{syncMessage}</p>}
      {syncError && <p className="homepage-sync-error" role="alert">{syncError}</p>}
    </section>
    <div className="welcome-row"><div><p className="eyebrow">THE NEXT GENERATION OF FANTASY FOOTBALL</p><h1>Welcome to FGPL</h1><p className="intro">Build your squad. Form your groups. Compete as one.</p></div><div className="season-pill">Season 2026/27</div></div>
    <section className="hero-card"><div className="hero-copy"><span className="hero-kicker">A NEW WAY TO PLAY</span><h2>Individual skill.<br/>Collective performance.</h2><p>FGPL combines classic fantasy football with a group-based competition system. Your account is ready for the next stage.</p><span className="build-status">ACCOUNT SIGNED IN</span></div><div className="hero-emblem" aria-hidden="true"><div className="emblem-ring"><span>FG</span></div><div className="emblem-caption">PLAY TOGETHER</div></div></section>
    <section className="section-heading"><div><p className="eyebrow">YOUR FGPL SPACE</p><h2>Start building your team</h2></div></section>
    <div className="feature-grid"><article className="feature-card"><div className="feature-icon purple"><Shield size={20}/></div><h3>Build your squad</h3><p>Choose 15 players using live official FPL player data and the £100m squad budget.</p><button className="text-action" onClick={onBuildSquad}>Open Squad Builder</button></article><article className="feature-card"><div className="feature-icon green"><Users size={20}/></div><h3>Create player groups</h3><p>Organise every squad player into groups of two or three.</p><span>COMING NEXT</span></article><article className="feature-card"><div className="feature-icon gold"><Award size={20}/></div><h3>Compete and climb</h3><p>Track individual, group and league performance.</p><span>PLANNED FEATURE</span></article></div>
    <footer className="footer"><span>FGPL · Fantasy Group Premier League</span><span>Development build · Official FPL player feed</span></footer>
  </>;
}

function Dashboard({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const email = session.user.email ?? 'FGPL manager';
  const username = typeof session.user.user_metadata.username === 'string' ? session.user.user_metadata.username : email;
  const [activePage, setActivePage] = useState<Page>('Home');
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="/"><span className="brand-mark">F</span><span>FGPL</span></a><span className="season-label">FANTASY GROUP PREMIER LEAGUE</span><div className="account-actions"><span className="account-name">{username}</span><button className="signout-button" onClick={onSignOut} type="button"><LogOut size={16}/><span>Sign out</span></button></div></header>
    <div className="page-layout"><aside className="sidebar" aria-label="Main navigation"><p className="sidebar-heading">MENU</p><nav>{navigation.map(({ label, icon: Icon }) => <button className={activePage === label ? 'nav-item active' : 'nav-item'} onClick={() => setActivePage(label)} key={label} type="button"><Icon size={18}/><span>{label}</span></button>)}</nav><div className="sidebar-note"><span className="status-dot"/><span>Development environment</span></div></aside>
    <main className="main-content">{activePage === 'Home' ? <HomePage onBuildSquad={() => setActivePage('Squad Builder')}/> :
      activePage === 'Squad Builder' || activePage === 'My Team' ? <SquadBuilder/> :
      activePage === 'Groups' ? <GroupAllocation/> :
      activePage === 'Transfers' ? <Transfers/> :
      <div className="coming-soon"><p className="eyebrow">FGPL DEVELOPMENT</p><h1>{activePage}</h1><p>This section will be connected after the squad and group systems are complete.</p></div>}</main></div></div>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    return () => listener.subscription.unsubscribe();
  }, []);
  async function signOut() { if (supabase) await supabase.auth.signOut(); }
  if (!isSupabaseConfigured) return <main className="auth-page"><section className="auth-card"><a className="brand auth-brand" href="/"><span className="brand-mark">F</span><span>FGPL</span></a><h1>Connect FGPL to Supabase</h1><p className="auth-subtitle">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your local environment file, then restart the development server.</p><p className="auth-footnote">Use the project's publishable/anon key only. Never put a service-role key in frontend variables.</p></section></main>;
  if (loading) return <main className="auth-page"><p>Loading your FGPL account…</p></main>;
  if (recovering) return <RecoveryScreen onComplete={() => setRecovering(false)}/>;
  return session ? <Dashboard session={session} onSignOut={signOut}/> : <AuthScreen/>;
}
