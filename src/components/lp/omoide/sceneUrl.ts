/** The standalone build supplies its own resolver for embedded WebPs. */
export function sceneUrl(id: number | string) {
  return `/lp/memory/${id}.webp`;
}
