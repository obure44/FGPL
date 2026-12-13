import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Activity, Award, CalendarDays, House, LogOut, Shield, Users, Wallet } from 'lucide-react';
import { isSupabaseConfigured, supabase } from './lib/supabase';

type Mode = 'register' | 'login';
const navigation = [
  { label: 'Home', icon: House }, { label: 'My Team', icon: Shield },
  { label: 'Groups', icon: Users }, { label: 'Transfers', icon: Wallet },
  { label: 'Leagues', icon: Award }, { label: 'Fixtures', icon: CalendarDays },
  { label: 'Points', icon: Activity },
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
    if (mode === 'register') {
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
    <h1>{mode === 'register' ? 'Create your account' : 'Welcome back'}</h1>
    <p className="auth-subtitle">{mode === 'register' ? 'Join FGPL and prepare to build your fantasy team.' : 'Log in to continue to your FGPL team.'}</p>
    <div className="auth-tabs"><button type="button" className={mode === 'register' ? 'selected' : ''} onClick={() => { setMode('register'); setError(''); setMessage(''); }}>Register</button><button type="button" className={mode === 'login' ? 'selected' : ''} onClick={() => { setMode('login'); setError(''); setMessage(''); }}>Log in</button></div>
    <form className="auth-form" onSubmit={submit}>
      {mode === 'register' && <>
        <label>Username<input value={username} onChange={e => setUsername(e.target.value)} minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" autoComplete="username" placeholder="e.g. fantasy_manager" required /></label>
        <span className="field-hint">3–24 characters. Letters, numbers and underscores only.</span>
        <label>Fantasy team name<input value={teamName} onChange={e => setTeamName(e.target.value)} minLength={3} maxLength={32} placeholder="Your team name" required /></label>
        <label>Display name <span className="optional">(optional)</span><input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={50} placeholder="Your display name" /></label>
      </>}
      <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" required /></label>
      <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={8} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} placeholder="At least 8 characters" required /></label>
      {error && <p className="auth-alert error" role="alert">{error}</p>}
      {message && <p className="auth-alert success" role="status">{message}</p>}
      <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Log in'}</button>
    </form>
    <p className="auth-footnote">Your account and team details are stored securely in FGPL.</p>
  </section></main>;
}

function Dashboard({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const email = session.user.email ?? 'FGPL manager';
  const username = typeof session.user.user_metadata.username === 'string' ? session.user.user_metadata.username : email;
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="/"><span className="brand-mark">F</span><span>FGPL</span></a><span className="season-label">FANTASY GROUP PREMIER LEAGUE</span><div className="account-actions"><span className="account-name">{username}</span><button className="signout-button" onClick={onSignOut} type="button"><LogOut size={16}/><span>Sign out</span></button></div></header>
    <div className="page-layout"><aside className="sidebar" aria-label="Main navigation"><p className="sidebar-heading">MENU</p><nav>{navigation.map(({ label, icon: Icon }, index) => <a className={index === 0 ? 'nav-item active' : 'nav-item'} href={index === 0 ? '#home' : '#coming-soon'} key={label}><Icon size={18}/><span>{label}</span></a>)}</nav><div className="sidebar-note"><span className="status-dot"/><span>Development environment</span></div></aside>
    <main className="main-content" id="home"><div className="welcome-row"><div><p className="eyebrow">THE NEXT GENERATION OF FANTASY FOOTBALL</p><h1>Welcome to FGPL</h1><p className="intro">Build your squad. Form your groups. Compete as one.</p></div><div className="season-pill">Season 2026/27</div></div>
    <section className="hero-card"><div className="hero-copy"><span className="hero-kicker">A NEW WAY TO PLAY</span><h2>Individual skill.<br/>Collective performance.</h2><p>FGPL combines classic fantasy football with a group-based competition system. Your account is ready for the next stage.</p><span className="build-status">ACCOUNT SIGNED IN</span></div><div className="hero-emblem" aria-hidden="true"><div className="emblem-ring"><span>FG</span></div><div className="emblem-caption">PLAY TOGETHER</div></div></section>
    <section className="section-heading"><div><p className="eyebrow">YOUR FGPL SPACE</p><h2>What we're building</h2></div></section>
    <div className="feature-grid"><article className="feature-card"><div className="feature-icon purple"><Shield size={20}/></div><h3>Build your squad</h3><p>Select and manage a 15-player fantasy squad.</p><span>PLANNED FEATURE</span></article><article className="feature-card"><div className="feature-icon green"><Users size={20}/></div><h3>Create player groups</h3><p>Organise every squad player into groups of two or three.</p><span>CORE FGPL FEATURE</span></article><article className="feature-card"><div className="feature-icon gold"><Award size={20}/></div><h3>Compete and climb</h3><p>Track individual, group and league performance.</p><span>PLANNED FEATURE</span></article></div>
    <footer className="footer"><span>FGPL · Fantasy Group Premier League</span><span>Development build · Not connected to live football data</span></footer></main></div></div>;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);
  async function signOut() { if (supabase) await supabase.auth.signOut(); }
  if (!isSupabaseConfigured) return <main className="auth-page"><section className="auth-card"><a className="brand auth-brand" href="/"><span className="brand-mark">F</span><span>FGPL</span></a><h1>Connect FGPL to Supabase</h1><p className="auth-subtitle">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your local environment file, then restart the development server.</p><p className="auth-footnote">Use the project's publishable/anon key only. Never put a service-role key in frontend variables.</p></section></main>;
  if (loading) return <main className="auth-page"><p>Loading your FGPL account…</p></main>;
  return session ? <Dashboard session={session} onSignOut={signOut}/> : <AuthScreen/>;
}