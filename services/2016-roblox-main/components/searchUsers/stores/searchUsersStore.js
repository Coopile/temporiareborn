import {createContainer} from "unstated-next";
import {useEffect, useState} from "react";
import {searchUsers} from "../../../services/users";
import {multiGetPresence} from "../../../services/presence";

const SearchUsersStore = createContainer(() => {
  const [keyword, setKeyword] = useState(null);
  const [data, setData] = useState(null);
  const [locked, setLocked] = useState(true);
  const [presence, setPresence] = useState({});

  useEffect(() => {
    let active = true;
    setLocked(true);
    setData(null);
    setPresence({});

    // An empty keyword is the People Online view. The API handles it by
    // returning the most recently active accounts.
    searchUsers({keyword, limit: 12, offset: 0}).then(async result => {
      if (!active) return;
      const results = Array.isArray(result?.UserSearchResults) ? result.UserSearchResults : [];
      setData({ ...result, UserSearchResults: results });
      if (results.length === 0) return;

      try {
        const presenceData = await multiGetPresence({userIds: results.map(user => user.UserId)});
        if (!active) return;
        const nextPresence = {};
        for (const entry of (presenceData || [])) {
          nextPresence[entry.userId] = entry;
        }
        setPresence(nextPresence);
      } catch (error) {
        // Search results should remain visible if presence is temporarily unavailable.
      }
    }).catch(() => {
      if (active) setData({ UserSearchResults: [] });
    }).finally(() => {
      if (active) setLocked(false);
    });

    return () => {
      active = false;
    };
  }, [keyword]);

  return {
    keyword,
    setKeyword,

    data,
    setData,

    presence,

    locked,
    setLocked,
  };
});

export default SearchUsersStore;
