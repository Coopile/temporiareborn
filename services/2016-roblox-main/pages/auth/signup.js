import React from 'react';

export async function getServerSideProps({ query = {} }) {
  const backend = (process.env.BACKEND_URL || process.env.TEMPORIA_BACKEND_URL || '').trim().replace(/\\/+$/, '');
  if (backend) {
    try {
      const target = new URL('/auth/signup', backend);
      // Invite links remain supported. Application IDs are no longer part of signup.
      if (typeof query.inviteId === 'string' && query.inviteId.length > 0 && query.inviteId.length <= 128) {
        target.searchParams.set('inviteId', query.inviteId);
      }
      if (target.protocol === 'https:' || target.protocol === 'http:') {
        return { redirect: { destination: target.toString(), permanent: false } };
      }
    } catch (_) {
      // Show the setup message below when BACKEND_URL is invalid.
    }
  }
  return { props: { connected: false } };
}

export default function SignupBackendRequired() {
  return <main className="auth-handoff">
    <style jsx>{` .auth-handoff{min-height:68vh;background:#f1f3f5;padding:48px 18px;color:#393b3d;font-family:Arial,Helvetica,sans-serif}.card{max-width:850px;margin:0 auto;background:#fff;border:1px solid #d5d7da;border-radius:4px;box-shadow:0 2px 5px rgba(0,0,0,.1);display:grid;grid-template-columns:1fr 1fr;overflow:hidden}.copy{padding:34px}.art{background:#e8f4fb;padding:24px;display:flex;flex-direction:column;justify-content:center}.brand{font-size:28px;font-weight:700;margin-bottom:20px}.brand img{width:42px;height:42px;vertical-align:middle;margin-right:10px}.copy h1{font-size:30px;font-weight:700;line-height:1.15}.copy p,.art p{color:#6b7882;font-size:14px;line-height:1.5}.images{display:grid;grid-template-columns:1fr 1fr;gap:8px}.images img{width:100%;height:130px;object-fit:cover;border:4px solid white;box-shadow:0 1px 4px #0002}.art h2{font-size:23px;color:#31516b;font-weight:700}@media(max-width:700px){.card{grid-template-columns:1fr}.copy,.art{padding:23px}.images img{height:100px}}`}</style>
    <div className="card">
      <section className="copy">
        <div className="brand"><img src="/img/temporia-icon.svg" alt=""/>Temporia</div>
        <h1>Sign up and start having fun!</h1>
        <p>The signup page is served by the Temporia backend. The backend service must be connected to open registration.</p>
        <p><strong>Render setting needed:</strong> On this frontend Web Service, set <code>BACKEND_URL</code> to your backend's public Render URL.</p>
        <a href="/login">Back to Log In</a>
      </section>
      <aside className="art">
        <h2>Your next adventure starts here.</h2>
        <p>Play, build, and share worlds with the Temporia community.</p>
        <div className="images"><img src="/img/temporia-game-one.webp" alt="Temporia game world"/><img src="/img/temporia-game-two.webp" alt="Temporia game world"/></div>
      </aside>
    </div>
  </main>;
}
