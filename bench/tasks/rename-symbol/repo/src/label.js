import { getUsr } from "./user.js";

export function label(id) {
  const u = getUsr(id);
  return u.id + ":" + u.name;
}
