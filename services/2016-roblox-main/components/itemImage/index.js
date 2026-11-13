import { createUseStyles } from "react-jss";
import ThumbnailStore from "../../stores/thumbnailStore";
import { reportImageFail } from "../../services/metrics";
import { useEffect, useState } from "react";

const useStyles = createUseStyles({
  image: {
    maxWidth: '400px',
    width: '100%',
    margin: '0 auto',
    height: 'auto',
    paddingTop: '20px',
    display: 'block',
  },
  shirtPreview: {
    position: 'relative',
    width: '100%',
    maxWidth: '400px',
    aspectRatio: '1 / 1',
    margin: '0 auto',
    paddingTop: '20px',
    boxSizing: 'border-box',
  },
  shirtOutline: {
    position: 'absolute',
    inset: '20px 0 0',
    width: '100%',
    height: 'calc(100% - 20px)',
  },
  shirtDesign: {
    position: 'absolute',
    left: '27%',
    top: '34%',
    width: '46%',
    height: '34%',
    objectFit: 'contain',
    objectPosition: 'center',
  },
})

const ItemImage = (props) => {
  const s = useStyles();
  const store = ThumbnailStore.useContainer();
  const [retryCount, setRetryCount] = useState(0);

  const [image, setImage] = useState(store.getPlaceholder());
  useEffect(() => {
    setImage(store.getAssetThumbnail(props.id, '420x420'));
  }, [props.id, store.thumbnails]);

  const handleImageError = (e) => {
    if (retryCount >= 3) return;
    reportImageFail({
      errorEvent: e,
      type: 'assetThumbnail',
      src: image,
    });
    setRetryCount(retryCount + 1);
    setImage(store.getPlaceholder());
  };

  if (props.assetType === 2) {
    return <div className={s.shirtPreview} role="img" aria-label={props.name + " T-shirt preview"}>
      <svg className={s.shirtOutline} viewBox="0 0 420 420" aria-hidden="true">
        <path d="M126 22 L170 10 Q210 34 250 10 L294 22 L365 43 L407 145 L350 180 L350 398 L70 398 L70 180 L13 145 L55 43 Z" fill="#fff" stroke="#c9c9c9" strokeWidth="7" strokeLinejoin="round" />
        <path d="M170 11 Q210 65 250 11" fill="none" stroke="#c9c9c9" strokeWidth="7" strokeLinecap="round" />
        <path d="M170 11 Q210 48 250 11" fill="none" stroke="#e3e3e3" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <img className={s.shirtDesign} src={image} alt={props.name} onError={handleImageError} />
    </div>;
  }

  return <img className={s.image + ' ' + (props.className || '')} src={image} alt={props.name} onError={handleImageError} />;
}

export default ItemImage;