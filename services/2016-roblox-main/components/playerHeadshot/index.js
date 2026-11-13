import { useEffect, useState } from "react";
import { createUseStyles } from "react-jss";
import { getBaseUrl } from "../../lib/request";
import { reportImageFail } from "../../services/metrics";
import { multiGetUserHeadshots } from "../../services/thumbnails";

const EMPTY_HEADSHOT = "/img/profile-placeholder.svg";

const useStyles = createUseStyles({
  image: {
    maxWidth: '400px',
    width: '100%',
    margin: '0 auto',
    height: 'auto',
    display: 'block',
  },
})

/**
 * Player headshot
 * @param {{id: number; name: string; size?: string;}} props 
 * @returns 
 */
const PlayerHeadshot = (props) => {
  const s = useStyles();
  const size = props.size || 420;
  const [image, setImage] = useState(EMPTY_HEADSHOT);
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    let active = true;
    setRetryCount(0);
    setImage(EMPTY_HEADSHOT);
    multiGetUserHeadshots({
      userIds: [props.id],
      size: size + 'x' + size,
    }).then(results => {
      if (!active) return;
      const entry = results.find(v => v.targetId == props.id);
      setImage(entry && entry.imageUrl ? entry.imageUrl : EMPTY_HEADSHOT);
    }).catch(() => {
      if (active) setImage(EMPTY_HEADSHOT);
    });
    return () => {
      active = false;
    };
  }, [props.id, size]);

  return <img className={s.image} src={image} alt={props.name} onError={(e) => {
    if (image === EMPTY_HEADSHOT || retryCount >= 3) return;
    reportImageFail({
      errorEvent: e,
      type: 'playerHeadshot',
      src: image,
    })
    setRetryCount(retryCount + 1);
    setImage(EMPTY_HEADSHOT);
  }}></img>
}

export default PlayerHeadshot;