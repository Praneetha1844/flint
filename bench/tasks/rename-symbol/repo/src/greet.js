import { getUsr } from "./user.js";

export function greeting(id) {
  return "Hello, " + getUsr(id).name;
}
