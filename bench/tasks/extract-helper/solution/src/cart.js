import { formatPrice } from "./format.js";

export function cartLine(name, cents) {
  return name + ": " + formatPrice(cents);
}
