import { useState } from "react";
import { createUseStyles } from "react-jss";
import AuthenticationStore from "../../../stores/authentication";
import useButtonStyles from "../../../styles/buttonStyles";
import ActionButton from "../../actionButton";

const useStyles = createUseStyles({
  buttonWrapper: {
    width: "100%",
    maxWidth: "200px",
  },
  button: {
    width: "100%",
    paddingTop: "2px",
    paddingBottom: "4px",
  },
});

/**
 * Play button
 * @param {{placeId: number}} props
 * @returns
 */
const PlayButton = props => {
  const [error, setError] = useState(null);
  const auth = AuthenticationStore.useContainer();
  const s = useStyles();
  const buttonStyles = useButtonStyles();

  const onClick = event => {
    if (event && event.preventDefault) event.preventDefault();
    if (!auth.isAuthenticated) {
      window.location.href = "/login";
      return;
    }

    const placeId = Number(props.placeId);
    if (!Number.isSafeInteger(placeId) || placeId <= 0) {
      setError("This game has an invalid place ID.");
      return;
    }

    setError(null);
    // The website player handles the authenticated join handoff. Do not send
    // visitors to Roblox.com or attempt the unfinished external protocol path.
    window.location.href = "/RobloxApp/Play?placeId=" + encodeURIComponent(placeId);
  };

  return <div className="row">
    <div className={"col-12 mx-auto " + s.buttonWrapper}>
      {error && <p className="text-danger mb-1 mt-1">{error}</p>}
      <ActionButton label="Play" className={s.button + " " + buttonStyles.buyButton} onClick={onClick} />
    </div>
  </div>;
};

export default PlayButton;
