import React from 'react';

export async function getServerSideProps() {
  const backend = (process.env.BACKEND_URL || process.env.TEMPORIA_BACKEND_URL || '').trim().replace(/\/+$/, '');
  if (backend) {
    try {
      const target = new URL('/auth/password-reset', backend);
      if (target.protocol === 'https:' || target.protocol === 'http:') {
        return { redirect: { destination: target.toString(), permanent: false } };
      }
    } catch (_) {
      // Show the setup message below when BACKEND_URL is invalid.
    }
  }
  return { props: { connected: false } };
}

export default function PasswordResetBackendRequired() {
  return <main className="auth-handoff">
    <style jsx>{` .auth-handoff{min-height:68vh;background:#f1f3f5;padding:48px 18px;color:#393b3d;font-family:Arial,Helvetica,sans-serif}.card{max-width:760px;margin:0 auto;background:#fff;border:1px solid #d5d7da;border-radius:4px;box-shadow:0 2px 5px rgba(0,0,0,.1);display:grid;grid-template-columns:1fr 1fr;overflow:hidden}.copy{padding:34px}.art{background:#e8f4fb;padding:24px;display:flex;flex-direction:column;justify-content:center}.brand{font-size:28px;font-weight:700;margin-bottom:20px}.brand img{width:42px;height:42px;vertical-align:middle;margin-right:10px}.copy h1{font-size:28px;font-weight:700}.copy p,.art p{color:#6b7882;font-size:14px;line-height:1.5}.art img{width:100%;height:170px;object-fit:cover;border:4px solid white;box-shadow:0 1px 4px #0002}@media(max-width:700px){.card{grid-template-columns:1fr}.copy,.art{padding:23px}}`}</style>
    <div className="card">
      <section className="copy">
        <div className="brand"><img src="/img/temporia-icon.svg" alt=""/>Temporia</div>
        <h1>Password Reset</h1>
        <p>Password recovery is handled by the Temporia .NET backend. Connect the backend service to open the reset page.</p>
        <p><strong>Render setting needed:</strong> Add <code>BACKEND_URL</code> to this frontend service with your backend's public Render URL.</p>
        <a href="/login">Back to Log In</a>
      </section>
      <aside className="art"><p>Let's get you back in the game.</p><img src="/img/temporia-game-one.webp" alt="Temporia game world"/></aside>
    </div>
  </main>;
}
