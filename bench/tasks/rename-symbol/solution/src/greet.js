import { getUser } from "./user.js";

export function greeting(id) {
  return "Hello, " + getUser(id).name;
}
