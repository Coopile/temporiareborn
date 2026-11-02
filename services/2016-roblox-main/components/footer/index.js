import { createUseStyles } from "react-jss";

const useFooterStyles = createUseStyles({
  text: {
    color: '#6b756d',
    fontSize: '12px',
    fontWeight: '400',
  },
  link: {
    fontSize: '18px',
    textAlign: 'center',
    fontWeight: '500',
    textDecoration: 'none',
    '&:hover': { color: '#1f6d38' },
  },
  footer: { background: '#f7faf7', borderTop: '1px solid #dce9df' },
  footerContainer: { paddingTop: '16px', paddingBottom: '24px' },
});

const footerLinks = {
  '/about-us': 'About Us',
  '/jobs': 'Jobs',
  '/info/blog': 'Blog',
  '/privacy': 'Privacy',
  '/help': 'Help',
};

const Footer = () => {
  const s = useFooterStyles();
  return <footer className={s.footer}>
    <div className={'container mt-4 mb-0 ' + s.footerContainer}>
      <div className='row align-items-center'>
        {Object.getOwnPropertyNames(footerLinks).map(v => <div className='col-4 col-md-2 mb-2' key={v}>
          <h2 className={s.text + ' ' + s.link}><a className={s.text + ' ' + s.link} href={v}>{footerLinks[v]}</a></h2>
        </div>)}
        <div className='col-12'>
          <p className={s.text}>
            Temporia is an independent community project and is not affiliated with, sponsored by, or endorsed by Roblox Corporation. Use of this site signifies your acceptance of the <a href='/terms-and-conditions'>Terms and Conditions</a>.
          </p>
          <p className={s.text + ' mb-0'}>© {new Date().getFullYear()} Temporia. All rights reserved.</p>
        </div>
      </div>
    </div>
  </footer>
}

export default Footer;
