/*
 * What the link maker takes for a design of this site's: an address as the
 * designer writes it after the # (see toAddress in src/state), with a yoke
 * and a size, and nothing in it the address would have escaped.
 */

const YOKES = new Set(["round", "fitted", "raglan"]);

export const isDesign = (text: string): boolean => {
  if (!/^[A-Za-z0-9%+=&*._~-]{1,1500}$/.test(text)) return false;
  const address = new URLSearchParams(text);
  return YOKES.has(address.get("yoke") ?? "") && /^[0-9a-z]{1,8}$/.test(address.get("size") ?? "");
};
