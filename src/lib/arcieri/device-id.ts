/**
 * Codice casuale di questo telefono o browser, per il registro degli accessi e per le esclusioni del
 * fondatore (un account nuovo da un dispositivo escluso non entra). Sta nella memoria del browser e in un
 * cookie dell'app; non dice niente della persona né del telefono.
 */
const KEY = "aa-dispositivo";
const ok = (v: string | null | undefined): v is string => Boolean(v && /^[A-Za-z0-9-]{8,64}$/.test(v));

function fromCookie() {
  try {
    const m = document.cookie.match(/(?:^|;\s*)aa_disp=([A-Za-z0-9-]{8,64})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function random() {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* sotto */
  }
  return `d${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}

let memo = "";

export function deviceId(): string {
  if (typeof window === "undefined") return "";
  if (memo) return memo;
  let id: string | null = null;
  try {
    id = localStorage.getItem(KEY);
  } catch {
    id = null;
  }
  if (!ok(id)) id = fromCookie();
  if (!ok(id)) id = random();
  memo = id;
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* niente */
  }
  try {
    document.cookie = `aa_disp=${id}; Max-Age=${60 * 60 * 24 * 730}; Path=/; SameSite=Lax; Secure`;
  } catch {
    /* niente */
  }
  return id;
}
