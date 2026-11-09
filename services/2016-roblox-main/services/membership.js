import request, { getFullUrl } from "../lib/request";

export const getMyMembership = () => {
  return request("GET", getFullUrl("membership", "/v1/current")).then(response => response.data);
};

export const updateMyMembership = ({ membershipType }) => {
  return request("POST", getFullUrl("membership", "/v1/current"), {
    membershipType,
  }).then(response => response.data);
};
