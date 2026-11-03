import React, { useEffect, useMemo, useState } from 'react';
import { createUseStyles } from 'react-jss';
import GameRow from '../gamesPage/components/gameRow';
import Link from '../link';
import { getGameList, getGameSorts } from '../../services/games';
import { searchUsers } from '../../services/users';
import { multiGetUniverseIcons, multiGetUserHeadshots } from '../../services/thumbnails';

const useStyles = createUseStyles({
  page: {
    maxWidth: '1180px',
    paddingTop: '10px',
    paddingBottom: '34px',
    '@media(max-width: 767px)': { paddingLeft: '10px', paddingRight: '10px' },
  },
  hero: {
    display: 'grid',
    gridTemplateColumns: 'minmax(250px, .86fr) minmax(0, 1.14fr)',
    minHeight: '270px',
    overflow: 'hidden',
    background: '#fff',
    border: '1px solid #c9d3cc',
    boxShadow: '0 1px 3px rgba(0,0,0,.12)',
    '@media(max-width: 760px)': { gridTemplateColumns: '1fr' },
  },
  heroCopy: {
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'flex-start',
    padding: '30px 32px',
    background: 'linear-gradient(135deg, #f6fbf7 0%, #e5f2e8 100%)',
    '@media(max-width: 760px)': { padding: '25px 22px' },
  },
  eyebrow: {
    color: '#287b45',
    fontWeight: 700,
    fontSize: '12px',
    letterSpacing: '1.3px',
    textTransform: 'uppercase',
    marginBottom: '9px',
  },
  heroTitle: {
    color: '#26352a',
    fontSize: '34px',
    lineHeight: 1.08,
    fontWeight: 700,
    margin: '0 0 12px',
    '@media(max-width: 760px)': { fontSize: '29px' },
  },
  heroText: {
    color: '#59645c',
    fontSize: '16px',
    lineHeight: 1.45,
    margin: '0 0 20px',
    maxWidth: '360px',
  },
  heroActions: { display: 'flex', flexWrap: 'wrap', gap: '9px' },
  primaryButton: {
    display: 'inline-block',
    color: '#fff !important',
    background: '#278447',
    border: '1px solid #1f6d38',
    borderRadius: '3px',
    padding: '9px 19px',
    fontSize: '16px',
    fontWeight: 700,
    textDecoration: 'none !important',
    '&:hover': { background: '#1f6d38', color: '#fff' },
  },
  secondaryButton: {
    display: 'inline-block',
    color: '#287b45 !important',
    background: '#fff',
    border: '1px solid #9ab7a1',
    borderRadius: '3px',
    padding: '9px 17px',
    fontSize: '16px',
    fontWeight: 600,
    textDecoration: 'none !important',
    '&:hover': { background: '#f3faf4', color: '#18562d' },
  },
  heroVisual: {
    position: 'relative',
    minHeight: '270px',
    background: '#b7d4bd',
    '& img': { width: '100%', height: '100%', minHeight: '270px', objectFit: 'cover', display: 'block' },
    '&:after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      background: 'linear-gradient(90deg, rgba(19,54,31,.10), rgba(0,0,0,0))',
      pointerEvents: 'none',
    },
  },
  contentGrid: { marginTop: '18px' },
  mainColumn: { minWidth: 0 },
  sidebar: { minWidth: 0 },
  section: {
    background: '#fff',
    border: '1px solid #cbd3cd',
    boxShadow: '0 1px 2px rgba(0,0,0,.08)',
    marginBottom: '16px',
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    padding: '12px 15px',
    borderBottom: '1px solid #d8ded9',
    background: '#f7f9f7',
  },
  sectionTitle: { color: '#343e37', fontSize: '20px', fontWeight: 600, margin: 0 },
  sectionLink: { color: '#287b45 !important', fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap' },
  sectionBody: { padding: '13px 14px' },
  sectionDescription: { color: '#6a756d', fontSize: '13px', margin: '-3px 0 12px' },
  gameRows: {
    '& > div': { marginBottom: '12px' },
    '& > div:last-child': { marginBottom: 0 },
    '& h3': { fontSize: '18px !important', fontWeight: '600 !important', color: '#303b33 !important', marginLeft: '0 !important' },
  },
  loading: { color: '#66736a', padding: '18px 8px', textAlign: 'center' },
  empty: { color: '#66736a', padding: '12px 4px', fontSize: '14px', margin: 0 },
  onlineList: { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '13px 8px' },
  onlinePerson: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0,
    color: '#37443a !important', textDecoration: 'none !important',
    '&:hover p': { color: '#287b45' },
  },
  avatarWrap: {
    width: '62px', height: '62px', borderRadius: '50%', overflow: 'hidden',
    border: '1px solid #c8d1ca', background: '#f0f3f1', position: 'relative',
    '& img': { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  },
  onlineDot: { position: 'absolute', width: '11px', height: '11px', borderRadius: '50%', background: '#38a75c', right: '1px', bottom: '2px', border: '2px solid #fff' },
  personName: { margin: '5px 0 0', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center', fontSize: '13px', color: '#3d4941' },
  exploreLinks: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' },
  exploreLink: {
    display: 'block', padding: '10px 9px', background: '#f7f9f7', border: '1px solid #dce3dd',
    borderRadius: '2px', color: '#287b45 !important', fontWeight: 600, textAlign: 'center',
    '&:hover': { background: '#edf6ef', borderColor: '#b9d2bf' },
  },
  miniFeature: { display: 'flex', gap: '12px', alignItems: 'center' },
  featureImage: { width: '92px', height: '66px', objectFit: 'cover', border: '1px solid #d2d9d3' },
  featureTitle: { fontSize: '15px', fontWeight: 700, color: '#344238', margin: '0 0 3px' },
  featureText: { color: '#6b756e', fontSize: '13px', margin: 0, lineHeight: 1.35 },
  notice: { borderTop: '1px solid #dce3dd', marginTop: '12px', paddingTop: '10px', color: '#7a847d', fontSize: '12px' },
});

const sectionTitle = (token, displayName) => {
  if (token === 'popular') return 'Recommended Games';
  if (token === 'mostFavorited') return 'Most Favorited';
  if (token === 'recentlyUpdated') return 'Recently Updated';
  return displayName || 'Discover Games';
};

const PublicHome = () => {
  const s = useStyles();
  const [gameRows, setGameRows] = useState(null);
  const [icons, setIcons] = useState({});
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [userHeadshots, setUserHeadshots] = useState({});
  const [gamesError, setGamesError] = useState(false);
  const [usersError, setUsersError] = useState(false);

  useEffect(() => {
    let active = true;

    const loadGames = async () => {
      try {
        const sortResponse = await getGameSorts({ gameSortsContext: 'GamesDefaultSorts' });
        const sorts = Array.isArray(sortResponse && sortResponse.sorts) ? sortResponse.sorts : [];
        const fetchedRows = await Promise.all(sorts.map(async sort => {
          try {
            const response = await getGameList({ sortToken: sort.token, limit: 24, keyword: '' });
            return {
              token: sort.token,
              displayName: sectionTitle(sort.token, sort.displayName),
              games: Array.isArray(response && response.games) ? response.games : [],
            };
          } catch (error) {
            return { token: sort.token, displayName: sectionTitle(sort.token, sort.displayName), games: [] };
          }
        }));
        const readyRows = fetchedRows.filter(row => row.games.length > 0);
        const universeIds = [...new Set(readyRows.reduce((all, row) => all.concat(row.games.map(game => game.universeId).filter(Boolean)), []))];
        let iconMap = {};
        if (universeIds.length) {
          try {
            const iconResults = await multiGetUniverseIcons({ universeIds, size: '150x150' });
            iconMap = (iconResults || []).reduce((result, item) => {
              if (item && item.targetId && item.imageUrl) result[item.targetId] = item.imageUrl;
              return result;
            }, {});
          } catch (error) {
            // The game cards use the site's existing empty-image fallback when icons are unavailable.
          }
        }
        if (active) {
          setGameRows(readyRows);
          setIcons(iconMap);
          setGamesError(false);
        }
      } catch (error) {
        if (active) {
          setGameRows([]);
          setGamesError(true);
        }
      }
    };

    const loadOnlineUsers = async () => {
      try {
        const response = await searchUsers({ keyword: '', limit: 12, offset: 0 });
        const people = Array.isArray(response && response.UserSearchResults) ? response.UserSearchResults : [];
        if (!active) return;
        setOnlineUsers(people);
        if (people.length) {
          try {
            const heads = await multiGetUserHeadshots({ userIds: people.map(person => person.UserId), size: '150x150' });
            const headshotMap = (heads || []).reduce((result, item) => {
              if (item && item.targetId && item.imageUrl) result[item.targetId] = item.imageUrl;
              return result;
            }, {});
            if (active) setUserHeadshots(headshotMap);
          } catch (error) {
            // Names and profile links remain useful when thumbnails are temporarily unavailable.
          }
        }
      } catch (error) {
        if (active) setUsersError(true);
      }
    };

    loadGames();
    loadOnlineUsers();
    return () => { active = false; };
  }, []);

  const totalVisibleGames = useMemo(() => (gameRows || []).reduce((count, row) => count + row.games.length, 0), [gameRows]);

  return <div className={'container ' + s.page}>
    <section className={s.hero} aria-label="Welcome to Temporia">
      <div className={s.heroCopy}>
        <span className={s.eyebrow}>Welcome to Temporia</span>
        <h1 className={s.heroTitle}>Play. Create. Make friends.</h1>
        <p className={s.heroText}>Explore community-made games, build your avatar, and find people to play with.</p>
        <div className={s.heroActions}>
          <Link href="/auth/signup"><a className={s.primaryButton}>Sign Up</a></Link>
          <Link href="/games"><a className={s.secondaryButton}>Browse Games</a></Link>
        </div>
      </div>
      <div className={s.heroVisual}>
        <img src="/img/temporia-game-two.webp" alt="A game world from Temporia" />
      </div>
    </section>

    <div className={'row ' + s.contentGrid}>
      <main className={'col-12 col-lg-9 ' + s.mainColumn}>
        <section className={s.section}>
          <div className={s.sectionHeader}>
            <h2 className={s.sectionTitle}>Discover Games</h2>
            <Link href="/games"><a className={s.sectionLink}>See all games &rsaquo;</a></Link>
          </div>
          <div className={s.sectionBody}>
            <p className={s.sectionDescription}>Find something new to play from the Temporia community.</p>
            {gameRows === null ? <p className={s.loading}>Loading games...</p> : null}
            {gameRows && gameRows.length > 0 ? <div className={s.gameRows}>
              {gameRows.map(row => <GameRow key={row.token} title={row.displayName} games={row.games} icons={icons} />)}
            </div> : null}
            {gameRows && gameRows.length === 0 ? <p className={s.empty}>{gamesError ? 'Game discovery will appear here once the Temporia game service is connected.' : 'There are no games to show yet. Check back soon!'}</p> : null}
            {totalVisibleGames > 0 ? <p className={s.notice}>Showing live game listings from the Temporia game service.</p> : null}
          </div>
        </section>

        <section className={s.section}>
          <div className={s.sectionHeader}>
            <h2 className={s.sectionTitle}>Make It Your World</h2>
          </div>
          <div className={s.sectionBody}>
            <div className={s.miniFeature}>
              <img className={s.featureImage} src="/img/temporia-game-one.webp" alt="Explore a Temporia game world" />
              <div>
                <p className={s.featureTitle}>Your avatar. Your style. Your games.</p>
                <p className={s.featureText}>Customize your character, discover creations, and make your own place in the community.</p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <aside className={'col-12 col-lg-3 ' + s.sidebar}>
        <section className={s.section}>
          <div className={s.sectionHeader}>
            <h2 className={s.sectionTitle}>People Online</h2>
            <Link href="/search/users?keyword="><a className={s.sectionLink}>More &rsaquo;</a></Link>
          </div>
          <div className={s.sectionBody}>
            {onlineUsers.length ? <div className={s.onlineList}>
              {onlineUsers.map(person => <Link key={person.UserId} href={`/users/${person.UserId}/profile`}>
                <a className={s.onlinePerson} title={person.Name}>
                  <div className={s.avatarWrap}>
                    <img src={userHeadshots[person.UserId] || '/img/empty.png'} alt={`${person.Name}'s avatar`} />
                    <span className={s.onlineDot} />
                  </div>
                  <p className={s.personName}>{person.Name}</p>
                </a>
              </Link>)}
            </div> : null}
            {!onlineUsers.length && !usersError ? <p className={s.loading}>Finding players online...</p> : null}
            {!onlineUsers.length && usersError ? <p className={s.empty}>Player activity will appear here when the user service is connected.</p> : null}
          </div>
        </section>

        <section className={s.section}>
          <div className={s.sectionHeader}>
            <h2 className={s.sectionTitle}>Explore</h2>
          </div>
          <div className={s.sectionBody}>
            <div className={s.exploreLinks}>
              <Link href="/games"><a className={s.exploreLink}>Games</a></Link>
              <Link href="/catalog"><a className={s.exploreLink}>Catalog</a></Link>
              <Link href="/My/Character.aspx"><a className={s.exploreLink}>Avatar</a></Link>
              <Link href="/Forum/Default.aspx"><a className={s.exploreLink}>Forum</a></Link>
            </div>
          </div>
        </section>
      </aside>
    </div>
  </div>;
};

export default PublicHome;
