import { useRef, useState } from "react";
import { createUseStyles } from "react-jss";
import { login } from '../../services/auth';

const useLoginModalStyles = createUseStyles({
  wrapper: {
    position: 'absolute',
    display: 'block',
    right: '10px',
    top: '45px',
    boxShadow: '0 5px 10px rgb(0 0 0 / 20%)',
    zIndex: 99,
    borderRadius: '3px',
  },
  card: {
    width: '320px',
    background: 'white',
    paddingTop: '20px',
    paddingBottom: '20px',
    paddingLeft: '20px',
    paddingRight: '20px',
  },
  input: {
    fontSize: '16px',
    margin: '10px 0',
    width: '280px',
  },
  btn: {
    width: '100%',
    color: 'white',
    fontWeight: 400,
    transition: 'none',
    '&:hover': {
      color: 'white',
      transition: 'none',
      boxShadow: '0 1px 3px rgb(150 150 150 / 74%)',
    },
  },
  btnPrimary: {
    background: '#00A2FF',
    '&:hover': {
      background: '#32B5FF',
    },
  },
  btnSecondary: {
    color: '#757575',
    border: '1px solid #B8B8B8',
    '&:hover': {
      color: '#757575',
    },
  },
  forgotPass: {
    color: '#00A2FF',
  },
});

const getLoginErrorMessage = error => {
  const data = error?.response?.data;
  const apiMessage = Array.isArray(data?.errors)
    ? data.errors.find(item => item && typeof item.message === 'string')?.message
    : null;

  if (apiMessage) return apiMessage;
  if (typeof data?.message === 'string') return data.message;
  if (error?.response?.status) {
    return 'Login failed (' + error.response.status + '). Check your username and password, then try again.';
  }
  return error?.message || 'Unable to reach the login service. Please try again.';
};

const LoginModal = props => {
  const s = useLoginModalStyles();
  const userRef = useRef(null);
  const passRef = useRef(null);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState(null);

  const submitLogin = async e => {
    e.preventDefault();
    if (locked) return;

    setError(null);
    setLocked(true);
    try {
      await login({
        username: userRef.current?.value || '',
        password: passRef.current?.value || '',
      });
      window.location.reload();
    } catch (e) {
      setError(getLoginErrorMessage(e));
      setLocked(false);
    }
  };

  return <div className={s.wrapper}>
    <form className={s.card} onSubmit={submitLogin}>
      {error && <p className='text-danger mb-0'>{error}</p>}
      <input ref={userRef} className={`form-control ${s.input}`} type='text' placeholder='Username' autoComplete='username' disabled={locked} />
      <input ref={passRef} className={`form-control ${s.input}`} type='password' placeholder='Password' autoComplete='current-password' disabled={locked} />
      <div className='row'>
        <div className='col-6'>
          <button type='submit' disabled={locked} className={`btn ${s.btnPrimary} ${s.btn}`}>
            {locked ? 'Logging in…' : 'Log In'}
          </button>
        </div>
        <div className='col-6'>
          <button type='button' disabled={locked} className={`btn ${s.btnSecondary} ${s.btn}`} onClick={() => { window.location.href = '/auth/signup'; }}>Sign up</button>
        </div>
      </div>
      <div className='row mt-2'>
        <div className='col-12'>
          <p>
            <a className={s.forgotPass} href='/auth/password-reset'>Forgot Password?</a>
          </p>
        </div>
      </div>
    </form>
  </div>
}

export default LoginModal;
