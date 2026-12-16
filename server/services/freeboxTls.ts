/**
 * TLS trust for the Freebox API (SECURITY HARDENING)
 *
 * The Freebox serves its API over HTTPS with certificates issued by Free's own
 * root CAs. Upstream disabled certificate verification for the whole process
 * (NODE_TLS_REJECT_UNAUTHORIZED=0), so anyone able to intercept LAN traffic
 * could impersonate the box and steal the X-Fbx-App-Auth session token.
 *
 * We now trust ONLY the two Freebox root CAs published in the official SDK
 * documentation (https://dev.freebox.fr/sdk/os/#https-access):
 *   - Freebox ECC Root CA (ECDSA access), valid until 2035-08-27
 *   - Freebox Root CA (RSA access), valid until 2035-07-25
 *
 * Box certificates cover mafreebox.freebox.fr and the box's random *.fbxos.fr
 * api_domain. When the box is reached by IP (the "local IP" login option), the
 * certificate is checked against mafreebox.freebox.fr instead of the IP.
 *
 * Escape hatch: FREEBOX_TLS_VERIFY=false restores the old (insecure) behaviour
 * for setups that cannot validate the chain. It logs a warning at startup.
 */
import tls from 'node:tls';
import { isIP } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

export const FREEBOX_ROOT_CAS = `-----BEGIN CERTIFICATE-----
MIICWTCCAd+gAwIBAgIJAMaRcLnIgyukMAoGCCqGSM49BAMCMGExCzAJBgNVBAYT
AkZSMQ8wDQYDVQQIDAZGcmFuY2UxDjAMBgNVBAcMBVBhcmlzMRMwEQYDVQQKDApG
cmVlYm94IFNBMRwwGgYDVQQDDBNGcmVlYm94IEVDQyBSb290IENBMB4XDTE1MDkw
MTE4MDIwN1oXDTM1MDgyNzE4MDIwN1owYTELMAkGA1UEBhMCRlIxDzANBgNVBAgM
BkZyYW5jZTEOMAwGA1UEBwwFUGFyaXMxEzARBgNVBAoMCkZyZWVib3ggU0ExHDAa
BgNVBAMME0ZyZWVib3ggRUNDIFJvb3QgQ0EwdjAQBgcqhkjOPQIBBgUrgQQAIgNi
AASCjD6ZKn5ko6cU5Vxh8GA1KqRi6p2GQzndxHtuUmwY8RvBbhZ0GIL7bQ4f08ae
JOv0ycWjEW0fyOnAw6AYdsN6y1eNvH2DVfoXQyGoCSvXQNAUxla+sJuLGICRYiZz
mnijYzBhMB0GA1UdDgQWBBTIB3c2GlbV6EIh2ErEMJvFxMz/QTAfBgNVHSMEGDAW
gBTIB3c2GlbV6EIh2ErEMJvFxMz/QTAPBgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB
/wQEAwIBhjAKBggqhkjOPQQDAgNoADBlAjA8tzEMRVX8vrFuOGDhvZr7OSJjbBr8
gl2I70LeVNGEXZsAThUkqj5Rg9bV8xw3aSMCMQCDjB5CgsLH8EdZmiksdBRRKM2r
vxo6c0dSSNrr7dDN+m2/dRvgoIpGL2GauOGqDFY=
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIFmjCCA4KgAwIBAgIJAKLyz15lYOrYMA0GCSqGSIb3DQEBCwUAMFoxCzAJBgNV
BAYTAkZSMQ8wDQYDVQQIDAZGcmFuY2UxDjAMBgNVBAcMBVBhcmlzMRAwDgYDVQQK
DAdGcmVlYm94MRgwFgYDVQQDDA9GcmVlYm94IFJvb3QgQ0EwHhcNMTUwNzMwMTUw
OTIwWhcNMzUwNzI1MTUwOTIwWjBaMQswCQYDVQQGEwJGUjEPMA0GA1UECAwGRnJh
bmNlMQ4wDAYDVQQHDAVQYXJpczEQMA4GA1UECgwHRnJlZWJveDEYMBYGA1UEAwwP
RnJlZWJveCBSb290IENBMIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEA
xqYIvq8538SH6BJ99jDlOPoyDBrlwKEp879oYplicTC2/p0X66R/ft0en1uSQadC
sL/JTyfgyJAgI1Dq2Y5EYVT/7G6GBtVH6Bxa713mM+I/v0JlTGFalgMqamMuIRDQ
tdyvqEIs8DcfGB/1l2A8UhKOFbHQsMcigxOe9ZodMhtVNn0mUyG+9Zgu1e/YMhsS
iG4Kqap6TGtk80yruS1mMWVSgLOq9F5BGD4rlNlWLo0C3R10mFCpqvsFU+g4kYoA
dTxaIpi1pgng3CGLE0FXgwstJz8RBaZObYEslEYKDzmer5zrU1pVHiwkjsgwbnuy
WtM1Xry3Jxc7N/i1rxFmN/4l/Tcb1F7x4yVZmrzbQVptKSmyTEvPvpzqzdxVWuYi
qIFSe/njl8dX9v5hjbMo4CeLuXIRE4nSq2A7GBm4j9Zb6/l2WIBpnCKtwUVlroKw
NBgB6zHg5WI9nWGuy3ozpP4zyxqXhaTgrQcDDIG/SQS1GOXKGdkCcSa+VkJ0jTf5
od7PxBn9/TuN0yYdgQK3YDjD9F9+CLp8QZK1bnPdVGywPfL1iztngF9J6JohTyL/
VMvpWfS/X6R4Y3p8/eSio4BNuPvm9r0xp6IMpW92V8SYL0N6TQQxzZYgkLV7TbQI
Hw6v64yMbbF0YS9VjS0sFpZcFERVQiodRu7nYNC1jy8CAwEAAaNjMGEwHQYDVR0O
BBYEFD2erMkECujilR0BuER09FdsYIebMB8GA1UdIwQYMBaAFD2erMkECujilR0B
uER09FdsYIebMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgGGMA0GCSqG
SIb3DQEBCwUAA4ICAQAZ2Nx8mWIWckNY8X2t/ymmCbcKxGw8Hn3BfTDcUWQ7GLRf
MGzTqxGSLBQ5tENaclbtTpNrqPv2k6LY0VjfrKoTSS8JfXkm6+FUtyXpsGK8MrLL
hZ/YdADTfbbWOjjD0VaPUoglvo2N4n7rOuRxVYIij11fL/wl3OUZ7GHLgL3qXSz0
+RGW+1oZo8HQ7pb6RwLfv42Gf+2gyNBckM7VVh9R19UkLCsHFqhFBbUmqwJgNA2/
3twgV6Y26qlyHXXODUfV3arLCwFoNB+IIrde1E/JoOry9oKvF8DZTo/Qm6o2KsdZ
dxs/YcIUsCvKX8WCKtH6la/kFCUcXIb8f1u+Y4pjj3PBmKI/1+Rs9GqB0kt1otyx
Q6bqxqBSgsrkuhCfRxwjbfBgmXjIZ/a4muY5uMI0gbl9zbMFEJHDojhH6TUB5qd0
JJlI61gldaT5Ci1aLbvVcJtdeGhElf7pOE9JrXINpP3NOJJaUSueAvxyj/WWoo0v
4KO7njox8F6jCHALNDLdTsX0FTGmUZ/s/QfJry3VNwyjCyWDy1ra4KWoqt6U7SzM
d5jENIZChM8TnDXJzqc+mu00cI3icn9bV9flYCXLTIsprB21wVSMh0XeBGylKxeB
S27oDfFq04XSox7JM9HdTt2hLK96x1T7FpFrBTnALzb7vHv9MhXqAT90fPR/8A==
-----END CERTIFICATE-----
`;

const FREEBOX_CERT_NAME = 'mafreebox.freebox.fr';

const tlsVerify = (process.env.FREEBOX_TLS_VERIFY || '').trim().toLowerCase() !== 'false';
if (!tlsVerify) {
  console.warn('[FreeboxTLS] FREEBOX_TLS_VERIFY=false: Freebox certificates are NOT verified (insecure).');
}

export function checkFreeboxIdentity(host: string, cert: tls.PeerCertificate): Error | undefined {
  return tls.checkServerIdentity(isIP(host) ? FREEBOX_CERT_NAME : host, cert);
}

/** TLS options for connections to the Freebox (fetch and WebSocket). */
export const freeboxTlsOptions: tls.ConnectionOptions = tlsVerify
  ? { ca: FREEBOX_ROOT_CAS, checkServerIdentity: checkFreeboxIdentity, rejectUnauthorized: true }
  : { rejectUnauthorized: false };

const freeboxAgent = new Agent({ connect: freeboxTlsOptions });

/** Whether Freebox certificates are verified (FREEBOX_TLS_VERIFY is not "false"). */
export const freeboxTlsVerify = tlsVerify;

/**
 * Whether a Freebox URL may carry the session token. With verification on, only
 * HTTPS is accepted: a plain http:// FREEBOX_URL or FREEBOX_ALLOWED_URLS entry
 * would otherwise send X-Fbx-App-Auth in clear text on the LAN.
 */
export function isSecureFreeboxUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'https:' || (!tlsVerify && protocol === 'http:');
  } catch {
    return false;
  }
}

/**
 * HTTP client bound to the Freebox TLS policy. Use freeboxHttp.fetch for every
 * Freebox request. It refuses non-HTTPS URLs (unless verification is disabled)
 * and redirects, so the token never follows a redirect to another origin.
 * It is an object property so tests can mock it
 * (t.mock.method(freeboxHttp, 'fetch', ...)).
 */
export const freeboxHttp = {
  fetch: ((url: string, init?: RequestInit) => {
    if (!isSecureFreeboxUrl(String(url))) {
      return Promise.reject(Object.assign(new Error('Refused non-HTTPS Freebox URL'), { code: 'INSECURE_FREEBOX_URL' }));
    }
    return undiciFetch(url, { ...(init as object), redirect: 'error', dispatcher: freeboxAgent });
  }) as unknown as typeof fetch
};
