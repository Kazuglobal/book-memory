import { z } from "zod";

export const PROFILE_BIO_LIMIT = 1000;
export const PROFILE_URL_LIMIT = 2048;

export const PROFILE_NETWORKS = {
  facebook: { label: "Facebook", hosts: ["facebook.com", "www.facebook.com", "m.facebook.com"] },
  instagram: { label: "Instagram", hosts: ["instagram.com", "www.instagram.com"] },
  tiktok: { label: "TikTok", hosts: ["tiktok.com", "www.tiktok.com"] },
  linkedin: { label: "LinkedIn", hosts: ["linkedin.com", "www.linkedin.com", "jp.linkedin.com"] },
  x: { label: "X", hosts: ["x.com", "www.x.com", "twitter.com", "www.twitter.com"] },
} satisfies Record<string, { label: string; hosts: string[] }>;

export type ProfileNetwork = keyof typeof PROFILE_NETWORKS;
export const profileNetworks = Object.keys(PROFILE_NETWORKS) as ProfileNetwork[];

export function isProfileUrl(network: ProfileNetwork, value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && PROFILE_NETWORKS[network].hosts.includes(url.hostname) &&
      !url.username && !url.password && !url.port && url.pathname !== "/" && url.href.length <= PROFILE_URL_LIMIT;
  } catch {
    return false;
  }
}

export const bookProfileSchema = z.strictObject({
  bio: z.string().trim().max(PROFILE_BIO_LIMIT),
  position: z.enum(["start", "end"]),
  links: z.partialRecord(z.enum(["facebook", "instagram", "tiktok", "linkedin", "x"]),
    z.string().trim().max(PROFILE_URL_LIMIT)).superRefine((links, ctx) => {
    for (const network of profileNetworks) {
      const url = links[network];
      if (url && !isProfileUrl(network, url)) {
        ctx.addIssue({ code: "custom", path: [network], message: "Invalid profile URL" });
      }
    }
  }),
}).transform(({ bio, position, links }) => ({
  bio,
  position,
  links: Object.fromEntries(profileNetworks.flatMap((network) => {
    const url = links[network];
    return url ? [[network, new URL(url).href]] : [];
  })) as Partial<Record<ProfileNetwork, string>>,
}));

export type BookProfile = z.output<typeof bookProfileSchema>;

export function hasBookProfile(profile: BookProfile): boolean {
  return Boolean(profile.bio || Object.keys(profile.links).length);
}

export function readBookProfile(stored: string | null | undefined): BookProfile | null {
  if (!stored) return null;
  try {
    const parsed = bookProfileSchema.safeParse(JSON.parse(stored));
    return parsed.success && hasBookProfile(parsed.data) ? parsed.data : null;
  } catch {
    return null;
  }
}
