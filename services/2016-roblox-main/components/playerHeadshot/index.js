import { useEffect, useState } from "react";
import { createUseStyles } from "react-jss";
import { reportImageFail } from "../../services/metrics";
import { multiGetUserHeadshots } from "../../services/thumbnails";

const useStyles = createUseStyles({
  image: {
    maxWidth: '400px',
    width: '100%',
    margin: '0 auto',
    height: 'auto',
    display: 'block',
  },
});

/**
 * Player headshot
 * @param {{id: number; name: string; size?: string;}} props
 */
const PlayerHeadshot = (props) => {
  const s = useStyles();
  const size = props.size || 420;
  const placeholder = '/img/placeholder.png';
  const [image, setImage] = useState(placeholder);

  useEffect(() => {
    let active = true;
    setImage(placeholder);
    multiGetUserHeadshots({
      userIds: [props.id],
      size: size + 'x' + size,
    }).then(results => {
      const result = results.find(v => v.targetId == props.id);
      if (active && result && result.imageUrl) {
        setImage(result.imageUrl);
      }
    }).catch(error => {
      console.warn('Unable to load player headshot:', error);
    });
    return () => { active = false; };
  }, [props.id, size]);

  return <img className={s.image} src={image} alt={props.name || 'Player'} onError={(event) => {
    if (image === placeholder) return;
    reportImageFail({
      errorEvent: event,
      type: 'playerHeadshot',
      src: image,
    });
    setImage(placeholder);
  }} />;
};

export default PlayerHeadshot;