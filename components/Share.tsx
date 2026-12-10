"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { shareLink } from "@/lib/share";
import type { T } from "@/lib/i18n";
import type { Medication } from "@/lib/types";
import { Icon } from "./Icons";

export default function Share({ t, meds, onClose }: { t: T; meds: Medication[]; onClose: () => void }) {
  const [link, setLink] = useState("");
  const [svg, setSvg] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    shareLink(meds).then(async (url) => {
      if (!alive) return;
      setLink(url);
      try {
        setSvg(await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "L", margin: 1, color: { dark: "#1b2828", light: "#ffffff" } }));
      } catch {
        setTooBig(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [meds]);

  return (
    <div className="overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ marginBottom: 8 }}>
          <h2 className="grow" style={{ margin: 0 }}>{t.shareTitle}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.cancel}>
            <Icon name="x" />
          </button>
        </div>
        <p className="muted small" style={{ marginTop: 0 }}>{t.shareHint}</p>
        {svg && <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />}
        {tooBig && <div className="alert">{t.shareTooBig}</div>}
        <div className="two" style={{ marginTop: 12 }}>
          <button
            className="btn"
            disabled={!link}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                /* ignore */
              }
            }}
          >
            {copied ? `✓ ${t.copied}` : t.shareCopy}
          </button>
          <button
            className="btn primary"
            disabled={!link}
            onClick={() => {
              if (navigator.share) navigator.share({ title: "Kutu", url: link }).catch(() => {});
              else window.open(`https://wa.me/?text=${encodeURIComponent(link)}`, "_blank");
            }}
          >
            <Icon name="share" /> {t.shareSend}
          </button>
        </div>
      </div>
    </div>
  );
}
