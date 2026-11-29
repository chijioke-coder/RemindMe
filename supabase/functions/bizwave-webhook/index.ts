// Bizwave webhook: credits a wallet when a checkout payment succeeds.
// Deploy as an Edge Function named: bizwave-webhook
// IMPORTANT: turn OFF "Verify JWT" for this function (Bizwave has no Supabase token).
// Then put this address in Bizwave Dashboard -> Webhooks:
//   https://<project-ref>.supabase.co/functions/v1/bizwave-webhook
// Secrets needed: BIZWAVE_SECRET_KEY (the sk_... key, used only to check the signature).
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const same = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

Deno.serve(async (req) => {
  const secret = (Deno.env.get('BIZWAVE_SECRET_KEY') ?? '').trim();
  if (!secret) return new Response('not configured', { status: 500 });
  const raw = await req.text(); // the signature is over these exact bytes
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const got = (req.headers.get('x-bizwave-signature') ?? '').trim().toLowerCase();
  if (!same(got, expected)) return new Response('bad signature', { status: 401 });

  let event: any;
  try { event = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }

  // test events and virtual-account payments are not wallet top-ups: just say thanks
  if (event.event !== 'checkout.payment.success') return new Response('ok');

  const reference = String(event.checkout?.payment_reference ?? '');
  const paid = Number(event.order?.amount ?? event.checkout?.amount);
  if (!reference || !(paid > 0)) return new Response('ok');

  const { data: t } = await db.from('topups').select('amount_kobo,status').eq('reference', reference).maybeSingle();
  if (!t) { console.error('bizwave webhook: unknown reference', reference); return new Response('ok'); }
  if (t.status === 'success') return new Response('ok'); // already credited (Bizwave retries)
  if (Math.round(paid * 100) < t.amount_kobo) { console.error('bizwave webhook: paid less than asked', reference, paid); return new Response('ok'); }

  const { error } = await db.rpc('credit_topup', { p_reference: reference, p_amount: t.amount_kobo });
  if (error) { console.error('credit_topup', error.message); return new Response('retry', { status: 500 }); }
  return new Response('ok');
});
