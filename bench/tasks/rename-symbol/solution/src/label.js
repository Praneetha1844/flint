import { getUser } from "./user.js";

export function label(id) {
  const u = getUser(id);
  return u.id + ":" + u.name;
}
