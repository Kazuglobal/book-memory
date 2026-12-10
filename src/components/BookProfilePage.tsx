"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  isProfileUrl, PROFILE_BIO_LIMIT, PROFILE_NETWORKS, PROFILE_URL_LIMIT, profileNetworks,
  type BookProfile, type ProfileNetwork,
} from "@/lib/bookProfile";

function SocialIcon({ network }: { network: ProfileNetwork }) {
  const paths = {
    facebook: "M14 21v-8h3l.5-3H14V8c0-1 .4-1.5 1.6-1.5H18V3.4a20 20 0 0 0-2.6-.2C12.6 3.2 11 4.9 11 8v2H8v3h3v8z",
    instagram: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zm5 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.4-3.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z",
    tiktok: "M14 3h3a5 5 0 0 0 5 5v3a8 8 0 0 1-5-1.7V16a6 6 0 1 1-6-6h1v3h-1a3 3 0 1 0 3 3z",
    linkedin: "M4 8h3v12H4zm1.5-5a1.8 1.8 0 1 1 0 3.6 1.8 1.8 0 0 1 0-3.6zM10 8h3v1.6A4.1 4.1 0 0 1 16.5 8c3 0 4.5 1.7 4.5 5v7h-3v-6.4c0-1.8-.6-2.6-2-2.6-1.8 0-3 1.2-3 3v6h-3z",
    x: "M3 3h4.5l5.3 7.2L19 3h2l-7.3 8.5L21 21h-4.5l-5.6-7.5L4.5 21h-2l7.4-8.7zm3 1.5L17.3 19.5H18L6.7 4.5z",
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d={paths[network]} /></svg>;
}

export function BookProfilePage({ profile, authorName, textClassName }: {
  profile: BookProfile;
  authorName: string | null;
  textClassName: string;
}) {
  const t = useTranslations("book.profile");
  return (
    <section className="book-profile-page rounded-xl border border-line bg-paper p-6 sm:p-10" aria-label={t("heading")}>
      <h3 className="app-display text-2xl text-ink">{t("heading")}</h3>
      {authorName && <p className="mt-2 font-semibold text-ink">{authorName}</p>}
      {profile.bio && <p className={`mt-4 whitespace-pre-wrap break-words text-charcoal ${textClassName}`}>{profile.bio}</p>}
      {Object.keys(profile.links).length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2" aria-label={t("links")}>
          {profileNetworks.map((network) => {
            const url = profile.links[network];
            const name = PROFILE_NETWORKS[network].label;
            return url && (
              <li key={network}>
                <a className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line text-ink hover:bg-paper-deep"
                  href={url} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}>
                  <SocialIcon network={network} />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function BookProfileEditor({ profile, shared, saving, onSave, onCancel }: {
  profile: BookProfile | null;
  shared: boolean;
  saving: boolean;
  onSave(profile: BookProfile): void;
  onCancel(): void;
}) {
  const t = useTranslations("book.profile");
  const tViewer = useTranslations("book.viewer");
  const [draft, setDraft] = useState<BookProfile>(profile ?? { bio: "", position: "end", links: {} });
  const invalid = profileNetworks.find((network) => {
    const url = draft.links[network]?.trim();
    return url && !isProfileUrl(network, url);
  });
  const fieldClass = "min-w-0 w-full rounded-lg border border-line bg-white px-3 py-2 text-ink";

  return (
    <form className="book-profile-page rounded-xl border border-line bg-paper p-4 sm:p-7" onSubmit={(event) => {
      event.preventDefault();
      if (!invalid && !saving) onSave(draft);
    }}>
      <h3 className="app-display text-xl text-ink">{t("edit")}</h3>
      <fieldset disabled={saving} className="mt-3 grid min-w-0 gap-3">
        <label className="grid gap-1">
          <span>{t("bio")}</span>
          <textarea className={fieldClass} autoFocus rows={4} maxLength={PROFILE_BIO_LIMIT} value={draft.bio}
            placeholder={t("placeholder")} onChange={(event) => setDraft({ ...draft, bio: event.target.value })} />
        </label>
        <label className="grid gap-1">
          <span>{t("position")}</span>
          <select className={fieldClass} value={draft.position} onChange={(event) =>
            setDraft({ ...draft, position: event.target.value === "start" ? "start" : "end" })}>
            <option value="end">{t("end")}</option>
            <option value="start">{t("start")}</option>
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          {profileNetworks.map((network) => (
            <label className="grid min-w-0 gap-1" key={network}>
              <span>{PROFILE_NETWORKS[network].label}</span>
              <input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={fieldClass}
                maxLength={PROFILE_URL_LIMIT} placeholder="https://" value={draft.links[network] ?? ""}
                aria-invalid={invalid === network} onChange={(event) =>
                  setDraft({ ...draft, links: { ...draft.links, [network]: event.target.value } })} />
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-sm text-charcoal">{t(shared ? "sharedNote" : "privateNote")}</p>
      {invalid && <p className="mt-2 text-sm text-red-700" role="alert">{t("invalidLink", { network: PROFILE_NETWORKS[invalid].label })}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className="btn-primary disabled:opacity-50" disabled={saving || Boolean(invalid)}>{saving ? t("saving") : tViewer("save")}</button>
        <button type="button" className="btn-secondary disabled:opacity-50" disabled={saving} onClick={onCancel}>{tViewer("cancel")}</button>
      </div>
    </form>
  );
}
