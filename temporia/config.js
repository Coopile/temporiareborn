// Temporia configuration. Environment variables override values in this file.
// IMPORTANT: Keep this file private if you put API keys or bot tokens in it.
// Do NOT commit real secrets to a public GitHub repository.
module.exports = {
  // Staff lists accept usernames OR email addresses (case-insensitive).
  // A matching Admin gets the Admin Panel button immediately. Email verification
  // is still required to open the panel, as a security check.
  admins: ['ryanscreationz@gmail.com', 'wataburger43@gmail.com', 'dominusmessorplays@gmail.com', 'xyurahjk@gmail.com'],
  // Eco Managers can upload items only. Example: ['eco.username', 'eco@example.com']
  ecoManagers: ['ovazel1@gmail.com'],
  // Asset Moderators can moderate assets only. Example: ['mod.username', 'mod@example.com']
  assetModerators: [],

  // Email verification via Resend.
  email: {
    resendApiKey: process.env.RESEND_API_KEY || 're_beYsXzn6_GXqiKKDsU4yKwB9gaVZF56tj', // Resend API key, usually starts with re_
    from: 'Temporia <noreply@temporia.fun>',         // e.g. 'Temporia <noreply@your-verified-domain.com>'
    appBaseUrl: 'https://www.temporia.fun'
  },

  // Discord OAuth + required guild join for account verification.
  // Register this exact callback URL in Discord Developer Portal > OAuth2 > Redirects.
  discord: {
    clientId: '1560738764748361759',
    clientSecret: process.env.DISCORD_CLIENT_SECRET || 'IsLCjwB7no9wffGRVePZah9smIbtHiPl',
    redirectUri: 'https://www.temporia.fun/auth/discord/callback',
    guildId: '1559374136021876779',
    botToken: process.env.DISCORD_BOT_TOKEN || 'MTU2MDczODc2NDc0ODM2MTc1OQ.GDHhPA.regj2MTbKEAV2fKQgBXfd9Ph4a1F3PHpRPpkgQ',
    inviteUrl: 'https://discord.gg/mt5v2XEmgM'
  }
};
