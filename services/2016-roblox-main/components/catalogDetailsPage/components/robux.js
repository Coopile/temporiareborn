import { createUseStyles } from "react-jss";

const useRobuxStyles = createUseStyles({
  image: {
    background: `url("/img/img-robux.png")`,
    width: '18px',
    height: '12px',
    display: 'inline-block',
  },
  prefix: {
    display: 'inline-block',
    paddingRight: '2px',
  },
  amount: {
    display: 'inline-block',
    paddingLeft: '2px',
    fontSize: '12px',
    color: '#060',
    fontWeight: 700,
  },
});

const Robux = props => {
  const s = useRobuxStyles();
  if (props.inline) {
    return <>
      <span className={s.image}></span>
      <span className={s.amount}>{props.children}</span>
    </>
  }
  return <span className='mb-0'>
    <span className={s.prefix}>{props.prefix}</span>
    <span className={s.image}></span>
    <span className={s.amount}>{props.children}</span>
  </span>
}

export default Robux;