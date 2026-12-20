import { QRCodeCanvas } from "qrcode.react";
import { useRef, useState } from "react";
import { useText } from "../hud/locale";
import { destination } from "../hud/registry";
export default function QR() {
  const [text, set] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const t = useText();
  const link = destination(text);
  const host = link ? new URL(link).hostname : "";
  const valid =
    link &&
    link.length <= 1500 &&
    /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) &&
    !/(^|\.)(local|internal|localhost|home|lan)$/i.test(host);
  return (
    <div className="qr">
      <label>
        {t("Public HTTPS link")}
        <input
          type="url"
          placeholder="https://"
          value={text}
          maxLength={2048}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {valid ? (
        <>
          <QRCodeCanvas
            ref={canvas}
            style={{ width: "var(--qr-width)", height: "auto" }}
            value={link}
            level="M"
            size={768}
            marginSize={4}
          />
          <button
            type="button"
            className="action"
            onClick={() => {
              if (!canvas.current) return;
              const a = document.createElement("a");
              a.href = canvas.current.toDataURL("image/png");
              a.download = "link.png";
              a.click();
            }}
          >
            {t("Download PNG")}
          </button>
        </>
      ) : text ? (
        <div role="alert">{t("Check public URL and length")}</div>
      ) : (
        <div className="empty-tool">{t("Generated locally")}</div>
      )}
    </div>
  );
}
