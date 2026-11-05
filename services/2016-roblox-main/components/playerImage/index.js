import { useEffect, useState } from "react";
import { createUseStyles } from "react-jss";
import { reportImageFail } from "../../services/metrics";
import thumbnailStore from "../../stores/thumbnailStore";

const useStyles = createUseStyles({
  image: {
    maxWidth: '400px',
    width: '100%',
    margin: '0 auto',
    height: 'auto',
    display: 'block',
  },
});

const PlayerImage = (props) => {
  const s = useStyles();
  const thumbs = thumbnailStore.useContainer();
  const placeholder = '/img/placeholder.png';
  const [image, setImage] = useState(props.url || placeholder);

  useEffect(() => {
    if (props.url) {
      setImage(props.url);
      return;
    }
    setImage(thumbs.getUserThumbnail(props.id, '420x420'));
  }, [props.id, props.url, thumbs.thumbnails]);

  return <img className={s.image} src={image || placeholder} alt={props.name || 'Player'} onError={(event) => {
    if (image === placeholder) return;
    reportImageFail({
      errorEvent: event,
      type: 'playerHeadshot',
      src: image,
    });
    setImage(placeholder);
  }} />;
};

export default PlayerImage;