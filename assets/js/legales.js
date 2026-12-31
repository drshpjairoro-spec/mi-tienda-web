/* Documentos legales (Ley 1480 de 2011 y Ley 1581 de 2012). Se cargan solo cuando alguien los abre. */
export function documentoLegal(tipo, { esc, LEGAL, LEGAL_VERSION, WHATSAPP, PAGO_EN_LINEA, ENVIO_BASE, ENVIO_GRATIS_DESDE, cop }) {
  const wa = `<a href="https://wa.me/${WHATSAPP}" target="_blank" rel="noopener noreferrer">WhatsApp +${WHATSAPP.slice(0, 2)} ${WHATSAPP.slice(2)}</a>`;
  const correo = LEGAL.correo ? `, correo <a href="mailto:${esc(LEGAL.correo)}">${esc(LEGAL.correo)}</a>` : "";
  const contacto = `${wa}${correo}`;
  const responsable = `<strong>${esc(LEGAL.responsable)}</strong>${LEGAL.documento ? `, ${esc(LEGAL.documento)}` : ""}, con domicilio en ${esc(LEGAL.domicilio)}`;
  const vig = `<p class="vigencia">Vigente desde el ${LEGAL_VERSION.split("-").reverse().join("/")}</p>`;
  const sic = `<a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer">www.sic.gov.co</a>`;
  const D = {
    terminos: `<h2 id="legal-titulo">Términos y condiciones de uso y venta</h2>${vig}
      <p>Estos términos regulan el uso de la tienda en línea de ${responsable}, y las compras que hagas en ella, conforme a la Ley 1480 de 2011 (Estatuto del Consumidor) y el Decreto 1074 de 2015. Al confirmar un pedido declaras que eres mayor de edad y que aceptas estas condiciones.</p>
      <h3>1. Productos y precios</h3>
      <ul><li>Los precios están en pesos colombianos (COP) e incluyen los impuestos aplicables. Solo se venden productos con precio publicado; los que dicen "Precio por confirmar" se cotizan por WhatsApp antes de cualquier pago.</li>
      <li>Las fotos son de referencia. Los colores pueden variar levemente según tu pantalla. Las tallas y existencias se confirman al procesar el pedido.</li>
      <li>El precio final lo calcula nuestro sistema con el catálogo vigente al momento de la compra. Si hay un error evidente de precio, te avisamos antes de cobrar y puedes cancelar sin costo.</li></ul>
      <h3>2. Combos</h3>
      <p>Las gorras marcadas como parte del combo tienen precio especial al comprar 2 o 3 unidades, y los conjuntos publicados en la página Combos tienen el descuento que allí se muestra. El descuento se aplica automáticamente en el carrito.</p>
      <h3>3. Envíos</h3>
      <ul><li>Enviamos a toda Colombia. El envío base cuesta <strong>${cop(ENVIO_BASE)}</strong> y se muestra aparte en el carrito antes de pagar.</li>
      <li>El envío es <strong>gratis</strong> en compras desde <strong>${cop(ENVIO_GRATIS_DESDE)}</strong> (después de descuentos) y en los combos publicados.</li>
      <li>En pago contra entrega despachamos después de confirmar tu pedido por WhatsApp; en pago anticipado, después de confirmar el pago. Te enviamos el número de guía por WhatsApp. Los tiempos de entrega dependen de la transportadora y del destino.</li></ul>
      <h3>4. Pagos</h3>
      <p>Aceptamos pago contra entrega en efectivo, Nequi${PAGO_EN_LINEA ? ", transferencia y pago en línea a través de Wompi (Bancolombia)" : " y transferencia"}. Nunca te pediremos claves ni códigos de seguridad.${PAGO_EN_LINEA ? " Los pagos en línea los procesa directamente la pasarela; no almacenamos datos de tarjetas." : ""}</p>
      <h3>5. Retracto, cambios y garantías</h3>
      <p>Tienes derecho de retracto, garantía legal y reversión del pago en los términos de la Ley 1480 de 2011. Consulta la <button type="button" class="enlace" data-legal="cambios">Política de cambios, garantías y retracto</button>.</p>
      <h3>6. Datos personales</h3>
      <p>Tratamos tus datos según nuestra <button type="button" class="enlace" data-legal="privacidad">Política de tratamiento de datos personales</button>.</p>
      <h3>7. Atención y reclamos</h3>
      <p>Escríbenos por ${contacto}. También puedes radicar una <button type="button" class="enlace" data-legal="pqrs">PQRS</button>. Autoridad de vigilancia: Superintendencia de Industria y Comercio, ${sic}.</p>`,
    privacidad: `<h2 id="legal-titulo">Política de tratamiento de datos personales</h2>${vig}
      <p>En cumplimiento de la Ley 1581 de 2012 y el Decreto 1074 de 2015 (que compila el Decreto 1377 de 2013), ${responsable}, es el <strong>responsable del tratamiento</strong> de los datos personales que entregas en esta tienda.</p>
      <h3>1. Datos que recogemos</h3>
      <p>Nombre, número de cédula, celular, correo (opcional), departamento, ciudad, dirección y referencias de entrega, y el detalle de tu compra. <strong>No recogemos datos sensibles</strong> ni datos de tarjetas: los pagos en línea los procesa la pasarela Wompi.</p>
      <h3>2. Finalidades</h3>
      <ul><li>Procesar, facturar, despachar y hacer seguimiento a tu pedido.</li>
      <li>Comunicarnos contigo por WhatsApp, llamada o correo sobre el estado del pedido, pagos, cambios, garantías y PQRS.</li>
      <li>Cumplir obligaciones legales, contables y tributarias, y prevenir fraude.</li>
      <li>Enviarte novedades y promociones <strong>solo si nos lo autorizas expresamente</strong>; puedes retirarte en cualquier momento.</li></ul>
      <h3>3. Con quién los compartimos</h3>
      <p>Solo con quienes los necesitan para cumplir tu pedido, como encargados del tratamiento: transportadoras (nombre, celular y dirección), proveedores que preparan el despacho y la pasarela de pagos. No vendemos ni alquilamos tus datos. Si algún encargado está fuera de Colombia, exigimos niveles adecuados de protección.</p>
      <h3>4. Cómo los protegemos</h3>
      <p>Conexión cifrada, acceso restringido con contraseña a un panel privado, registro de cambios y almacenamiento separado del sitio público. Tu cédula, dirección y teléfono nunca se publican ni quedan guardados en tu navegador.</p>
      <h3>5. Tus derechos (artículo 8, Ley 1581)</h3>
      <ul><li>Conocer, actualizar y rectificar tus datos.</li>
      <li>Pedir prueba de la autorización que nos diste.</li>
      <li>Ser informado sobre el uso que les damos.</li>
      <li>Revocar la autorización y pedir la supresión de tus datos, cuando no exista un deber legal o contractual de conservarlos.</li>
      <li>Acceder gratis a tus datos y presentar quejas ante la SIC (${sic}).</li></ul>
      <h3>6. Cómo ejercerlos</h3>
      <p>Escríbenos por ${contacto}, indicando tu nombre, cédula y solicitud. Responderemos las <strong>consultas en máximo 10 días hábiles</strong> y los <strong>reclamos en máximo 15 días hábiles</strong>, prorrogables en los casos que permite la ley.</p>
      <h3>7. Conservación</h3>
      <p>Guardamos los datos del pedido mientras sea necesario para las finalidades descritas y por los plazos que exigen las normas contables y tributarias. Después se eliminan o anonimizan.</p>
      <h3>8. Navegador</h3>
      <p>La tienda guarda en tu navegador solo tu carrito y tus favoritos (sin datos personales) para que no los pierdas. Puedes borrarlo limpiando los datos del sitio.</p>`,
    cambios: `<h2 id="legal-titulo">Cambios, garantías y derecho de retracto</h2>${vig}
      <p>Esta política aplica la Ley 1480 de 2011 (Estatuto del Consumidor) y el Decreto 1074 de 2015 a las compras hechas en esta tienda.</p>
      <h3>1. Derecho de retracto (artículo 47)</h3>
      <ul><li>Por ser una compra a distancia, puedes retractarte dentro de los <strong>5 días hábiles siguientes a la entrega</strong> del producto.</li>
      <li>El producto debe devolverse por el mismo medio y en las mismas condiciones en que lo recibiste: sin uso, con etiquetas y empaque original. Los costos de transporte de la devolución corren por tu cuenta.</li>
      <li>Te devolvemos el dinero pagado, sin descuentos ni retenciones, en un plazo máximo de <strong>15 días calendario</strong> desde que ejerces el retracto (Ley 2439 de 2024).</li></ul>
      <h3>2. Excepciones al retracto</h3>
      <p>Según el mismo artículo 47, el retracto no aplica a bienes de uso personal, entre otros. Por razones de higiene y salud, esto incluye:</p>
      <ul><li><strong>Perfumes y fragancias destapados</strong>, sin sello o con señales de uso.</li>
      <li><strong>Prendas de uso íntimo</strong> y <strong>ropa deportiva ajustada al cuerpo</strong> (licras, tops, bodies y similares) que hayan sido probadas, usadas o hayan perdido sus etiquetas o empaque higiénico.</li>
      <li>Productos personalizados o hechos según tus especificaciones.</li></ul>
      <p>Estas excepciones no afectan tu derecho a la garantía si el producto llega defectuoso.</p>
      <h3>3. Garantía legal (artículos 7 a 18)</h3>
      <ul><li>Todos los productos tienen garantía legal de calidad, idoneidad y seguridad. El término es el informado en la ficha del producto; si no se informa, aplica el término legal.</li>
      <li>Si el producto llega con defecto de fabricación, en mal estado o no corresponde a lo comprado, avísanos con fotos. Según el caso, lo reparamos, lo cambiamos por uno igual o te devolvemos el dinero, <strong>sin costo de envío para ti</strong>.</li>
      <li>La garantía no cubre el desgaste normal, el mal uso, ni los daños por lavado o cuidado distinto al indicado.</li></ul>
      <h3>4. Cambios por talla o gusto</h3>
      <p>Si no es un defecto, puedes pedir un cambio por talla o referencia dentro de los 5 días hábiles siguientes a la entrega, sujeto a disponibilidad y con el producto sin uso y con etiquetas. Los envíos del cambio corren por tu cuenta. Aplican las mismas excepciones de higiene.</p>
      <h3>5. Reversión del pago (artículo 51)</h3>
      <p>Si pagaste con un medio electrónico y fuiste víctima de fraude, la operación no fue solicitada, el producto no llegó o no corresponde a lo pedido o está defectuoso, puedes pedir la reversión del pago dentro de los 5 días hábiles siguientes a que lo conozcas o recibas el producto. Debes avisarnos a nosotros y a la entidad emisora del medio de pago.</p>
      <h3>6. Cómo pedirlo</h3>
      <p>Escríbenos por ${contacto} con tu número de pedido, fotos del producto y el motivo.</p>`,
    pqrs: `<h2 id="legal-titulo">PQRS y atención al cliente</h2>${vig}
      <p>Recibimos tus <strong>peticiones, quejas, reclamos y sugerencias</strong> por estos canales:</p>
      <ul><li>${contacto}.</li><li>Horario: lunes a sábado, 8:00 a. m. a 6:00 p. m.</li></ul>
      <h3>Qué incluir</h3>
      <ul><li>Nombre completo y cédula.</li><li>Número de pedido (empieza por SJ-).</li><li>Descripción de la solicitud y, si aplica, fotos o soportes.</li></ul>
      <h3>Tiempos de respuesta</h3>
      <p>Respondemos en un plazo máximo de <strong>15 días hábiles</strong> (Ley 1480 de 2011 y Ley 1755 de 2015). Las consultas sobre datos personales se responden en máximo 10 días hábiles.</p>
      <h3>Si no quedas satisfecho</h3>
      <p>Puedes acudir a la <strong>Superintendencia de Industria y Comercio (SIC)</strong>, autoridad de protección al consumidor y de datos personales en Colombia: ${sic}. También puedes presentar tu queja en la plataforma SIC Facilita.</p>
      <p>Más información: <button type="button" class="enlace" data-legal="terminos">Términos</button> · <button type="button" class="enlace" data-legal="privacidad">Datos personales</button> · <button type="button" class="enlace" data-legal="cambios">Cambios y garantías</button>.</p>`,
  };
  return D[tipo];
}
