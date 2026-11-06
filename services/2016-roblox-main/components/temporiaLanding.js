import React from 'react';

const tiles = [
  { title: 'Discover', description: 'Explore experiences made by the community.', href: '/games', icon: '✦' },
  { title: 'Marketplace', description: 'Find classic looks, accessories, and collectibles.', href: '/catalog', icon: '◇' },
  { title: 'Create your avatar', description: 'Build a look that feels like yours.', href: '/my/avatar', icon: '◈' },
];

export default function TemporiaLanding() {
  return <main className="temporia-landing">
    <section className="temporia-hero">
      <div className="temporia-hero-copy">
        <span className="temporia-eyebrow"><span /> THE COMMUNITY UNIVERSE</span>
        <h1>Your world.<br/><em>Your way.</em></h1>
        <p>Play, create, collect, and meet people in a world built by its community.</p>
        <div className="temporia-hero-actions">
          <a className="temporia-button temporia-button-primary" href="/Auth/Signup">Create account <span>→</span></a>
          <a className="temporia-button temporia-button-ghost" href="/login">Log in</a>
        </div>
        <div className="temporia-live-note"><span className="temporia-live-dot"/> A new era of classic social gaming</div>
      </div>
      <div className="temporia-hero-art" aria-hidden="true">
        <div className="temporia-orbit orbit-one"/><div className="temporia-orbit orbit-two"/>
        <div className="temporia-avatar-card">
          <div className="temporia-avatar-head"/><div className="temporia-avatar-body"/><div className="temporia-avatar-arm arm-left"/><div className="temporia-avatar-arm arm-right"/><div className="temporia-avatar-leg leg-left"/><div className="temporia-avatar-leg leg-right"/>
          <span className="temporia-avatar-label">PLAYER 001</span>
        </div>
        <div className="temporia-float-chip chip-top">✧ CREATE</div><div className="temporia-float-chip chip-bottom">◈ EXPLORE</div>
      </div>
    </section>
    <section className="temporia-discover">
      <div className="temporia-section-heading"><div><span className="temporia-eyebrow">START YOUR JOURNEY</span><h2>There's a place for you here.</h2></div><span className="temporia-section-mark">01 / 03</span></div>
      <div className="temporia-feature-grid">{tiles.map(tile => <a className="temporia-feature-card" href={tile.href} key={tile.title}><span className="temporia-feature-icon">{tile.icon}</span><span className="temporia-feature-title">{tile.title}</span><span className="temporia-feature-description">{tile.description}</span><span className="temporia-feature-arrow">↗</span></a>)}</div>
    </section>
    <footer className="temporia-landing-footer"><span>© {new Date().getFullYear()} TEMPORIA</span><span>BUILT FOR THE COMMUNITY</span></footer>
  </main>;
}
