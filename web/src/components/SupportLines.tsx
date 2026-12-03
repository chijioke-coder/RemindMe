import { SUPPORT, SUPPORT_LINKS } from '../lib/support';

export default function SupportLines() {
  return (
    <div className="support-lines">
      <a className="btn ghost" href={SUPPORT_LINKS.tel}>📞 Call {SUPPORT.phone}</a>
      <a className="btn ghost" href={SUPPORT_LINKS.whatsapp} target="_blank" rel="noreferrer">💬 WhatsApp {SUPPORT.phone}</a>
      <a className="btn ghost" href={SUPPORT_LINKS.telegram} target="_blank" rel="noreferrer">✈️ Telegram @{SUPPORT.telegram}</a>
    </div>
  );
}
