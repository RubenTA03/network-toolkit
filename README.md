# Network Toolkit

![Screenshot](docs/screenshot.jpg)

A browser-based toolkit for everyday networking tasks: IPv4 subnetting, VLSM planning, IPv6, DNS lookups, email checks (SPF, DKIM, DMARC, message headers), a ports reference and a password generator. The interface is in English and Spanish.

**Live demo:** https://rubenta03.github.io/portfolio/network-toolkit/
**Source:** https://github.com/RubenTA03/network-toolkit
**Full portfolio:** https://rubenta03.github.io/portfolio/

This is a personal practice project by **Rubén Tercero**. I built it to practise what I studied in my vocational diploma in IT systems and networks (subnetting, DNS, TCP/IP services) and to write clean, tested JavaScript without frameworks.

Built with AI assistance (Claude Code), with the author reviewing and testing the result. All data in it is fictional.

## Features

| Tool | What it does |
| --- | --- |
| **IPv4 subnet calculator** | Address + CIDR or dotted mask → network, broadcast, first/last host, usable hosts, wildcard, historic class, special ranges (RFC 1918, CGNAT, loopback, link-local, documentation…), and a binary view with network and host bits in different colours. Handles /0, /31 (RFC 3021) and /32. |
| **Subnet & VLSM planner** | Split a network into N equal subnets or by a new prefix, or plan subnets of different sizes from host counts (largest first). Shows a table, a proportional map of the address space, the space left over as CIDR blocks, and exports CSV. |
| **Range ↔ CIDR** | Turns any address range into the smallest list of CIDR blocks, merges overlapping or adjacent networks (route summarisation) and finds the smallest supernet. |
| **Same subnet?** | Checks whether two hosts are on the same subnet, from each host's own mask, and explains mismatched masks. |
| **Address converter** | Dotted decimal, 32-bit integer, hexadecimal and binary. |
| **Mask converter** | Prefix length, dotted mask, wildcard mask or a number of hosts → the matching mask in every notation (decimal, hexadecimal, binary), addresses and usable hosts, plus the full /0 to /32 table. |
| **IPv6 helper** | Validates, expands and compresses (RFC 5952) IPv6 addresses, detects the address type (global, ULA, link-local, multicast with scope, IPv4-mapped…), computes the prefix network, recovers the MAC from EUI-64 interface IDs and builds the ip6.arpa name. |
| **IPv6 subnets** | Divides an IPv6 network into equal subnets (for example a /48 into 65,536 /64 networks), with BigInt maths, a paged list and a jump to any subnet number. |
| **DNS lookup** | A, AAAA, CNAME, MX, NS, TXT, SOA, CAA and reverse (PTR) lookups over DNS-over-HTTPS (Cloudflare, with Google Public DNS as fallback). Shows TTLs, response time, DNSSEC flag and readable errors (NXDOMAIN, SERVFAIL, timeouts). "All types" runs the queries in parallel. |
| **Ports & protocols** | About 85 common TCP/UDP ports with a description and security notes. Search by number, range (`20-25`) or text, and filter by protocol and category. |
| **Mail DNS check** | Looks up the MX, SPF, DMARC and (with a selector) DKIM records of a domain over DNS-over-HTTPS and explains them: SPF policy and its DNS lookup count against the limit of 10, DMARC policy and percentage, missing or duplicated records. |
| **Email headers** | Paste the headers of a message: it rebuilds the route from the `Received` lines with the delay of each hop, reads the SPF, DKIM and DMARC results and flags mismatches between From, Reply-To and Return-Path. Runs locally; nothing is sent. |
| **MAC address** | Validates and converts between notations (colon, hyphen, Cisco dotted, bare), reads the unicast/multicast and universal/local bits, and builds the EUI-64 interface ID. |
| **Password generator** | Random passwords from `crypto.getRandomValues` with no modulo bias, chosen character sets, at least one character of each set, and the entropy in bits. Passwords are never stored or put in the URL. |

Other details:

- **Shareable URLs**: every result is in the address bar (`#/subnet?q=10.0.0.1%2F24`), so it can be bookmarked or sent.
- **English and Spanish**: a switch in the header, remembered; the first visit follows the browser language. The English text is the key of a plain dictionary (`js/i18n/`), and a test checks that every string has a translation.
- **Recent history** stored in `localStorage` only. Passwords and pasted email headers are never added to it.
- **Light and dark theme**: follows the system setting, with a toggle that is remembered.
- **Accessible**: real labels, keyboard navigation, visible focus, `aria-live` summaries, inline validation messages.
- **Responsive** down to phone width. Tables become cards on small screens, and the tab bar shows an arrow where more tabs are waiting.
- **Works offline** (everything except the DNS lookup and the mail DNS check runs locally). No trackers, no external fonts, no dependencies.

## How it is organised

```
index.html            One page with a section per tool
css/styles.css        Theme variables (light/dark), layout and components
js/app.js             Entry point: hash router, theme, history panel
js/lib/               Pure logic, no DOM: can be tested in Node
  ipv4.js             Parsing, masks, subnet maths, address classification
  planner.js          Equal split and VLSM allocation, CSV export
  ranges.js           Range → CIDR, aggregation, supernet, same-subnet check
  ipv6.js             IPv6 parsing/formatting with BigInt, types, EUI-64
  ipv6-subnets.js     Equal split of an IPv6 network, paging
  masks.js            Prefix / mask / wildcard / host-count conversion, CIDR table
  mac.js              MAC parsing, notations, EUI-64
  dns.js              DoH query building, response parsing, fallback logic
  mail-dns.js         SPF, DMARC, DKIM and MX record parsing and findings
  mail-headers.js     Header unfolding, Received route, Authentication-Results
  password.js         Unbiased random passwords, entropy
  i18n.js             t(), plural(): English text as the key
  ports-data.js       The ports dataset
  ports.js            Search and filtering
js/i18n/              Spanish dictionary, split by area
js/ui/                Small DOM helpers, router, theme, language, history
js/views/             One file per tool: reads the form, calls lib/, renders results
tests/                node:test unit tests for every lib module (and the history store)
tools/serve.js        Tiny static server for local development
```

Design choices:

- **Logic separated from the interface.** Everything in `js/lib` is plain functions with no DOM access, so it is covered by unit tests. The views only read inputs and render.
- **Unsigned 32-bit arithmetic.** JavaScript bitwise operators work on signed 32-bit integers, so results are normalised with `>>> 0`, and the special case of a /0 mask (`x << 32` is a no-op in JS) is handled explicitly.
- **BigInt for IPv6.** 128-bit addresses do not fit in a Number.
- **Safe rendering.** Results are built with `createElement` and `textContent`, so data coming from the Internet (for example TXT records) cannot inject HTML. The only `innerHTML` in the code inserts the fixed SVG icons written in `js/ui/dom.js`. See [Security](#security).
- **No build step.** Native ES modules, served as static files.

## Run it

It is a static site, so any static server works. With Node.js 20 or newer:

```bash
npm start            # serves on http://127.0.0.1:8080
# or: node tools/serve.js 3000
```

(Opening `index.html` directly with `file://` does not work, because browsers block ES modules there.)

## Test it

```bash
npm test             # same as: node --test
```

The tests use Node's built-in test runner, with no dependencies. They cover the lib modules, including edge cases: /0, /31, /32, invalid masks, leading zeros, IPv6 forms with `::` and embedded IPv4, VLSM that does not fit, the DNS client with a fake `fetch` (fallback, timeout, NXDOMAIN), SPF/DMARC/DKIM records, folded mail headers, password generation with a fake random source, and a scan that fails if a text of the interface has no Spanish translation.

## Privacy

Calculations never leave the browser. Only two tools contact an external service, and each one says so next to its form: the DNS lookup sends the name you query to the public resolver you choose ([Cloudflare](https://cloudflare-dns.com/) `1.1.1.1` or [Google Public DNS](https://dns.google/) `8.8.8.8`) over HTTPS, so that provider sees the name and your IP address under its own privacy policy, and the mail DNS check sends the domain to the same resolvers (Cloudflare first, Google if it fails). Pasted email headers and generated passwords stay in the page: they are not sent, not saved in the history and not written to the URL.

## Security

What the code does:

- **Content Security Policy.** `index.html` sets a CSP that only allows scripts and styles from the site itself (no inline scripts, no inline `style` attributes), images from the site or `data:` URLs, and network requests only to the two DNS resolvers. No plugins, no `<base>` changes, no form submissions.
- **No HTML from data.** DNS answers and everything typed in the forms are shown with `textContent`.
- **History links are checked.** Recent calculations come back from `localStorage` and become links, so only in-app links that start with `#/` are kept.
- **CSV export.** Fields with commas, quotes or line breaks are quoted, and text cells that start with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'`, so a spreadsheet shows them as text instead of running them as a formula.
- **DNS input.** The name is validated and sent as a URL parameter to a fixed HTTPS resolver; requests have a timeout.
- **Development server.** `tools/serve.js` listens only on `127.0.0.1`, refuses paths outside the project folder, answers 400 to malformed URLs and sends `X-Content-Type-Options: nosniff`.

What it does not cover:

- The CSP is set with a `<meta>` tag, because GitHub Pages does not allow custom headers. A meta CSP cannot set `frame-ancestors`, so the page can still be framed by another site (there is nothing to click-jack, since there are no accounts or actions with side effects).
- DNS answers are only as trustworthy as the resolver you pick; the tool shows the resolver's own DNSSEC flag (AD) but does not check signatures itself.
- `tools/serve.js` is for local development only. It serves every file in the project folder and is not meant to be exposed on a network.

## License

MIT. See [LICENSE](LICENSE).

---

## En español

**Network Toolkit** es un proyecto personal de práctica de Rubén Tercero: una caja de herramientas de redes que funciona en el navegador. Incluye una calculadora de subredes IPv4 con vista binaria, un planificador de subredes y VLSM con exportación a CSV, conversión de rangos a CIDR, una herramienta para comprobar si dos equipos están en la misma subred, un conversor de direcciones y otro de máscaras, una utilidad de IPv6 y un divisor de redes IPv6, consultas DNS por HTTPS (Cloudflare con Google como respaldo), una comprobación de los registros de correo de un dominio (MX, SPF, DKIM y DMARC), un analizador de cabeceras de correo, una referencia de puertos con notas de seguridad, un formateador de direcciones MAC y un generador de contraseñas. La interfaz está en inglés y en español.

Construido con asistencia de IA (Claude Code); el autor ha revisado y probado el resultado. Todos los datos son ficticios.

Está hecho con HTML, CSS y JavaScript sin frameworks ni dependencias. La lógica está separada de la interfaz y tiene pruebas con `node --test`. Para usarlo en local: `npm start` y abrir `http://127.0.0.1:8080`.

Demo: https://rubenta03.github.io/portfolio/network-toolkit/
