import request, { getBaseUrl } from "../lib/request"
import { getFullUrl } from "../lib/request";

const baseUrl = getFullUrl('users', '');

export const getMyInfo = () => {
  return request('GET', baseUrl + '/v1/users/authenticated').then(d => d.data)
}

export const getUserInfo = ({ userId }) => {
  return request('GET', baseUrl + '/v1/users/' + userId).then(d => d.data)
}

export const getUserStatus = ({ userId }) => {
  return request('GET', baseUrl + '/v1/users/' + userId + '/status').then(d => d.data)
}

export const updateStatus = ({ newStatus, userId }) => {
  return request('PATCH', getFullUrl('users', '/v1/users/' + userId + '/status'), {
    status: newStatus,
  }).then(d => d.data)
}

export const getPreviousUsernames = async ({ userId }) => {
  let cursor = '';
  const names = [];
  const seenCursors = new Set();

  // A malformed/HTML response must not turn undefined into an endless cursor.
  for (let page = 0; page < 20; page++) {
    const results = await request('GET', getFullUrl('users', '/v1/users/' + userId + '/username-history?limit=100&cursor=' + encodeURIComponent(cursor)));
    const payload = results && results.data;
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.data)) {
      throw new Error('Username history endpoint returned an invalid response.');
    }

    payload.data.forEach(v => {
      if (v && typeof v.name === 'string') names.push(v.name);
    });

    const nextCursor = payload.nextPageCursor;
    if (nextCursor === null || nextCursor === undefined || nextCursor === '') break;
    if (typeof nextCursor !== 'string' || seenCursors.has(nextCursor)) break;
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return names;
}

export const searchUsers = async ({keyword, limit, offset}) => {
  return await request('GET', getBaseUrl() + '/search/users/results?keyword=' + (keyword||'') + '&maxRows='+limit+'&startIndex='+offset).then(d => d.data);
}

export const getMembershipType = async ({userId}) => {
  return request('GET', getFullUrl('premiumfeatures', '/v1/users/'+userId+'/validate-membership')).then(d => d.data).then(data => {
    if (data === true) {
      return 4;
    }else if (data === false) {
      return 0;
    }
    return data;
  })
}

export const getUserIdByUsername = async (username) => {
  let result = await request('POST', getFullUrl('users', `/v1/usernames/users`), {
    usernames: [username],
  });
  if (!result.data.data.length)
    throw new Error('Invalid username');
  return result.data.data[0].id;
}
