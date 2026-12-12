// Spanish texts of the static page (index.html): navigation, headings, labels, hints.
// Key = the English text node (spaces collapsed), or the attribute value.
export const ES_PAGE = {
  // --- cabecera y menú
  'Skip to content': 'Saltar al contenido',
  'Subnetting, DNS and protocol reference': 'Subredes, DNS y referencia de protocolos',
  'Network Toolkit, home': 'Network Toolkit, inicio',
  'Switch theme': 'Cambiar de tema',
  'Tools': 'Herramientas',
  'About this demo': 'Sobre esta demo',
  'Demo project.': 'Proyecto de demostración.',
  'Fourteen networking tools that run in your browser: pick an example chip or type your own values. Examples and sample data are fictional; only the DNS tools look up real public records. No account needed.': 'Catorce herramientas de redes que funcionan en tu navegador: pulsa un ejemplo o escribe tus propios valores. Los ejemplos y datos de muestra son ficticios; solo las herramientas DNS consultan registros públicos reales. No hace falta cuenta.',
  'Dismiss': 'Cerrar aviso',
  'Mask converter': 'Conversor de máscaras',
  'IPv6 helper': 'Ayudante de IPv6',
  'IPv6 subnets': 'Subredes IPv6',
  'Services': 'Servicios',
  'DNS lookup': 'Consulta DNS',
  'Ports & protocols': 'Puertos y protocolos',
  'Mail DNS check': 'DNS del correo',
  'Email headers': 'Cabeceras de correo',
  'Layer 2': 'Capa 2',
  'MAC address': 'Dirección MAC',
  'Security': 'Seguridad',
  'Password generator': 'Generador de contraseñas',

  // --- calculadora de subredes
  'IPv4 subnet calculator': 'Calculadora de subredes IPv4',
  'Network, broadcast, host range and masks for any address, with the binary view that explains where they come from.': 'Red, broadcast, rango de hosts y máscaras de cualquier dirección, con la vista en binario que explica de dónde salen.',
  'IP address': 'Dirección IP',
  'Also accepts': 'También acepta',
  'or': 'o',
  'Mask / prefix': 'Máscara / prefijo',
  'Calculate': 'Calcular',

  // --- planificador
  'Split a network into equal subnets, or plan subnets of different sizes from the hosts each one needs (largest first). Export the plan as CSV.': 'Divide una red en subredes iguales o planifica subredes de distinto tamaño según los hosts que necesita cada una (la mayor primero). Exporta el plan en CSV.',
  'Network to divide': 'Red que dividir',
  'Mode': 'Modo',
  'VLSM by hosts': 'VLSM por hosts',
  'Equal split': 'División en partes iguales',
  'Split by': 'Dividir por',
  'Subnets needed, one per line:': 'Subredes necesarias, una por línea:',
  'name, hosts': 'nombre, hosts',
  'Each subnet gets the smallest block that fits hosts + 2 (network and broadcast). Lines starting with # are ignored.': 'Cada subred recibe el bloque más pequeño en el que caben los hosts + 2 (red y broadcast). Las líneas que empiezan por # se ignoran.',
  'Plan subnets': 'Planificar subredes',

  // --- rangos
  'Range ↔ CIDR & aggregation': 'Rango ↔ CIDR y agregación',
  'Turn an address range into the fewest CIDR blocks, or merge a list of networks into a summarised list, as a router or firewall rule would.': 'Convierte un rango de direcciones en el menor número de bloques CIDR, o une una lista de redes en una lista resumida, como haría una regla de router o de cortafuegos.',
  'Ranges, CIDR blocks or addresses, one per line': 'Rangos, bloques CIDR o direcciones, uno por línea',
  'Convert': 'Convertir',

  // --- misma subred
  'Are two hosts in the same subnet?': '¿Están dos hosts en la misma subred?',
  'Each host uses its own mask to decide whether the other one is local (direct ARP) or must be reached through the default gateway.': 'Cada host usa su propia máscara para decidir si el otro es local (ARP directo) o si hay que llegar a él por la puerta de enlace predeterminada.',
  'Compare': 'Comparar',
  "192.168.1.200 (uses A's mask if none)": '192.168.1.200 (usa la máscara de A si no pones ninguna)',

  // --- conversor de direcciones
  'IPv4 address converter': 'Conversor de direcciones IPv4',
  'The same 32 bits written as dotted decimal, integer, hexadecimal and binary. Type any of them.': 'Los mismos 32 bits escritos en decimal con puntos, entero, hexadecimal y binario. Escribe cualquiera de ellos.',
  'Address in any notation': 'Dirección en cualquier notación',

  // --- IPv6
  'Validate an IPv6 address, write it in full or in the canonical short form (RFC 5952), and see its type and prefix network.': 'Valida una dirección IPv6, escríbela completa o en la forma corta canónica (RFC 5952) y mira su tipo y la red de su prefijo.',
  'IPv6 address': 'Dirección IPv6',
  'Used when the address has no /prefix.': 'Se usa cuando la dirección no lleva /prefijo.',
  'Analyse': 'Analizar',

  // --- DNS
  'Query DNS records over HTTPS (DoH). Type an IP address to do a reverse (PTR) lookup.': 'Consulta registros DNS por HTTPS (DoH). Escribe una dirección IP para hacer una consulta inversa (PTR).',
  'Domain or IP address': 'Dominio o dirección IP',
  'Record type': 'Tipo de registro',
  'Resolver': 'Resolutor',
  'Cloudflare, Google as fallback': 'Cloudflare, con Google de reserva',
  'Cloudflare only': 'Solo Cloudflare',
  'Google only': 'Solo Google',
  'The name you look up is sent over HTTPS to the public resolver selected (Cloudflare or Google). Nothing else leaves your browser.': 'El nombre que consultas se envía por HTTPS al resolutor público elegido (Cloudflare o Google). Nada más sale de tu navegador.',

  // --- puertos
  'Well-known ports an IT technician meets every day, with what they are for and what to watch out for.': 'Puertos conocidos con los que un técnico de sistemas se encuentra a diario, con para qué sirven y qué hay que vigilar.',
  'Search': 'Buscar',
  'TCP and UDP': 'TCP y UDP',
  'Category': 'Categoría',
  'All categories': 'Todas las categorías',
  'Only entries with a security note': 'Solo entradas con aviso de seguridad',
  'Port (443), range (20-25) or text (remote desktop)': 'Puerto (443), rango (20-25) o texto (escritorio remoto)',

  // --- MAC
  'MAC address formatter': 'Formateador de direcciones MAC',
  'Validate a MAC address, convert it between vendor notations and read its flag bits and IPv6 EUI-64 interface ID.': 'Valida una dirección MAC, conviértela entre las notaciones de cada fabricante y lee sus bits de control y el identificador de interfaz EUI-64 de IPv6.',
  'Format': 'Dar formato',

  // --- máscaras
  'Mask converter and CIDR table': 'Conversor de máscaras y tabla CIDR',
  'Convert between prefix length, subnet mask and wildcard mask, or find the smallest subnet for a number of hosts. The full /0 to /32 table is below.': 'Convierte entre longitud de prefijo, máscara de subred y máscara wildcard, o busca la subred más pequeña para un número de hosts. Debajo tienes la tabla completa de /0 a /32.',
  'Prefix, mask, wildcard or number of hosts': 'Prefijo, máscara, wildcard o número de hosts',

  // --- subredes IPv6
  'IPv6 subnet planner': 'Planificador de subredes IPv6',
  'Divide an IPv6 network into equal subnets, for example a /48 into /64 networks, and jump to any subnet by its number.': 'Divide una red IPv6 en subredes iguales, por ejemplo un /48 en redes /64, y salta a cualquier subred por su número.',
  'New prefix': 'Prefijo nuevo',
  'Start at subnet number': 'Empezar en la subred número',
  'Divide': 'Dividir',

  // --- DNS del correo
  "Check the DNS records that decide whether a domain's email is delivered: MX, SPF, DMARC and, if you know the selector, DKIM.": 'Comprueba los registros DNS que deciden si el correo de un dominio se entrega: MX, SPF, DMARC y, si conoces el selector, DKIM.',
  'Domain or email address': 'Dominio o dirección de correo',
  'DKIM selector (optional)': 'Selector DKIM (opcional)',
  'Check': 'Comprobar',
  'The domain you check is sent over HTTPS to a public DNS resolver (Cloudflare, or Google if it fails). Nothing else leaves your browser, and no email is sent.': 'El dominio que compruebas se envía por HTTPS a un resolutor DNS público (Cloudflare, o Google si falla). Nada más sale de tu navegador y no se envía ningún correo.',

  // --- cabeceras de correo
  'Email header analyser': 'Analizador de cabeceras de correo',
  'Paste the headers of a message to see the servers it went through, how long each hop took and whether it passed SPF, DKIM and DMARC.': 'Pega las cabeceras de un mensaje para ver los servidores por los que pasó, cuánto tardó cada salto y si pasó SPF, DKIM y DMARC.',
  'Message headers': 'Cabeceras del mensaje',
  'In Gmail: More, then Show original. In Outlook: File, then Properties, then Internet headers.': 'En Gmail: Más, luego Mostrar original. En Outlook: Archivo, luego Propiedades, luego Encabezados de Internet.',
  'Clear': 'Borrar',
  'The headers are read in your browser only. They are not sent anywhere, and they are not saved in the address bar or in the Recent list.': 'Las cabeceras se leen solo en tu navegador. No se envían a ningún sitio y no se guardan en la barra de direcciones ni en la lista de recientes.',

  // --- contraseñas
  "Create random passwords with the browser's cryptographic generator, for new accounts or temporary resets.": 'Crea contraseñas aleatorias con el generador criptográfico del navegador, para cuentas nuevas o restablecimientos temporales.',
  'Length': 'Longitud',
  'How many': 'Cuántas',
  'Characters': 'Caracteres',
  'Lower case (a-z)': 'Minúsculas (a-z)',
  'Upper case (A-Z)': 'Mayúsculas (A-Z)',
  'Digits (0-9)': 'Dígitos (0-9)',
  'Symbols (!@#…)': 'Símbolos (!@#…)',
  'Avoid look-alikes (l, 1, I, O, 0)': 'Evitar caracteres parecidos (l, 1, I, O, 0)',
  'Generate': 'Generar',
  'Passwords are created in your browser and never leave it: they are not sent, not stored, and not added to the address bar or the Recent list.': 'Las contraseñas se crean en tu navegador y nunca salen de él: no se envían, no se guardan y no se añaden a la barra de direcciones ni a la lista de recientes.',

  // --- recientes y pie
  'Recent': 'Recientes',
  'Calculations you run appear here, stored only in this browser.': 'Los cálculos que hagas aparecerán aquí, guardados solo en este navegador.',
  'Built by Rubén Tercero ·': 'Creado por Rubén Tercero ·',
  'Source code on GitHub': 'Código fuente en GitHub',
  'Personal practice project. All calculations run in your browser. Only the DNS lookup and the mail DNS check contact an external service (a public DNS resolver), and each one says so on its page.': 'Proyecto personal de práctica. Todos los cálculos se hacen en tu navegador. Solo la consulta DNS y la comprobación del DNS del correo contactan con un servicio externo (un resolutor DNS público), y cada una lo dice en su página.',
  'This tool needs JavaScript enabled.': 'Esta herramienta necesita JavaScript activado.',
  'Browser-based network toolkit: IPv4 subnet calculator, VLSM planner, IPv6 helper, DNS over HTTPS lookup, ports reference, range to CIDR, MAC formatter, mail DNS check, email header analyser and password generator. Personal practice project by Rubén Tercero.': 'Herramientas de red en el navegador: calculadora de subredes IPv4, planificador VLSM, ayudante de IPv6, consulta DNS por HTTPS, referencia de puertos, de rango a CIDR, formateador de MAC, comprobación del DNS del correo, analizador de cabeceras de correo y generador de contraseñas. Proyecto personal de práctica de Rubén Tercero.',
};
