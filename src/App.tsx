import { Activity, Award, CalendarDays, CircleHelp, House, Shield, Users, Wallet } from 'lucide-react';

const navigation = [
  { label: 'Home', icon: House },
  { label: 'My Team', icon: Shield },
  { label: 'Groups', icon: Users },
  { label: 'Transfers', icon: Wallet },
  { label: 'Leagues', icon: Award },
  { label: 'Fixtures', icon: CalendarDays },
  { label: 'Points', icon: Activity },
];

export default function App() {
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="FGPL home">
          <span className="brand-mark">F</span>
          <span>FGPL</span>
        </a>
        <span className="season-label">FANTASY GROUP PREMIER LEAGUE</span>
        <button className="help-button" type="button" aria-label="Help">
          <CircleHelp size={19} />
        </button>
      </header>

      <div className="page-layout">
        <aside className="sidebar" aria-label="Main navigation">
          <p className="sidebar-heading">MENU</p>
          <nav>
            {navigation.map(({ label, icon: Icon }, index) => (
              <a
                className={index === 0 ? 'nav-item active' : 'nav-item'}
                href={index === 0 ? '#home' : '#coming-soon'}
                key={label}
                aria-current={index === 0 ? 'page' : undefined}
              >
                <Icon size={18} strokeWidth={2} />
                <span>{label}</span>
              </a>
            ))}
          </nav>
          <div className="sidebar-note">
            <span className="status-dot" />
            <span>Development environment</span>
          </div>
        </aside>

        <main className="main-content" id="home">
          <div className="welcome-row">
            <div>
              <p className="eyebrow">THE NEXT GENERATION OF FANTASY FOOTBALL</p>
              <h1>Welcome to FGPL</h1>
              <p className="intro">
                Build your squad. Form your groups. Compete as one.
              </p>
            </div>
            <div className="season-pill">Season 2026/27</div>
          </div>

          <section className="hero-card">
            <div className="hero-copy">
              <span className="hero-kicker">A NEW WAY TO PLAY</span>
              <h2>Individual skill.<br />Collective performance.</h2>
              <p>
                FGPL combines classic fantasy football with a group-based
                competition system. The platform foundation is being prepared.
              </p>
              <span className="build-status">FOUNDATION IN PROGRESS</span>
            </div>
            <div className="hero-emblem" aria-hidden="true">
              <div className="emblem-ring"><span>FG</span></div>
              <div className="emblem-caption">PLAY TOGETHER</div>
            </div>
          </section>

          <section className="section-heading">
            <div>
              <p className="eyebrow">PROJECT FOUNDATION</p>
              <h2>What we're building</h2>
            </div>
          </section>

          <div className="feature-grid">
            <article className="feature-card">
              <div className="feature-icon purple"><Shield size={20} /></div>
              <h3>Build your squad</h3>
              <p>Select and manage a 15-player fantasy squad.</p>
              <span>PLANNED FEATURE</span>
            </article>
            <article className="feature-card">
              <div className="feature-icon green"><Users size={20} /></div>
              <h3>Create player groups</h3>
              <p>Organise every squad player into groups of two or three.</p>
              <span>CORE FGPL FEATURE</span>
            </article>
            <article className="feature-card">
              <div className="feature-icon gold"><Award size={20} /></div>
              <h3>Compete and climb</h3>
              <p>Track individual, group and league performance.</p>
              <span>PLANNED FEATURE</span>
            </article>
          </div>

          <footer className="footer">
            <span>FGPL · Fantasy Group Premier League</span>
            <span>Development build · Not connected to live football data</span>
          </footer>
        </main>
      </div>
    </div>
  );
}