import Link from "next/link";
import { Leaf, Mail, Phone } from "lucide-react";

function envOrPlaceholder(value: string | undefined, placeholder: string) {
  const v = value?.trim();
  return v ? v : placeholder;
}

export function SiteFooter() {
  const email = envOrPlaceholder(process.env.NEXT_PUBLIC_CONTACT_EMAIL, "contact@example.com (placeholder)");
  const phone = envOrPlaceholder(process.env.NEXT_PUBLIC_CONTACT_PHONE, "+880-0000-000000 (placeholder)");
  const facebook = process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK_URL?.trim() || "";
  const x = process.env.NEXT_PUBLIC_SOCIAL_X_URL?.trim() || "";
  const instagram = process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM_URL?.trim() || "";

  return (
    <footer className="border-t border-emerald-100 bg-slate-950 text-slate-200">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-4">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-emerald-300">
            <Leaf className="h-5 w-5" aria-hidden="true" />
            <span className="font-semibold">GreenCycle</span>
          </div>
          <p className="text-sm text-slate-400">Smart waste collection and recycling coordination for cleaner communities.</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white">Pages</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link className="text-slate-400 hover:text-emerald-300 transition-colors" href="/about">About</Link></li>
            <li><Link className="text-slate-400 hover:text-emerald-300 transition-colors" href="/services">Services</Link></li>
            <li><Link className="text-slate-400 hover:text-emerald-300 transition-colors" href="/waste-categories">Waste Categories</Link></li>
            <li><Link className="text-slate-400 hover:text-emerald-300 transition-colors" href="/privacy-policy">Privacy Policy</Link></li>
            <li><Link className="text-slate-400 hover:text-emerald-300 transition-colors" href="/terms">Terms</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white">Contact</h2>
          <ul className="mt-3 space-y-2 text-sm text-slate-400">
            <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-emerald-300" aria-hidden="true" /><span className="break-all">{email}</span></li>
            <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-emerald-300" aria-hidden="true" /><span>{phone}</span></li>
          </ul>
          <p className="mt-3 text-xs text-slate-500">Contact values are placeholders until configured via environment variables.</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-white">Social</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>{facebook ? <a className="text-slate-400 hover:text-emerald-300 transition-colors" href={facebook} target="_blank" rel="noreferrer">Facebook</a> : <span className="text-slate-500">Facebook (placeholder)</span>}</li>
            <li>{x ? (
              <a className="inline-flex items-center gap-2 text-slate-400 hover:text-emerald-300 transition-colors" href={x} target="_blank" rel="noreferrer" aria-label="X">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-current">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
            ) : <span className="text-slate-500">X (placeholder)</span>}</li>
            <li>{instagram ? <a className="text-slate-400 hover:text-emerald-300 transition-colors" href={instagram} target="_blank" rel="noreferrer">Instagram</a> : <span className="text-slate-500">Instagram (placeholder)</span>}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-800 px-4 py-4 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} GreenCycle. All rights reserved.
      </div>
    </footer>
  );
}
